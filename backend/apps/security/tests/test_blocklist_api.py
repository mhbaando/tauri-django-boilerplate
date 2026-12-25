import pytest
from django.contrib.auth.models import Permission
from rest_framework.test import APIClient

from apps.users.models import User

PASSWORD = "Str0ng-Passw0rd!42"


def _login(api_client, *, email, password=PASSWORD, device_id="device-1"):
    return api_client.post(
        "/api/v1/auth/login/",
        {"email": email, "password": password, "device_id": device_id},
        format="json",
    )


@pytest.mark.django_db
def test_non_staff_cannot_manage_blocklist(api_client, user):
    no_permissions = User.objects.create_user(
        email="no-perms-security@example.com",
        password=PASSWORD,
    )
    client = APIClient()
    client.force_authenticate(no_permissions)
    res = client.get("/api/v1/security/blocklist/")
    assert res.status_code == 403
    assert res.json()["error"] is True
    assert res.json()["data"] == []


@pytest.mark.django_db
def test_staff_can_list_block_and_unblock_device(api_client, user, mailoutbox):
    staff = User.objects.create_user(
        email="staff@example.com",
        password=PASSWORD,
        is_staff=True,
    )
    staff.user_permissions.set(Permission.objects.all())
    staff_client = APIClient()
    staff_client.force_authenticate(staff)

    created = staff_client.post(
        "/api/v1/security/blocklist/",
        {
            "block_type": "device",
            "value": "manual-blocked-device",
            "reason": "lost laptop",
        },
        format="json",
    )
    assert created.status_code == 201, created.data
    body = created.json()
    assert body["error"] is False
    assert body["Message"] == "Success"
    entry = body["data"]
    assert entry["block_type"] == "device"
    assert entry["value"] == "manual-blocked-device"
    assert entry["is_active"] is True

    listing = staff_client.get("/api/v1/security/blocklist/?block_type=device")
    assert listing.status_code == 200
    assert [row["value"] for row in listing.json()["data"]["results"]] == ["manual-blocked-device"]

    # Middleware blocks the device before login view.
    blocked = _login(
        api_client,
        email=user.email,
        password=PASSWORD,
        device_id="manual-blocked-device",
    )
    assert blocked.status_code == 403
    assert blocked.json() == {"error": True, "Message": "Access denied.", "data": []}
    assert len(mailoutbox) == 0

    unblocked = staff_client.delete(f"/api/v1/security/blocklist/{entry['id']}/")
    assert unblocked.status_code == 200
    assert unblocked.json() == {"error": False, "Message": "Success", "data": []}

    allowed = _login(
        api_client,
        email=user.email,
        password=PASSWORD,
        device_id="manual-blocked-device",
    )
    assert allowed.status_code == 200
    assert allowed.json()["data"]["otp_required"] is True
    assert len(mailoutbox) == 1


@pytest.mark.django_db
def test_staff_invalid_block_entry_returns_400(api_client):
    staff = User.objects.create_user(
        email="staff2@example.com",
        password=PASSWORD,
        is_staff=True,
    )
    staff.user_permissions.set(Permission.objects.all())
    staff_client = APIClient()
    staff_client.force_authenticate(staff)
    res = staff_client.post(
        "/api/v1/security/blocklist/",
        {"block_type": "ip", "value": "not-an-ip"},
        format="json",
    )
    assert res.status_code == 400
    assert res.json()["error"] is True
    assert res.json()["data"] == []
