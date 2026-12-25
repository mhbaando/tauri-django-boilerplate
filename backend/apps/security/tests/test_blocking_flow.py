import pytest
from django.contrib.auth.models import Permission
from rest_framework.test import APIClient

from apps.auth.models import Device
from apps.auth.services.tokens import issue_tokens_for_device
from apps.security.models import BlockEntry, LoginAttempt
from apps.security.services.blocklist import (
    block_device,
    block_user_account,
    unblock_entry,
)
from apps.users.models import User

PASSWORD = "Str0ng-Passw0rd!42"


def _login(api_client, *, email, password=PASSWORD, device_id="device-1", remote_addr=None):
    kwargs = {}
    if remote_addr:
        kwargs["REMOTE_ADDR"] = remote_addr
    return api_client.post(
        "/api/v1/auth/login/",
        {"email": email, "password": password, "device_id": device_id},
        format="json",
        **kwargs,
    )


@pytest.mark.django_db
def test_three_unknown_username_attempts_block_machine(api_client, user, mailoutbox):
    for attempt in range(2):
        res = _login(
            api_client,
            email=f"nobody{attempt}@example.com",
            password=PASSWORD,
            device_id="thief-device",
        )
        assert res.status_code == 401
        assert res.json()["Message"] == "Invalid email or password."

    third = _login(
        api_client,
        email="nobody2@example.com",
        password=PASSWORD,
        device_id="thief-device",
    )
    assert third.status_code == 403
    assert third.json() == {"error": True, "Message": "Access denied.", "data": []}

    assert (
        LoginAttempt.objects.filter(attempt_type=LoginAttempt.AttemptType.UNKNOWN_USER).count() == 3
    )
    active = BlockEntry.objects.filter(is_active=True)
    device_entry = active.get(block_type=BlockEntry.BlockType.DEVICE, value="thief-device")
    ip_entry = active.get(block_type=BlockEntry.BlockType.IP, value="127.0.0.1")
    assert device_entry.batch_id == ip_entry.batch_id
    assert device_entry.reason == "unknown_user"
    assert len(mailoutbox) == 0

    # Middleware blocks the same machine before the view (even with valid credentials).
    blocked = _login(api_client, email=user.email, password=PASSWORD, device_id="thief-device")
    assert blocked.status_code == 403
    assert blocked.json() == {"error": True, "Message": "Access denied.", "data": []}

    # Different IP + different device is not blocked.
    other = _login(
        api_client,
        email=user.email,
        password=PASSWORD,
        device_id="clean-device",
        remote_addr="10.0.0.5",
    )
    assert other.status_code == 200
    assert other.json()["data"]["otp_required"] is True


@pytest.mark.django_db
def test_five_wrong_passwords_block_user_devices_and_ip(api_client, user, mailoutbox):
    Device.objects.create(
        user=user,
        device_id="known-device",
        created_by=user,
        updated_by=user,
    )

    for _ in range(4):
        res = _login(
            api_client,
            email=user.email,
            password="wrong-password",
            device_id="current-device",
        )
        assert res.status_code == 401
        assert res.json()["Message"] == "Invalid email or password."

    fifth = _login(
        api_client,
        email=user.email,
        password="wrong-password",
        device_id="current-device",
    )
    assert fifth.status_code == 403
    assert fifth.json() == {"error": True, "Message": "Access denied.", "data": []}

    user.refresh_from_db()
    assert user.is_active is False
    assert (
        LoginAttempt.objects.filter(
            attempt_type=LoginAttempt.AttemptType.WRONG_PASSWORD,
            user=user,
        ).count()
        == 5
    )

    active = BlockEntry.objects.filter(is_active=True)
    user_entry = active.get(block_type=BlockEntry.BlockType.USER, value=str(user.id))
    batch_id = user_entry.batch_id
    assert batch_id is not None
    assert active.filter(
        block_type=BlockEntry.BlockType.DEVICE,
        value="known-device",
        batch_id=batch_id,
    ).exists()
    assert active.filter(
        block_type=BlockEntry.BlockType.DEVICE,
        value="current-device",
        batch_id=batch_id,
    ).exists()
    assert active.filter(
        block_type=BlockEntry.BlockType.IP,
        value="127.0.0.1",
        batch_id=batch_id,
    ).exists()

    # Even from another IP/device with the correct password -> blocked user rejected.
    other_place = _login(
        api_client,
        email=user.email,
        password=PASSWORD,
        device_id="fresh-device",
        remote_addr="10.0.0.9",
    )
    assert other_place.status_code == 403
    assert other_place.json()["Message"] == "Access denied."

    # Staff unblocks the user entry -> batch entries deactivated + user reactivated.
    staff = User.objects.create_user(
        email="staff@example.com",
        password=PASSWORD,
        is_staff=True,
    )
    staff.user_permissions.set(Permission.objects.all())
    staff_client = APIClient()
    staff_client.force_authenticate(staff)

    # Staff manages the blocklist from an unblocked network address.
    delete_res = staff_client.delete(
        f"/api/v1/security/blocklist/{user_entry.id}/",
        REMOTE_ADDR="10.0.0.11",
    )
    assert delete_res.status_code == 200
    assert delete_res.json() == {"error": False, "Message": "Success", "data": []}

    user.refresh_from_db()
    assert user.is_active is True
    assert not BlockEntry.objects.filter(batch_id=batch_id, is_active=True).exists()

    # Trusted device login works again after unblock.
    recovered = _login(
        api_client,
        email=user.email,
        password=PASSWORD,
        device_id="known-device",
        remote_addr="10.0.0.10",
    )
    assert recovered.status_code == 200
    assert recovered.json()["data"]["otp_required"] is False


@pytest.mark.django_db
def test_successful_password_login_resets_wrong_password_counter(api_client, user, mailoutbox):
    Device.objects.create(
        user=user,
        device_id="trusted-device",
        created_by=user,
        updated_by=user,
    )

    for _ in range(3):
        assert (
            _login(
                api_client,
                email=user.email,
                password="wrong-password",
                device_id="trusted-device",
            ).status_code
            == 401
        )

    ok = _login(
        api_client,
        email=user.email,
        password=PASSWORD,
        device_id="trusted-device",
    )
    assert ok.status_code == 200
    assert ok.json()["data"]["otp_required"] is False
    assert (
        LoginAttempt.objects.filter(
            attempt_type=LoginAttempt.AttemptType.WRONG_PASSWORD,
            user=user,
        ).count()
        == 0
    )

    # 4 more wrong attempts stay below the 5-attempt threshold (counter restarted).
    for _ in range(4):
        res = _login(
            api_client,
            email=user.email,
            password="wrong-password",
            device_id="trusted-device",
        )
        assert res.status_code == 401
    user.refresh_from_db()
    assert user.is_active is True


@pytest.mark.django_db
def test_blocked_device_token_rejected_until_unblocked(api_client, user):
    device = Device.objects.create(
        user=user,
        device_id="device-1",
        created_by=user,
        updated_by=user,
    )
    tokens = issue_tokens_for_device(user=user, device=device)
    headers = {
        "HTTP_AUTHORIZATION": f"Bearer {tokens['access']}",
        "HTTP_X_DEVICE_ID": "device-1",
    }

    assert api_client.get("/api/v1/users/", **headers).status_code == 200

    entry = block_device(device_id="device-1", reason="manual-test")
    blocked = api_client.get("/api/v1/users/", **headers)
    assert blocked.status_code == 403
    assert blocked.json() == {"error": True, "Message": "Access denied.", "data": []}

    unblock_entry(entry=entry)
    assert api_client.get("/api/v1/users/", **headers).status_code == 200


@pytest.mark.django_db
def test_blocked_user_token_rejected_even_if_device_unblocked(api_client, user):
    device = Device.objects.create(
        user=user,
        device_id="device-1",
        created_by=user,
        updated_by=user,
    )
    tokens = issue_tokens_for_device(user=user, device=device)
    headers = {
        "HTTP_AUTHORIZATION": f"Bearer {tokens['access']}",
        "HTTP_X_DEVICE_ID": "device-1",
    }

    block_user_account(user=user, reason="test")
    res = api_client.get("/api/v1/users/", **headers)
    assert res.status_code == 403

    # Unblock only the device entry; user remains inactive/blocked -> still rejected.
    device_entry = BlockEntry.objects.get(
        block_type=BlockEntry.BlockType.DEVICE,
        value="device-1",
    )
    unblock_entry(entry=device_entry)
    res = api_client.get("/api/v1/users/", **headers)
    assert res.status_code == 403
    assert res.json()["data"] == []
