import pytest
from django.contrib.auth.models import Group, Permission
from rest_framework.test import APIClient

from apps.audit.models import AuditLog
from apps.users.models import User

PASSWORD = "Str0ng-Passw0rd!42"


def _plain_user(email="no-perms-api@example.com"):
    return User.objects.create_user(email=email, password=PASSWORD)


def _api_client_for(user):
    client = APIClient()
    client.force_authenticate(user)
    return client


def _grant(user, *permission_names):
    for name in permission_names:
        app_label, codename = name.split(".", 1)
        permission = Permission.objects.get(
            content_type__app_label=app_label,
            codename=codename,
        )
        user.user_permissions.add(permission)


@pytest.mark.django_db
def test_me_permissions_endpoint_returns_snapshot():
    user = _plain_user()
    client = _api_client_for(user)
    res = client.get("/api/v1/permissions/me/")
    assert res.status_code == 200
    body = res.json()
    assert body["error"] is False
    assert body["Message"] == "Success"
    assert body["data"]["permissions"] == []
    assert body["data"]["groups"] == []
    assert isinstance(body["data"]["version"], int)

    assert APIClient().get("/api/v1/permissions/me/").status_code == 401


@pytest.mark.django_db
def test_every_business_view_is_permission_gated():
    user = _plain_user()
    client = _api_client_for(user)
    protected = [
        ("get", "/api/v1/users/"),
        ("get", "/api/v1/security/blocklist/"),
        ("get", "/api/v1/audit/logs/"),
        ("get", "/api/v1/audit/errors/"),
        ("get", "/api/v1/permissions/groups/"),
        ("get", "/api/v1/permissions/catalog/"),
    ]
    for method, path in protected:
        res = getattr(client, method)(path)
        assert res.status_code == 403, path
        assert res.json()["error"] is True
        assert res.json()["data"] == []

    res = client.post(
        "/api/v1/users/",
        {"email": "new@example.com", "password": PASSWORD},
        format="json",
    )
    assert res.status_code == 403


@pytest.mark.django_db
def test_group_management_and_live_permission_assignment():
    manager = User.objects.create_user(email="group-manager@example.com", password=PASSWORD)
    _grant(
        manager,
        "auth.view_group",
        "auth.add_group",
        "auth.change_group",
        "auth.delete_group",
        "auth.view_permission",
        "users.view_user",
    )
    client = _api_client_for(manager)
    target = _plain_user()

    # Create group.
    res = client.post("/api/v1/permissions/groups/", {"name": "Editors"}, format="json")
    assert res.status_code == 201, res.data
    group_data = res.json()["data"]
    group_id = group_data["id"]
    assert group_data["name"] == "Editors"
    assert group_data["permissions"] == []
    assert group_data["user_count"] == 0

    # Duplicate group name -> 409.
    dup = client.post("/api/v1/permissions/groups/", {"name": "Editors"}, format="json")
    assert dup.status_code == 409

    # Assign built-in permissions to the group.
    res = client.put(
        f"/api/v1/permissions/groups/{group_id}/permissions/",
        {"permissions": ["users.view_user", "users.change_user"]},
        format="json",
    )
    assert res.status_code == 200, res.data
    assert res.json()["data"]["permissions"] == [
        "users.change_user",
        "users.view_user",
    ]

    # Unknown permission -> 400 envelope.
    bad = client.put(
        f"/api/v1/permissions/groups/{group_id}/permissions/",
        {"permissions": ["users.not_a_permission"]},
        format="json",
    )
    assert bad.status_code == 400
    assert bad.json()["error"] is True
    assert bad.json()["data"] == []

    # Before joining, target has no access to users API.
    target_client = _api_client_for(target)
    assert target_client.get("/api/v1/users/").status_code == 403

    # Add target to group -> inherits users.view_user/change_user.
    res = client.post(
        f"/api/v1/permissions/groups/{group_id}/users/",
        {"user_id": str(target.id)},
        format="json",
    )
    assert res.status_code == 200, res.data
    assert res.json()["data"]["user_count"] == 1

    assert target_client.get("/api/v1/users/").status_code == 200
    me = target_client.get("/api/v1/permissions/me/").json()["data"]
    assert "users.view_user" in me["permissions"]
    assert "users.change_user" in me["permissions"]
    assert "Editors" in me["groups"]

    # Update group name.
    renamed = client.patch(
        f"/api/v1/permissions/groups/{group_id}/",
        {"name": "Content Editors"},
        format="json",
    )
    assert renamed.status_code == 200
    assert renamed.json()["data"]["name"] == "Content Editors"

    # Group list & search.
    listing = client.get("/api/v1/permissions/groups/?search=Content")
    assert listing.status_code == 200
    assert [row["name"] for row in listing.json()["data"]["results"]] == ["Content Editors"]

    # Remove target from group -> loses permissions.
    removed = client.delete(f"/api/v1/permissions/groups/{group_id}/users/{target.id}/")
    assert removed.status_code == 200
    assert removed.json()["data"]["user_count"] == 0
    assert target_client.get("/api/v1/users/").status_code == 403

    # Delete group.
    deleted = client.delete(f"/api/v1/permissions/groups/{group_id}/")
    assert deleted.status_code == 200
    assert deleted.json()["data"] == []

    actions = set(
        AuditLog.objects.filter(
            action__startswith="permission.group_",
        ).values_list("action", flat=True)
    )
    assert {
        "permission.group_created",
        "permission.group_permissions_updated",
        "permission.group_user_added",
        "permission.group_updated",
        "permission.group_user_removed",
        "permission.group_deleted",
    }.issubset(actions)


@pytest.mark.django_db
def test_custom_group_actions_require_change_group_permission():
    group = Group.objects.create(name="Readonly Group")
    viewer = _plain_user("only-view-group@example.com")
    _grant(viewer, "auth.view_group")
    client = _api_client_for(viewer)

    assert client.get("/api/v1/permissions/groups/").status_code == 200
    denied = client.post(
        f"/api/v1/permissions/groups/{group.id}/users/",
        {"user_id": str(viewer.id)},
        format="json",
    )
    assert denied.status_code == 403
    denied_update = client.put(
        f"/api/v1/permissions/groups/{group.id}/permissions/",
        {"permissions": []},
        format="json",
    )
    assert denied_update.status_code == 403
    denied_create = client.post("/api/v1/permissions/groups/", {"name": "Nope"}, format="json")
    assert denied_create.status_code == 403


@pytest.mark.django_db
def test_permission_catalog_requires_view_permission_and_filters():
    user = _plain_user("catalog-viewer@example.com")
    client = _api_client_for(user)
    assert client.get("/api/v1/permissions/catalog/").status_code == 403

    _grant(user, "auth.view_permission")
    res = client.get("/api/v1/permissions/catalog/?app_label=users&search=view_user")
    assert res.status_code == 200
    data = res.json()["data"]["results"]
    assert len(data) == 1
    assert data[0]["codename"] == "view_user"
    assert data[0]["app_label"] == "users"
    assert data[0]["model"] == "user"


@pytest.mark.django_db
def test_group_members_endpoint_lists_and_searches_members():
    viewer = _plain_user("members-viewer@example.com")
    _grant(viewer, "auth.view_group")
    client = _api_client_for(viewer)

    alice = User.objects.create_user(
        email="alice@example.com", password=PASSWORD, first_name="Alice", last_name="Admin"
    )
    bob = User.objects.create_user(
        email="bob@example.com", password=PASSWORD, first_name="Bob", last_name="Builder"
    )
    group = Group.objects.create(name="Members Group")
    group.user_set.add(alice, bob)

    res = client.get(f"/api/v1/permissions/groups/{group.id}/members/")
    assert res.status_code == 200, res.data
    data = res.json()["data"]
    assert data["count"] == 2
    assert [row["email"] for row in data["results"]] == [
        "alice@example.com",
        "bob@example.com",
    ]

    searched = client.get(f"/api/v1/permissions/groups/{group.id}/members/?search=Bob")
    assert searched.status_code == 200
    assert [row["email"] for row in searched.json()["data"]["results"]] == ["bob@example.com"]
