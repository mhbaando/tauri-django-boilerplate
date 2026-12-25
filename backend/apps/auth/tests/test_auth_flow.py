import re
from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework_simplejwt.tokens import AccessToken, RefreshToken

from apps.auth.models import Device, OTPChallenge
from apps.auth.services.otp import otp_cooldown_minutes

PASSWORD = "Str0ng-Passw0rd!42"


def _login(api_client, *, email, password=PASSWORD, device_id="device-1", **extra):
    return api_client.post(
        "/api/v1/auth/login/",
        {"email": email, "password": password, "device_id": device_id, **extra},
        format="json",
    )


def _extract_otp(mail_message) -> str:
    match = re.search(r"\b(\d{6})\b", mail_message.body)
    assert match, mail_message.body
    return match.group(1)


def _complete_otp_login(api_client, mailoutbox, user, device_id: str = "device-1"):
    res = _login(api_client, email=user.email, device_id=device_id)
    assert res.status_code == 200, res.data
    data = res.json()["data"]
    assert data["otp_required"] is True
    code = _extract_otp(mailoutbox[-1])
    verify_res = api_client.post(
        "/api/v1/auth/otp/verify/",
        {"otp_id": data["otp_id"], "code": code},
        format="json",
    )
    assert verify_res.status_code == 200, verify_res.data
    return verify_res.json()["data"]


@pytest.mark.django_db
def test_new_device_login_requires_otp_and_emails_code(api_client, user, mailoutbox):
    res = _login(api_client, email=user.email, device_id="new-device", device_name="Laptop")
    assert res.status_code == 200
    body = res.json()
    assert body["error"] is False
    assert body["Message"] == "Success"
    data = body["data"]
    assert data["otp_required"] is True
    assert data["otp_id"]
    assert data["expires_in"] > 0
    assert "access" not in data
    assert len(mailoutbox) == 1
    assert user.email in mailoutbox[0].to

    challenge = OTPChallenge.objects.get(pk=data["otp_id"])
    assert challenge.user == user
    assert challenge.device_id == "new-device"
    assert challenge.attempts == 0
    code = _extract_otp(mailoutbox[0])
    assert code not in challenge.code_hash
    assert Device.objects.count() == 0


@pytest.mark.django_db
def test_verify_otp_trusts_device_and_issues_device_bound_tokens(api_client, user, mailoutbox):
    data = _complete_otp_login(api_client, mailoutbox, user, "device-1")
    assert data["otp_required"] is False
    assert data["access"] and data["refresh"]
    assert data["device"]["device_id"] == "device-1"

    device = Device.objects.get(user=user, device_id="device-1")
    assert device.last_used_at is not None
    assert device.created_by == user
    assert data["device"]["id"] == str(device.id)

    access = AccessToken(data["access"])
    refresh = RefreshToken(data["refresh"])
    assert access["device_id"] == str(device.id)
    assert refresh["device_id"] == str(device.id)
    assert access["user_id"] == str(user.id)

    challenge = OTPChallenge.objects.get(user=user, device_id="device-1")
    assert challenge.consumed_at is not None
    assert challenge.verified_at is not None


@pytest.mark.django_db
def test_second_login_same_device_skips_otp(api_client, user, mailoutbox):
    _complete_otp_login(api_client, mailoutbox, user, "device-1")
    sent_after_first = len(mailoutbox)

    res = _login(api_client, email=user.email, device_id="device-1")
    assert res.status_code == 200
    body = res.json()
    assert body["error"] is False
    assert body["Message"] == "Success"
    data = body["data"]
    assert data["otp_required"] is False
    assert data["access"] and data["refresh"]
    assert data["device"]["device_id"] == "device-1"
    assert len(mailoutbox) == sent_after_first
    assert Device.objects.filter(user=user).count() == 1


@pytest.mark.django_db
def test_wrong_password_and_unknown_email_use_same_generic_error(api_client, user, mailoutbox):
    wrong_password = _login(api_client, email=user.email, password="wrong", device_id="d1")
    unknown_email = _login(
        api_client, email="nobody@example.com", password=PASSWORD, device_id="d1"
    )
    for res in (wrong_password, unknown_email):
        assert res.status_code == 401
        body = res.json()
        assert body["error"] is True
        assert body["Message"] == "Invalid email or password."
        assert body["data"] == []
    assert len(mailoutbox) == 0
    assert Device.objects.count() == 0
    assert OTPChallenge.objects.count() == 0


@pytest.mark.django_db
def test_login_requires_device_id(api_client, user):
    res = api_client.post(
        "/api/v1/auth/login/",
        {"email": user.email, "password": PASSWORD},
        format="json",
    )
    assert res.status_code == 400
    body = res.json()
    assert body["error"] is True
    assert body["data"] == []


@pytest.mark.django_db
def test_otp_wrong_code_attempts_expiry_and_single_use(api_client, user, mailoutbox):
    res = _login(api_client, email=user.email, device_id="device-1")
    otp_id = res.json()["data"]["otp_id"]
    code = _extract_otp(mailoutbox[-1])
    wrong_code = "000000" if code != "000000" else "111111"

    bad = api_client.post(
        "/api/v1/auth/otp/verify/",
        {"otp_id": otp_id, "code": wrong_code},
        format="json",
    )
    assert bad.status_code == 400
    assert bad.json()["Message"] == "Invalid OTP code."
    assert bad.json()["data"] == []
    challenge = OTPChallenge.objects.get(pk=otp_id)
    assert challenge.attempts == 1

    # Expired challenge is rejected.
    OTPChallenge.objects.filter(pk=otp_id).update(expires_at=timezone.now() - timedelta(seconds=1))
    expired = api_client.post(
        "/api/v1/auth/otp/verify/",
        {"otp_id": otp_id, "code": code},
        format="json",
    )
    assert expired.status_code == 400
    assert expired.json()["Message"] == "Invalid or expired OTP."

    # Fresh challenge succeeds once, then cannot be reused.
    res = _login(api_client, email=user.email, device_id="device-2")
    otp_id = res.json()["data"]["otp_id"]
    code = _extract_otp(mailoutbox[-1])
    ok = api_client.post(
        "/api/v1/auth/otp/verify/",
        {"otp_id": otp_id, "code": code},
        format="json",
    )
    assert ok.status_code == 200
    replay = api_client.post(
        "/api/v1/auth/otp/verify/",
        {"otp_id": otp_id, "code": code},
        format="json",
    )
    assert replay.status_code == 400
    assert replay.json()["Message"] == "Invalid or expired OTP."


@pytest.mark.django_db
def test_otp_max_attempts_is_two_and_locks_challenge(api_client, user, mailoutbox):
    res = _login(api_client, email=user.email, device_id="device-1")
    otp_id = res.json()["data"]["otp_id"]
    code = _extract_otp(mailoutbox[-1])
    wrong_code = "000000" if code != "000000" else "111111"

    for _ in range(2):
        bad = api_client.post(
            "/api/v1/auth/otp/verify/",
            {"otp_id": otp_id, "code": wrong_code},
            format="json",
        )
        assert bad.status_code == 400
        assert bad.json()["Message"] == "Invalid OTP code."

    challenge = OTPChallenge.objects.get(pk=otp_id)
    assert challenge.max_attempts == 2
    assert challenge.attempts == 2
    assert challenge.consumed_at is not None

    locked = api_client.post(
        "/api/v1/auth/otp/verify/",
        {"otp_id": otp_id, "code": code},
        format="json",
    )
    assert locked.status_code == 400
    assert locked.json()["Message"] == "Invalid or expired OTP."


def test_otp_cooldown_schedule_is_exponential_and_capped_at_five_hours():
    assert [otp_cooldown_minutes(level) for level in range(1, 8)] == [
        1,
        5,
        15,
        45,
        135,
        300,
        300,
    ]
    assert otp_cooldown_minutes(20) == 300


@pytest.mark.django_db
def test_otp_cooldown_reuses_pending_and_escalates(api_client, user, mailoutbox):
    first = _login(api_client, email=user.email, device_id="device-1")
    assert first.status_code == 200
    first_data = first.json()["data"]
    assert first_data["otp_required"] is True
    assert 55 <= first_data["resend_after"] <= 60
    assert len(mailoutbox) == 1
    challenge = OTPChallenge.objects.get(pk=first_data["otp_id"])
    assert challenge.cooldown_level == 1

    # Within cooldown: same challenge, no new email.
    again = _login(api_client, email=user.email, device_id="device-1")
    assert again.status_code == 200
    again_data = again.json()["data"]
    assert again_data["otp_id"] == first_data["otp_id"]
    assert again_data["resend_after"] <= first_data["resend_after"]
    assert len(mailoutbox) == 1

    # After cooldown: new OTP at level 2 -> 5 minute cooldown.
    OTPChallenge.objects.filter(pk=first_data["otp_id"]).update(
        cooldown_until=timezone.now() - timedelta(seconds=1)
    )
    second = _login(api_client, email=user.email, device_id="device-1")
    assert second.status_code == 200
    second_data = second.json()["data"]
    assert second_data["otp_id"] != first_data["otp_id"]
    assert len(mailoutbox) == 2
    second_challenge = OTPChallenge.objects.get(pk=second_data["otp_id"])
    assert second_challenge.cooldown_level == 2
    assert 295 <= second_data["resend_after"] <= 300

    # After cooldown again: level 3 -> 15 minute cooldown.
    OTPChallenge.objects.filter(pk=second_data["otp_id"]).update(
        cooldown_until=timezone.now() - timedelta(seconds=1)
    )
    third = _login(api_client, email=user.email, device_id="device-1")
    assert third.status_code == 200
    third_data = third.json()["data"]
    third_challenge = OTPChallenge.objects.get(pk=third_data["otp_id"])
    assert third_challenge.cooldown_level == 3
    assert 895 <= third_data["resend_after"] <= 900


@pytest.mark.django_db
def test_active_cooldown_with_locked_challenge_returns_429(api_client, user, mailoutbox):
    res = _login(api_client, email=user.email, device_id="device-1")
    otp_id = res.json()["data"]["otp_id"]
    code = _extract_otp(mailoutbox[-1])
    wrong_code = "000000" if code != "000000" else "111111"
    for _ in range(2):
        api_client.post(
            "/api/v1/auth/otp/verify/",
            {"otp_id": otp_id, "code": wrong_code},
            format="json",
        )
    assert OTPChallenge.objects.get(pk=otp_id).consumed_at is not None

    blocked = _login(api_client, email=user.email, device_id="device-1")
    assert blocked.status_code == 429
    body = blocked.json()
    assert body["error"] is True
    assert body["Message"].startswith("Too many OTP requests. Try again in ")
    assert body["data"] == []
    assert len(mailoutbox) == 1

    # After cooldown passes, a new challenge is issued at level 2.
    OTPChallenge.objects.filter(pk=otp_id).update(
        cooldown_until=timezone.now() - timedelta(seconds=1)
    )
    retried = _login(api_client, email=user.email, device_id="device-1")
    assert retried.status_code == 200
    new_challenge = OTPChallenge.objects.get(pk=retried.json()["data"]["otp_id"])
    assert new_challenge.cooldown_level == 2
    assert len(mailoutbox) == 2


@pytest.mark.django_db
def test_login_from_another_new_device_requires_otp_again(api_client, user, mailoutbox):
    _complete_otp_login(api_client, mailoutbox, user, "device-1")
    sent_before = len(mailoutbox)

    res = _login(api_client, email=user.email, device_id="device-2")
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["otp_required"] is True
    assert len(mailoutbox) == sent_before + 1
    assert Device.objects.filter(user=user).count() == 1


@pytest.mark.django_db
def test_refresh_requires_matching_device_and_rotates(api_client, user, mailoutbox):
    data = _complete_otp_login(api_client, mailoutbox, user, "device-1")
    refresh_token = data["refresh"]
    device = Device.objects.get(user=user, device_id="device-1")

    # Missing X-Device-Id header -> rejected.
    missing = api_client.post(
        "/api/v1/auth/token/refresh/",
        {"refresh": refresh_token},
        format="json",
    )
    assert missing.status_code == 401
    assert missing.json()["error"] is True
    assert missing.json()["data"] == []

    wrong = api_client.post(
        "/api/v1/auth/token/refresh/",
        {"refresh": refresh_token},
        format="json",
        HTTP_X_DEVICE_ID="other-device",
    )
    assert wrong.status_code == 401
    assert wrong.json()["error"] is True

    refreshed = api_client.post(
        "/api/v1/auth/token/refresh/",
        {"refresh": refresh_token},
        format="json",
        HTTP_X_DEVICE_ID="device-1",
    )
    assert refreshed.status_code == 200
    body = refreshed.json()
    assert body["error"] is False
    assert body["Message"] == "Success"
    new_tokens = body["data"]
    assert new_tokens["refresh"] != refresh_token
    assert AccessToken(new_tokens["access"])["device_id"] == str(device.id)
    assert RefreshToken(new_tokens["refresh"])["device_id"] == str(device.id)

    reused = api_client.post(
        "/api/v1/auth/token/refresh/",
        {"refresh": refresh_token},
        format="json",
        HTTP_X_DEVICE_ID="device-1",
    )
    assert reused.status_code == 401
    assert reused.json()["error"] is True


@pytest.mark.django_db
def test_soft_deleted_user_cannot_login(api_client, user, mailoutbox):
    user.delete()
    res = _login(api_client, email=user.email, device_id="device-1")
    assert res.status_code == 401
    assert res.json()["Message"] == "Invalid email or password."
    assert len(mailoutbox) == 0


@pytest.mark.django_db
def test_device_metadata_is_pinned_after_otp_verification(api_client, user, mailoutbox):
    metadata = {
        "device_name": "Laptop",
        "platform": "macos",
        "device_ip": "192.168.1.42",
        "mac_address": "aa:bb:cc:dd:ee:ff",
        "os": "macOS",
        "os_version": "26.6.2",
        "app_version": "0.1.0",
    }
    res = _login(api_client, email=user.email, device_id="device-meta", **metadata)
    assert res.status_code == 200, res.data
    challenge_data = res.json()["data"]
    challenge = OTPChallenge.objects.get(pk=challenge_data["otp_id"])
    assert challenge.ip_address == "192.168.1.42"
    assert challenge.mac_address == "AA:BB:CC:DD:EE:FF"
    assert challenge.os == "macos"
    assert challenge.os_version == "26.6.2"
    assert challenge.app_version == "0.1.0"

    code = _extract_otp(mailoutbox[-1])
    verify_res = api_client.post(
        "/api/v1/auth/otp/verify/",
        {"otp_id": challenge_data["otp_id"], "code": code},
        format="json",
    )
    assert verify_res.status_code == 200, verify_res.data
    device_data = verify_res.json()["data"]["device"]
    assert device_data["device_id"] == "device-meta"
    assert device_data["last_ip"] == "192.168.1.42"
    assert device_data["mac_address"] == "AA:BB:CC:DD:EE:FF"
    assert device_data["os"] == "macos"
    assert device_data["os_version"] == "26.6.2"
    assert device_data["app_version"] == "0.1.0"

    device = Device.objects.get(user=user, device_id="device-meta")
    assert device.device_name == "Laptop"
    assert device.last_ip == "192.168.1.42"
    assert device.mac_address == "AA:BB:CC:DD:EE:FF"
    assert device.os == "macos"
    assert device.os_version == "26.6.2"
    assert device.app_version == "0.1.0"


@pytest.mark.django_db
def test_trusted_device_login_refreshes_pinned_metadata(api_client, user, mailoutbox):
    _complete_otp_login(api_client, mailoutbox, user, "device-refresh")
    sent_before = len(mailoutbox)

    res = _login(
        api_client,
        email=user.email,
        device_id="device-refresh",
        device_name="Updated Laptop",
        platform="linux",
        device_ip="10.0.0.7",
        mac_address="11:22:33:44:55:66",
        os="linux",
        os_version="6.8.0",
        app_version="0.1.1",
    )
    assert res.status_code == 200, res.data
    assert len(mailoutbox) == sent_before
    data = res.json()["data"]
    assert data["otp_required"] is False
    assert data["device"]["last_ip"] == "10.0.0.7"
    assert data["device"]["mac_address"] == "11:22:33:44:55:66"
    assert data["device"]["os"] == "linux"
    assert data["device"]["os_version"] == "6.8.0"
    assert data["device"]["app_version"] == "0.1.1"

    device = Device.objects.get(user=user, device_id="device-refresh")
    assert device.last_ip == "10.0.0.7"
    assert device.mac_address == "11:22:33:44:55:66"
    assert device.os == "linux"
    assert device.os_version == "6.8.0"
    assert device.app_version == "0.1.1"
