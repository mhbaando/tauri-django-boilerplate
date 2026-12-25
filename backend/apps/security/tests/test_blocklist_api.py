import pytest
from django.contrib.auth.models import Permission
from rest_framework.test import APIClient

from apps.security.models import BlockEntry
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

    unblocked = staff_client.post(f"/api/v1/security/blocklist/{entry['id']}/unblock/")
    assert unblocked.status_code == 200
    assert unblocked.json()["data"]["is_active"] is False
    preserved = BlockEntry.all_objects.get(pk=entry["id"])
    assert preserved.is_active is False
    assert preserved.is_deleted is False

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


@pytest.mark.django_db
def test_staff_delete_block_entry_removes_from_active_and_soft_deletes(
    api_client, user, mailoutbox
):
    staff = User.objects.create_user(
        email="staff-delete@example.com",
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
            "value": "delete-me-device",
            "reason": "test delete",
        },
        format="json",
    )
    assert created.status_code == 201, created.data
    entry_id = created.json()["data"]["id"]

    deleted = staff_client.delete(f"/api/v1/security/blocklist/{entry_id}/")
    assert deleted.status_code == 200
    assert deleted.json() == {"error": False, "Message": "Success", "data": []}

    record = BlockEntry.all_objects.get(pk=entry_id)
    assert record.is_active is False
    assert record.is_deleted is True
    assert BlockEntry.objects.filter(pk=entry_id).count() == 0

    allowed = _login(api_client, email=user.email, password=PASSWORD, device_id="delete-me-device")
    assert allowed.status_code == 200


@pytest.mark.django_db
def test_blocklist_list_includes_device_metadata(api_client, user):
    from apps.auth.models import Device

    staff = User.objects.create_user(
        email="staff-meta@example.com",
        password=PASSWORD,
        is_staff=True,
    )
    staff.user_permissions.set(Permission.objects.all())
    staff_client = APIClient()
    staff_client.force_authenticate(staff)

    Device.objects.create(
        user=user,
        device_id="meta-device-id",
        device_name="Meta Laptop",
        platform="macos",
        os="macos",
        os_version="26.6.2",
        app_version="0.1.0",
        mac_address="AA:BB:CC:DD:EE:FF",
        last_ip="192.168.1.77",
        created_by=user,
        updated_by=user,
    )
    created = staff_client.post(
        "/api/v1/security/blocklist/",
        {"block_type": "device", "value": "meta-device-id", "reason": "lost"},
        format="json",
    )
    assert created.status_code == 201, created.data

    listing = staff_client.get("/api/v1/security/blocklist/?search=Meta")
    assert listing.status_code == 200
    results = listing.json()["data"]["results"]
    assert len(results) == 1
    device = results[0]["device"]
    assert device["device_name"] == "Meta Laptop"
    assert device["os"] == "macos"
    assert device["os_version"] == "26.6.2"
    assert device["app_version"] == "0.1.0"
    assert device["last_ip"] == "192.168.1.77"
    assert device["mac_address"] == "AA:BB:CC:DD:EE:FF"
    assert device["user_email"] == user.email


@pytest.mark.django_db
def test_blocklist_groups_history_and_counts_blocks_per_device(api_client):
    staff = User.objects.create_user(
        email="staff-group@example.com",
        password=PASSWORD,
        is_staff=True,
    )
    staff.user_permissions.set(Permission.objects.all())
    staff_client = APIClient()
    staff_client.force_authenticate(staff)

    def list_rows():
        res = staff_client.get("/api/v1/security/blocklist/?block_type=device")
        assert res.status_code == 200
        return res.json()["data"]

    first = staff_client.post(
        "/api/v1/security/blocklist/",
        {"block_type": "device", "value": "repeat-device", "reason": "first"},
        format="json",
    )
    assert first.status_code == 201
    unblock = staff_client.post(f"/api/v1/security/blocklist/{first.json()['data']['id']}/unblock/")
    assert unblock.status_code == 200
    second = staff_client.post(
        "/api/v1/security/blocklist/",
        {"block_type": "device", "value": "repeat-device", "reason": "second"},
        format="json",
    )
    assert second.status_code == 201

    data = list_rows()
    assert data["count"] == 1
    assert len(data["results"]) == 1
    row = data["results"][0]
    assert row["value"] == "repeat-device"
    assert row["is_active"] is True
    assert row["reason"] == "second"
    assert row["block_count"] == 2

    unblock_again = staff_client.post(f"/api/v1/security/blocklist/{row['id']}/unblock/")
    assert unblock_again.status_code == 200
    data = list_rows()
    assert data["count"] == 1
    row = data["results"][0]
    assert row["is_active"] is False
    assert row["block_count"] == 2

    deleted = staff_client.delete(f"/api/v1/security/blocklist/{row['id']}/")
    assert deleted.status_code == 200
    data = list_rows()
    assert data["count"] == 0
    assert data["results"] == []
