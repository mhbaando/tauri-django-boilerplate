import pytest
from django.utils import timezone

from apps.audit.models import AuditLog, ErrorLog
from apps.auth.models import Device
from apps.security.models import BlockEntry
from apps.security.services.blocklist import block_device
from apps.users.models import User


def _success(res):
    assert res.status_code == 200, res.data
    body = res.json()
    assert body["error"] is False
    return body["data"]


@pytest.mark.django_db
def test_user_sessions_list_current_blocked_and_inactive(authed_client, user):
    target = User.objects.create_user(
        email="sessions-target@example.com", password="Str0ng-Passw0rd!42"
    )
    current = Device.objects.create(
        user=target,
        device_id="device-current",
        device_name="Current Laptop",
        os="macos",
        os_version="26.6",
        last_ip="192.168.1.10",
        last_used_at=timezone.now(),
    )
    blocked_device = Device.objects.create(
        user=target,
        device_id="device-blocked",
        device_name="Blocked Phone",
        os="android",
        last_used_at=timezone.now(),
    )
    deleted_device = Device.objects.create(
        user=target,
        device_id="device-deleted",
        device_name="Old Laptop",
    )
    deleted_device.delete()
    block_device(device_id=blocked_device.device_id, reason="lost", user=target, actor=user)

    res = authed_client.get(
        f"/api/v1/users/{target.id}/sessions/",
        {"page_size": 100},
        HTTP_X_DEVICE_ID=current.device_id,
    )
    data = _success(res)
    assert data["count"] == 3
    rows = {row["device_id"]: row for row in data["results"]}
    assert rows["device-current"]["is_current"] is True
    assert rows["device-current"]["is_active"] is True
    assert rows["device-current"]["status"] == "active"
    assert rows["device-blocked"]["is_blocked"] is True
    assert rows["device-blocked"]["is_active"] is False
    assert rows["device-blocked"]["status"] == "blocked"
    assert rows["device-blocked"]["block_reason"] == "lost"
    assert rows["device-deleted"]["is_deleted"] is True
    assert rows["device-deleted"]["status"] == "inactive"

    active = _success(authed_client.get(f"/api/v1/users/{target.id}/sessions/?status=active"))
    assert [row["device_id"] for row in active["results"]] == ["device-current"]

    inactive = _success(authed_client.get(f"/api/v1/users/{target.id}/sessions/?status=inactive"))
    assert {row["device_id"] for row in inactive["results"]} == {
        "device-blocked",
        "device-deleted",
    }

    current_only = _success(
        authed_client.get(
            f"/api/v1/users/{target.id}/sessions/?status=current",
            HTTP_X_DEVICE_ID=current.device_id,
        )
    )
    assert [row["device_id"] for row in current_only["results"]] == ["device-current"]

    searched = _success(authed_client.get(f"/api/v1/users/{target.id}/sessions/?search=Phone"))
    assert [row["device_id"] for row in searched["results"]] == ["device-blocked"]


@pytest.mark.django_db
def test_user_session_block_and_unblock_actions(authed_client, user):
    target = User.objects.create_user(
        email="sessions-action@example.com", password="Str0ng-Passw0rd!42"
    )
    device = Device.objects.create(
        user=target,
        device_id="session-action-device",
        device_name="Work Desktop",
    )

    blocked = authed_client.post(
        f"/api/v1/users/{target.id}/sessions/{device.id}/block/",
        format="json",
    )
    assert _success(blocked) == {"blocked": True}
    entry = BlockEntry.objects.get(
        block_type=BlockEntry.BlockType.DEVICE,
        value=device.device_id,
        is_active=True,
    )
    assert entry.user_id == target.id

    listing = _success(authed_client.get(f"/api/v1/users/{target.id}/sessions/"))
    assert listing["results"][0]["is_blocked"] is True
    assert listing["results"][0]["block_id"] == str(entry.id)

    unblocked = authed_client.post(
        f"/api/v1/users/{target.id}/sessions/{device.id}/unblock/",
        format="json",
    )
    assert _success(unblocked) == {"unblocked": True}
    entry.refresh_from_db()
    assert entry.is_active is False

    missing = authed_client.post(
        f"/api/v1/users/{target.id}/sessions/{device.id}/unblock/",
        format="json",
    )
    assert missing.status_code == 400
    assert missing.json()["error"] is True

    unknown = authed_client.post(
        f"/api/v1/users/{target.id}/sessions/00000000-0000-0000-0000-000000000000/block/",
        format="json",
    )
    assert unknown.status_code == 404


@pytest.mark.django_db
def test_user_sessions_require_user_permissions(api_client):
    from rest_framework.test import APIClient

    owner = User.objects.create_user(
        email="sessions-owner@example.com", password="Str0ng-Passw0rd!42"
    )
    target = User.objects.create_user(
        email="sessions-no-perm@example.com", password="Str0ng-Passw0rd!42"
    )
    Device.objects.create(user=target, device_id="perm-device")
    client = APIClient()
    client.force_authenticate(owner)
    res = client.get(f"/api/v1/users/{target.id}/sessions/")
    assert res.status_code == 403


@pytest.mark.django_db
def test_audit_and_error_logs_can_filter_by_user(authed_client, user):
    target = User.objects.create_user(email="log-target@example.com", password="Str0ng-Passw0rd!42")
    other = User.objects.create_user(email="log-other@example.com", password="Str0ng-Passw0rd!42")
    device = Device.objects.create(user=target, device_id="log-device")
    AuditLog.objects.create(
        action="user.password_changed",
        actor=target,
        actor_email=target.email,
        target_type="user",
        target_id=str(target.id),
    )
    AuditLog.objects.create(
        action="security.block",
        actor=user,
        actor_email=user.email,
        target_type="device",
        target_id=device.device_id,
    )
    AuditLog.objects.create(
        action="user.password_changed",
        actor=other,
        actor_email=other.email,
        target_type="user",
        target_id=str(other.id),
    )
    ErrorLog.objects.create(
        error_type="validation_error",
        message="Target user error",
        actor=target,
        actor_email=target.email,
        device_id="other-device",
    )
    ErrorLog.objects.create(
        error_type="validation_error",
        message="Other user error",
        actor=other,
        actor_email=other.email,
    )

    audit = _success(authed_client.get(f"/api/v1/audit/logs/?user_id={target.id}"))
    assert audit["count"] == 2
    assert {row["action"] for row in audit["results"]} == {
        "user.password_changed",
        "security.block",
    }

    errors = _success(authed_client.get(f"/api/v1/audit/errors/?user_id={target.id}"))
    assert errors["count"] == 1
    assert errors["results"][0]["message"] == "Target user error"

    invalid = _success(authed_client.get("/api/v1/audit/logs/?user_id=not-a-uuid"))
    assert invalid["count"] == 0
