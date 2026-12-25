import pytest
from django.contrib.auth.models import Group, Permission
from django.core.cache import cache

from apps.permissions.services.cache import (
    bump_permission_version,
    get_effective_permissions,
    get_permission_version,
    has_perm,
)
from apps.permissions.services.groups import (
    add_user_to_group,
    remove_user_from_group,
    set_group_permissions,
)
from apps.users.models import User

PASSWORD = "Str0ng-Passw0rd!42"


def _permission(name: str) -> Permission:
    app_label, codename = name.split(".", 1)
    return Permission.objects.get(
        content_type__app_label=app_label,
        codename=codename,
    )


def _plain_user(email="cache-user@example.com"):
    return User.objects.create_user(email=email, password=PASSWORD)


@pytest.mark.django_db
def test_permission_version_cache_invalidates_on_group_changes():
    user = _plain_user()
    group = Group.objects.create(name="Cache Editors")
    group.permissions.add(_permission("users.view_user"))

    assert "users.view_user" not in get_effective_permissions(user)
    assert has_perm(user, "users.view_user") is False

    version_before = get_permission_version()
    add_user_to_group(group=group, user=user)
    version_after = get_permission_version()
    assert version_after > version_before

    permissions = get_effective_permissions(user)
    assert "users.view_user" in permissions
    assert has_perm(user, "users.view_user") is True
    assert has_perm(user, "users.delete_user") is False

    # Cache entries are version keyed.
    assert cache.get(f"permissions:user:{user.pk}:v{version_after}") == permissions

    set_group_permissions(
        group=group,
        permission_names=["users.view_user", "users.change_user"],
    )
    version_after_update = get_permission_version()
    assert version_after_update > version_after
    permissions = get_effective_permissions(user)
    assert "users.change_user" in permissions

    remove_user_from_group(group=group, user=user)
    assert "users.view_user" not in get_effective_permissions(user)
    assert has_perm(user, "users.view_user") is False


@pytest.mark.django_db
def test_superuser_requires_explicit_permissions_like_everyone_else():
    superuser = User.objects.create_superuser(
        email="cache-root@example.com",
        password=PASSWORD,
    )
    assert get_effective_permissions(superuser) == []
    assert has_perm(superuser, "users.delete_user") is False

    superuser.user_permissions.add(_permission("users.delete_user"))
    bump_permission_version()
    assert "users.delete_user" in get_effective_permissions(superuser)
    assert has_perm(superuser, "users.delete_user") is True
    assert has_perm(superuser, "users.view_user") is False
