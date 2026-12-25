import pytest
from django.contrib.auth.models import Group
from rest_framework.test import APIClient

from apps.auth.models import Device
from apps.security.models import BlockEntry
from apps.users.models import User

PASSWORD = "Str0ng-Passw0rd!42"


def _client_for(user):
    client = APIClient()
    client.force_authenticate(user)
    return client


def _grant(user, *names):
    from django.contrib.auth.models import Permission

    for name in names:
        app_label, codename = name.split(".", 1)
        permission = Permission.objects.get(
            content_type__app_label=app_label,
            codename=codename,
        )
        user.user_permissions.add(permission)


@pytest.mark.django_db
def test_no_permission_user_is_rejected_by_every_gated_api():
    owner = User.objects.create_user(email="owner@example.com", password=PASSWORD)
    no_perms = User.objects.create_user(email="no-perms@example.com", password=PASSWORD)
    client = _client_for(no_perms)
    group = Group.objects.create(name="Protected Group")
    device = Device.objects.create(user=owner, device_id="matrix-device")
    entry = BlockEntry.objects.create(
        block_type=BlockEntry.BlockType.DEVICE,
        value="matrix-blocked-device",
        user=owner,
    )
    requests = [
        ("get", "/api/v1/users/", None),
        ("get", f"/api/v1/users/{owner.id}/", None),
        ("post", "/api/v1/users/", {"email": "new@example.com", "password": PASSWORD}),
        ("patch", f"/api/v1/users/{owner.id}/", {"first_name": "Nope"}),
        ("delete", f"/api/v1/users/{owner.id}/", None),
        (
            "post",
            f"/api/v1/users/{owner.id}/change-password/",
            {
                "old_password": PASSWORD,
                "new_password": "N3w-Str0ng-Pass!84",
                "confirm_password": "N3w-Str0ng-Pass!84",
            },
        ),
        ("post", f"/api/v1/users/{owner.id}/reset-password/", {}),
        ("get", f"/api/v1/users/{owner.id}/sessions/", None),
        ("post", f"/api/v1/users/{owner.id}/sessions/{device.id}/block/", {}),
        ("post", f"/api/v1/users/{owner.id}/sessions/{device.id}/unblock/", {}),
        ("get", "/api/v1/security/blocklist/", None),
        (
            "post",
            "/api/v1/security/blocklist/",
            {"block_type": "ip", "value": "192.168.1.55"},
        ),
        ("post", f"/api/v1/security/blocklist/{entry.id}/unblock/", {}),
        ("delete", f"/api/v1/security/blocklist/{entry.id}/", None),
        ("get", "/api/v1/audit/logs/", None),
        ("get", "/api/v1/audit/errors/", None),
        ("get", "/api/v1/permissions/catalog/", None),
        ("get", "/api/v1/permissions/groups/", None),
        ("post", "/api/v1/permissions/groups/", {"name": "New Group"}),
        ("get", f"/api/v1/permissions/groups/{group.id}/", None),
        ("patch", f"/api/v1/permissions/groups/{group.id}/", {"name": "Renamed"}),
        ("delete", f"/api/v1/permissions/groups/{group.id}/", None),
        (
            "put",
            f"/api/v1/permissions/groups/{group.id}/permissions/",
            {"permissions": []},
        ),
        ("get", f"/api/v1/permissions/groups/{group.id}/members/", None),
        (
            "post",
            f"/api/v1/permissions/groups/{group.id}/users/",
            {"user_id": str(owner.id)},
        ),
        (
            "delete",
            f"/api/v1/permissions/groups/{group.id}/users/{owner.id}/",
            None,
        ),
    ]
    for method, path, payload in requests:
        if payload is None:
            res = getattr(client, method)(path)
        else:
            res = getattr(client, method)(path, payload, format="json")
        assert res.status_code == 403, (method, path, res.status_code, res.data)
        assert res.json()["error"] is True
        assert res.json()["data"] == []

    # Own permissions snapshot remains available to any authenticated user.
    me = client.get("/api/v1/permissions/me/")
    assert me.status_code == 200
    assert me.json()["data"]["permissions"] == []


@pytest.mark.django_db
def test_action_specific_permissions_are_enforced():
    viewer = User.objects.create_user(email="user-viewer@example.com", password=PASSWORD)
    _grant(viewer, "users.view_user")
    viewer_client = _client_for(viewer)

    target = User.objects.create_user(email="target@example.com", password=PASSWORD)
    device = Device.objects.create(user=target, device_id="viewer-device")

    assert viewer_client.get("/api/v1/users/").status_code == 200
    assert viewer_client.get(f"/api/v1/users/{target.id}/").status_code == 200
    assert viewer_client.get(f"/api/v1/users/{target.id}/sessions/").status_code == 403
    _grant(viewer, "app_auth.view_device")
    assert viewer_client.get(f"/api/v1/users/{target.id}/sessions/").status_code == 200
    assert (
        viewer_client.post(
            "/api/v1/users/",
            {"email": "new@example.com", "password": PASSWORD},
            format="json",
        ).status_code
        == 403
    )
    assert (
        viewer_client.patch(
            f"/api/v1/users/{target.id}/",
            {"first_name": "X"},
            format="json",
        ).status_code
        == 403
    )
    assert viewer_client.delete(f"/api/v1/users/{target.id}/").status_code == 403
    assert (
        viewer_client.post(
            f"/api/v1/users/{target.id}/change-password/",
            {
                "old_password": PASSWORD,
                "new_password": "N3w-Str0ng-Pass!84",
                "confirm_password": "N3w-Str0ng-Pass!84",
            },
            format="json",
        ).status_code
        == 403
    )
    assert (
        viewer_client.post(f"/api/v1/users/{target.id}/reset-password/", format="json").status_code
        == 403
    )
    assert (
        viewer_client.post(
            f"/api/v1/users/{target.id}/sessions/{device.id}/block/", format="json"
        ).status_code
        == 403
    )
    assert viewer_client.get("/api/v1/audit/logs/").status_code == 403
    assert viewer_client.get("/api/v1/audit/errors/").status_code == 403
    assert viewer_client.get("/api/v1/permissions/groups/").status_code == 403

    auditor = User.objects.create_user(email="auditor@example.com", password=PASSWORD)
    _grant(auditor, "audit.view_auditlog")
    auditor_client = _client_for(auditor)
    assert auditor_client.get("/api/v1/audit/logs/").status_code == 200
    assert auditor_client.get("/api/v1/audit/errors/").status_code == 403

    security_viewer = User.objects.create_user(
        email="security-viewer@example.com", password=PASSWORD
    )
    _grant(security_viewer, "security.view_blockentry")
    security_client = _client_for(security_viewer)
    assert security_client.get("/api/v1/security/blocklist/").status_code == 200
    assert (
        security_client.post(
            "/api/v1/security/blocklist/",
            {"block_type": "ip", "value": "192.168.1.99"},
            format="json",
        ).status_code
        == 403
    )

    group_viewer = User.objects.create_user(email="group-viewer@example.com", password=PASSWORD)
    _grant(group_viewer, "auth.view_group", "auth.view_permission")
    group_client = _client_for(group_viewer)
    group = Group.objects.create(name="Matrix View Group")
    assert group_client.get("/api/v1/permissions/groups/").status_code == 200
    assert group_client.get("/api/v1/permissions/catalog/").status_code == 200
    assert group_client.get(f"/api/v1/permissions/groups/{group.id}/members/").status_code == 200
    assert (
        group_client.patch(
            f"/api/v1/permissions/groups/{group.id}/",
            {"name": "Nope"},
            format="json",
        ).status_code
        == 403
    )
    assert (
        group_client.put(
            f"/api/v1/permissions/groups/{group.id}/permissions/",
            {"permissions": []},
            format="json",
        ).status_code
        == 403
    )
    assert (
        group_client.post(
            f"/api/v1/permissions/groups/{group.id}/users/",
            {"user_id": str(target.id)},
            format="json",
        ).status_code
        == 403
    )
    assert (
        group_client.delete(f"/api/v1/permissions/groups/{group.id}/users/{target.id}/").status_code
        == 403
    )
    assert (
        group_client.post(
            "/api/v1/permissions/groups/",
            {"name": "Other"},
            format="json",
        ).status_code
        == 403
    )
    assert group_client.delete(f"/api/v1/permissions/groups/{group.id}/").status_code == 403


@pytest.mark.django_db
def test_superuser_is_denied_without_explicit_permissions():
    superuser = User.objects.create_superuser(
        email="matrix-superuser@example.com",
        password=PASSWORD,
    )
    client = _client_for(superuser)
    assert client.get("/api/v1/users/").status_code == 403
    assert client.get("/api/v1/audit/logs/").status_code == 403
    assert client.get("/api/v1/permissions/groups/").status_code == 403
    me = client.get("/api/v1/permissions/me/")
    assert me.status_code == 200
    assert me.json()["data"]["permissions"] == []

    _grant(superuser, "users.view_user")
    assert client.get("/api/v1/users/").status_code == 200
    assert client.get("/api/v1/audit/logs/").status_code == 403


@pytest.mark.django_db
def test_cross_app_actions_require_all_related_permissions():
    target = User.objects.create_user(email="cross-target@example.com", password=PASSWORD)
    device = Device.objects.create(user=target, device_id="cross-device")
    group = Group.objects.create(name="Cross Group")

    security_only = User.objects.create_user(email="security-only@example.com", password=PASSWORD)
    _grant(security_only, "security.add_blockentry")
    security_client = _client_for(security_only)
    assert (
        security_client.post(
            f"/api/v1/users/{target.id}/sessions/{device.id}/block/", format="json"
        ).status_code
        == 403
    )
    assert security_client.get(f"/api/v1/users/{target.id}/sessions/").status_code == 403

    user_change_only = User.objects.create_user(
        email="user-change-only@example.com", password=PASSWORD
    )
    _grant(user_change_only, "users.change_user")
    user_client = _client_for(user_change_only)
    assert (
        user_client.post(
            f"/api/v1/users/{target.id}/sessions/{device.id}/block/", format="json"
        ).status_code
        == 403
    )

    session_manager = User.objects.create_user(
        email="session-manager@example.com", password=PASSWORD
    )
    _grant(session_manager, "users.change_user", "security.block_device")
    manager_client = _client_for(session_manager)
    blocked = manager_client.post(
        f"/api/v1/users/{target.id}/sessions/{device.id}/block/", format="json"
    )
    assert blocked.status_code == 200, blocked.data
    unblocked = manager_client.post(
        f"/api/v1/users/{target.id}/sessions/{device.id}/unblock/", format="json"
    )
    assert unblocked.status_code == 200, unblocked.data

    group_change_only = User.objects.create_user(
        email="group-change-only@example.com", password=PASSWORD
    )
    _grant(group_change_only, "auth.change_group")
    group_client = _client_for(group_change_only)
    assert (
        group_client.post(
            f"/api/v1/permissions/groups/{group.id}/users/",
            {"user_id": str(target.id)},
            format="json",
        ).status_code
        == 403
    )
    _grant(group_change_only, "users.view_user")
    added = group_client.post(
        f"/api/v1/permissions/groups/{group.id}/users/",
        {"user_id": str(target.id)},
        format="json",
    )
    assert added.status_code == 200, added.data


@pytest.mark.django_db
def test_custom_permissions_gate_user_and_block_actions():
    actor = User.objects.create_user(email="custom-actor@example.com", password=PASSWORD)
    target = User.objects.create_user(email="custom-target@example.com", password=PASSWORD)

    # Existing built-in change_user is not enough for password actions.
    _grant(actor, "users.view_user", "users.change_user", "security.add_blockentry")
    client = _client_for(actor)
    change_url = f"/api/v1/users/{target.id}/change-password/"
    payload = {
        "old_password": PASSWORD,
        "new_password": "N3w-Str0ng-Pass!84",
        "confirm_password": "N3w-Str0ng-Pass!84",
    }
    assert client.post(change_url, payload, format="json").status_code == 403
    assert (
        client.post(f"/api/v1/users/{target.id}/reset-password/", format="json").status_code == 403
    )

    # Custom password permissions unlock only their own actions.
    _grant(actor, "users.change_user_password")
    assert client.post(change_url, payload, format="json").status_code == 200
    assert (
        client.post(f"/api/v1/users/{target.id}/reset-password/", format="json").status_code == 403
    )
    _grant(actor, "users.reset_user_password")
    assert (
        client.post(f"/api/v1/users/{target.id}/reset-password/", format="json").status_code == 200
    )

    # Blocklist actions require block-type-specific custom permissions.
    block_user_payload = {"block_type": "user", "value": str(target.id)}
    block_device_payload = {"block_type": "device", "value": "custom-perm-device"}
    block_ip_payload = {"block_type": "ip", "value": "192.168.99.9"}
    for payload in (block_user_payload, block_device_payload, block_ip_payload):
        assert client.post("/api/v1/security/blocklist/", payload, format="json").status_code == 403

    _grant(actor, "security.block_device")
    device_res = client.post("/api/v1/security/blocklist/", block_device_payload, format="json")
    assert device_res.status_code == 201, device_res.data
    device_entry_id = device_res.json()["data"]["id"]
    # Unblocking the device uses the same block_device permission.
    unblock_device = client.post(
        f"/api/v1/security/blocklist/{device_entry_id}/unblock/", format="json"
    )
    assert unblock_device.status_code == 200, unblock_device.data
    # Still cannot block users or IPs without their custom permissions.
    assert (
        client.post("/api/v1/security/blocklist/", block_user_payload, format="json").status_code
        == 403
    )
    assert (
        client.post("/api/v1/security/blocklist/", block_ip_payload, format="json").status_code
        == 403
    )

    _grant(actor, "security.block_user")
    user_res = client.post("/api/v1/security/blocklist/", block_user_payload, format="json")
    assert user_res.status_code == 201, user_res.data

    _grant(actor, "security.block_ip")
    ip_res = client.post("/api/v1/security/blocklist/", block_ip_payload, format="json")
    assert ip_res.status_code == 201, ip_res.data
