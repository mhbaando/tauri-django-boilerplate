from io import StringIO

import pytest
from django.contrib.auth.models import Group
from django.core.management import call_command

from apps.permissions.factory import FACTORY_GROUPS
from apps.permissions.services.cache import get_effective_permissions
from apps.permissions.services.groups import add_user_to_group
from apps.users.models import User

PASSWORD = "Str0ng-Passw0rd!42"


@pytest.mark.django_db
def test_sync_permissions_creates_factory_groups_idempotently():
    out = StringIO()
    call_command("sync_permissions", stdout=out)
    assert "Synced factory permissions" in out.getvalue()

    for group_name, expected_permissions in FACTORY_GROUPS.items():
        group = Group.objects.get(name=group_name)
        actual = {
            f"{p.content_type.app_label}.{p.codename}"
            for p in group.permissions.select_related("content_type")
        }
        assert actual == set(expected_permissions)

    group_count = Group.objects.filter(name__in=FACTORY_GROUPS).count()
    call_command("sync_permissions", stdout=StringIO())
    assert Group.objects.filter(name__in=FACTORY_GROUPS).count() == group_count


@pytest.mark.django_db
def test_factory_group_grants_permissions_to_member():
    call_command("sync_permissions", stdout=StringIO())
    user = User.objects.create_user(email="factory-user@example.com", password=PASSWORD)
    group = Group.objects.get(name="User Manager")
    add_user_to_group(group=group, user=user)
    permissions = get_effective_permissions(user)
    assert {
        "users.view_user",
        "users.add_user",
        "users.change_user",
        "users.delete_user",
    }.issubset(set(permissions))
