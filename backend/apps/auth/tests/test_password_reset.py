import re
from datetime import timedelta

import pytest
from django.contrib.auth import authenticate
from django.utils import timezone

from apps.auth.models import PasswordResetChallenge
from apps.auth.services.password_reset import hash_reset_token

PASSWORD = "Str0ng-Passw0rd!42"
NEW_PASSWORD = "N3w-Str0ng-Pass!84"
DEVICE_ID = "reset-device-1"


def _extract_code(mail_message) -> str:
    match = re.search(r"\b(\d{6})\b", mail_message.body)
    assert match, mail_message.body
    return match.group(1)


def _headers(device_id=DEVICE_ID):
    return {"HTTP_X_DEVICE_ID": device_id}


def _request(api_client, email, device_id=DEVICE_ID):
    return api_client.post(
        "/api/v1/auth/password-reset/request/",
        {"email": email, "device_id": device_id},
        format="json",
        **_headers(device_id),
    )


def _verify(api_client, email, code, device_id=DEVICE_ID, header_device_id=None):
    return api_client.post(
        "/api/v1/auth/password-reset/verify/",
        {"email": email, "device_id": device_id, "code": code},
        format="json",
        **_headers(header_device_id or device_id),
    )


def _confirm(
    api_client,
    reset_token,
    new_password=NEW_PASSWORD,
    confirm_password=NEW_PASSWORD,
    device_id=DEVICE_ID,
):
    return api_client.post(
        "/api/v1/auth/password-reset/confirm/",
        {
            "reset_token": reset_token,
            "new_password": new_password,
            "confirm_password": confirm_password,
        },
        format="json",
        **_headers(device_id),
    )


def _request_and_verify(api_client, user, mailoutbox):
    res = _request(api_client, user.email)
    assert res.status_code == 200
    code = _extract_code(mailoutbox[-1])
    verify_res = _verify(api_client, user.email, code)
    assert verify_res.status_code == 200, verify_res.data
    return verify_res.json()["data"]


@pytest.mark.django_db
def test_password_reset_request_is_generic_and_bound_to_device(api_client, user, mailoutbox):
    existing = _request(api_client, user.email.upper())
    unknown = _request(api_client, "nobody@example.com")

    assert existing.status_code == 200
    assert unknown.status_code == 200
    assert existing.json() == unknown.json()
    assert existing.json()["error"] is False
    assert existing.json()["data"] == {"requested": True}
    assert len(mailoutbox) == 1
    assert user.email in mailoutbox[0].to
    assert PasswordResetChallenge.objects.filter(user=user).count() == 1
    challenge = PasswordResetChallenge.objects.get(user=user)
    code = _extract_code(mailoutbox[0])
    assert code not in challenge.code_hash
    assert challenge.device_id == DEVICE_ID


@pytest.mark.django_db
def test_password_reset_request_requires_matching_device_header(api_client, user, mailoutbox):
    mismatch = api_client.post(
        "/api/v1/auth/password-reset/request/",
        {"email": user.email, "device_id": DEVICE_ID},
        format="json",
        HTTP_X_DEVICE_ID="other-device",
    )
    assert mismatch.status_code == 400
    assert mismatch.json()["Message"] == "Device verification failed."
    assert len(mailoutbox) == 0


@pytest.mark.django_db
def test_password_reset_request_respects_cooldown_without_leaking(api_client, user, mailoutbox):
    first = _request(api_client, user.email)
    second = _request(api_client, user.email)
    assert first.status_code == 200
    assert second.status_code == 200
    assert first.json()["data"] == second.json()["data"]
    assert len(mailoutbox) == 1

    challenge = PasswordResetChallenge.objects.get(user=user)
    PasswordResetChallenge.objects.filter(pk=challenge.pk).update(
        cooldown_until=timezone.now() - timedelta(seconds=1)
    )
    third = _request(api_client, user.email)
    assert third.status_code == 200
    assert len(mailoutbox) == 2
    assert PasswordResetChallenge.objects.filter(user=user).count() == 2


@pytest.mark.django_db
def test_password_reset_verify_issues_hashed_device_bound_secret_token(
    api_client, user, mailoutbox
):
    _request(api_client, user.email)
    code = _extract_code(mailoutbox[-1])

    res = _verify(api_client, user.email, code)
    assert res.status_code == 200, res.data
    data = res.json()["data"]
    token = data["reset_token"]
    assert token
    assert data["expires_in"] > 0

    challenge = PasswordResetChallenge.objects.get(user=user)
    assert challenge.verified_at is not None
    assert challenge.consumed_at is None
    assert challenge.device_id == DEVICE_ID
    assert challenge.reset_token_hash == hash_reset_token(token)
    assert token not in challenge.reset_token_hash


@pytest.mark.django_db
def test_password_reset_verify_requires_same_device_and_code_attempts_lock(
    api_client, user, mailoutbox
):
    _request(api_client, user.email)
    code = _extract_code(mailoutbox[-1])

    wrong_device = _verify(api_client, user.email, code, header_device_id="other-device")
    assert wrong_device.status_code == 400
    assert wrong_device.json()["Message"] == "Device verification failed."

    other_device = _verify(api_client, user.email, code, device_id="other-device")
    assert other_device.status_code == 400
    assert other_device.json()["Message"] == "Invalid or expired reset code."

    wrong = "000000" if code != "000000" else "111111"
    for _ in range(2):
        bad = _verify(api_client, user.email, wrong)
        assert bad.status_code == 400
        assert bad.json()["Message"] == "Invalid reset code."

    locked = _verify(api_client, user.email, code)
    assert locked.status_code == 400
    assert locked.json()["Message"] == "Invalid or expired reset code."


@pytest.mark.django_db
def test_password_reset_confirm_sets_new_password_once(api_client, user, mailoutbox):
    data = _request_and_verify(api_client, user, mailoutbox)
    token = data["reset_token"]

    res = _confirm(api_client, token)
    assert res.status_code == 200, res.data
    assert res.json()["error"] is False
    assert res.json()["data"] == {"reset": True}

    user.refresh_from_db()
    assert user.check_password(NEW_PASSWORD)
    assert not user.check_password(PASSWORD)
    assert authenticate(email=user.email, password=NEW_PASSWORD) == user

    challenge = PasswordResetChallenge.objects.get(user=user)
    assert challenge.consumed_at is not None
    assert challenge.reset_token_hash == ""

    replay = _confirm(api_client, token)
    assert replay.status_code == 400
    assert replay.json()["Message"] == "Invalid or expired reset token."


@pytest.mark.django_db
def test_password_reset_token_cannot_be_used_from_another_device(api_client, user, mailoutbox):
    data = _request_and_verify(api_client, user, mailoutbox)
    token = data["reset_token"]

    wrong_device = _confirm(api_client, token, device_id="other-device")
    assert wrong_device.status_code == 400
    assert wrong_device.json()["Message"] == "Invalid or expired reset token."

    missing_device = api_client.post(
        "/api/v1/auth/password-reset/confirm/",
        {
            "reset_token": token,
            "new_password": NEW_PASSWORD,
            "confirm_password": NEW_PASSWORD,
        },
        format="json",
    )
    assert missing_device.status_code == 400
    assert missing_device.json()["Message"] == "Device verification failed."

    user.refresh_from_db()
    assert not user.check_password(NEW_PASSWORD)


@pytest.mark.django_db
def test_password_reset_rejects_expired_token_and_invalid_new_password(
    api_client, user, mailoutbox
):
    data = _request_and_verify(api_client, user, mailoutbox)
    token = data["reset_token"]

    weak = _confirm(api_client, token, new_password="short", confirm_password="short")
    assert weak.status_code == 400
    assert weak.json()["error"] is True

    mismatch = _confirm(
        api_client,
        token,
        new_password=NEW_PASSWORD,
        confirm_password="Different-Pass!99",
    )
    assert mismatch.status_code == 400
    assert mismatch.json()["error"] is True

    PasswordResetChallenge.objects.filter(user=user).update(
        token_expires_at=timezone.now() - timedelta(seconds=1)
    )
    expired = _confirm(api_client, token)
    assert expired.status_code == 400
    assert expired.json()["Message"] == "Invalid or expired reset token."


@pytest.mark.django_db
def test_password_reset_unknown_email_errors_are_generic(api_client):
    verify_res = _verify(api_client, "nobody@example.com", "123456")
    assert verify_res.status_code == 400
    assert verify_res.json()["Message"] == "Invalid or expired reset code."

    confirm_res = _confirm(api_client, "unknown-secret-token")
    assert confirm_res.status_code == 400
    assert confirm_res.json()["Message"] == "Invalid or expired reset token."
