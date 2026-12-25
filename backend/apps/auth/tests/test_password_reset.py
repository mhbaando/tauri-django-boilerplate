import re
from datetime import timedelta

import pytest
from django.contrib.auth import authenticate
from django.utils import timezone

from apps.auth.models import PasswordResetChallenge

PASSWORD = "Str0ng-Passw0rd!42"
NEW_PASSWORD = "N3w-Str0ng-Pass!84"


def _extract_code(mail_message) -> str:
    match = re.search(r"\b(\d{6})\b", mail_message.body)
    assert match, mail_message.body
    return match.group(1)


def _request(api_client, email):
    return api_client.post(
        "/api/v1/auth/password-reset/request/",
        {"email": email},
        format="json",
    )


def _confirm(api_client, email, code, new_password=NEW_PASSWORD, confirm_password=NEW_PASSWORD):
    return api_client.post(
        "/api/v1/auth/password-reset/confirm/",
        {
            "email": email,
            "code": code,
            "new_password": new_password,
            "confirm_password": confirm_password,
        },
        format="json",
    )


@pytest.mark.django_db
def test_password_reset_request_is_generic_and_emails_existing_user(api_client, user, mailoutbox):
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
def test_password_reset_confirm_updates_password_and_consumes_challenge(
    api_client, user, mailoutbox
):
    _request(api_client, user.email)
    code = _extract_code(mailoutbox[-1])

    res = _confirm(api_client, user.email, code)
    assert res.status_code == 200, res.data
    assert res.json()["error"] is False
    assert res.json()["data"] == {"reset": True}

    user.refresh_from_db()
    assert user.check_password(NEW_PASSWORD)
    assert not user.check_password(PASSWORD)
    assert authenticate(email=user.email, password=NEW_PASSWORD) == user

    challenge = PasswordResetChallenge.objects.get(user=user)
    assert challenge.consumed_at is not None
    assert challenge.verified_at is not None

    replay = _confirm(api_client, user.email, code)
    assert replay.status_code == 400
    assert replay.json()["Message"] == "Invalid or expired reset code."


@pytest.mark.django_db
def test_password_reset_invalid_code_attempts_lock_challenge(api_client, user, mailoutbox):
    _request(api_client, user.email)
    code = _extract_code(mailoutbox[-1])
    wrong = "000000" if code != "000000" else "111111"

    first = _confirm(api_client, user.email, wrong)
    assert first.status_code == 400
    assert first.json()["Message"] == "Invalid reset code."
    challenge = PasswordResetChallenge.objects.get(user=user)
    assert challenge.attempts == 1

    second = _confirm(api_client, user.email, wrong)
    assert second.status_code == 400
    challenge.refresh_from_db()
    assert challenge.attempts == 2
    assert challenge.consumed_at is not None

    locked = _confirm(api_client, user.email, code)
    assert locked.status_code == 400
    assert locked.json()["Message"] == "Invalid or expired reset code."
    user.refresh_from_db()
    assert not user.check_password(NEW_PASSWORD)


@pytest.mark.django_db
def test_password_reset_rejects_expired_code_and_invalid_new_password(api_client, user, mailoutbox):
    _request(api_client, user.email)
    code = _extract_code(mailoutbox[-1])

    weak = _confirm(api_client, user.email, code, new_password="short", confirm_password="short")
    assert weak.status_code == 400
    assert weak.json()["error"] is True

    mismatch = _confirm(
        api_client,
        user.email,
        code,
        new_password=NEW_PASSWORD,
        confirm_password="Different-Pass!99",
    )
    assert mismatch.status_code == 400
    assert mismatch.json()["error"] is True

    PasswordResetChallenge.objects.filter(user=user).update(
        expires_at=timezone.now() - timedelta(seconds=1)
    )
    expired = _confirm(api_client, user.email, code)
    assert expired.status_code == 400
    assert expired.json()["Message"] == "Invalid or expired reset code."


@pytest.mark.django_db
def test_password_reset_unknown_email_confirm_returns_generic_error(api_client):
    res = _confirm(api_client, "nobody@example.com", "123456")
    assert res.status_code == 400
    assert res.json()["Message"] == "Invalid or expired reset code."
