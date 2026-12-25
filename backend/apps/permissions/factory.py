import logging

from django.contrib.auth.models import Group, Permission
from django.db import transaction

from apps.audit.services.audit import record_audit
from apps.permissions.services.cache import bump_permission_version
from apps.permissions.services.groups import group_member_ids
from apps.permissions.services.realtime import notify_permissions_changed

logger = logging.getLogger(__name__)

FACTORY_GROUPS: dict[str, list[str]] = {
    "User Manager": [
        "users.view_user",
        "users.add_user",
        "users.change_user",
        "users.delete_user",
        "users.block_user",
        "users.change_user_password",
        "users.reset_user_password",
        "app_auth.view_device",
    ],
    "Security Manager": [
        "security.view_blockentry",
        "security.add_blockentry",
        "security.delete_blockentry",
        "security.block_user",
        "security.block_device",
        "security.block_ip",
        "app_auth.view_device",
        "security.view_loginattempt",
        "audit.view_auditlog",
        "audit.view_errorlog",
    ],
    "Auditor": [
        "audit.view_auditlog",
        "audit.view_errorlog",
        "auth.view_group",
        "auth.view_permission",
    ],
    "Permission Manager": [
        "auth.view_group",
        "auth.add_group",
        "auth.change_group",
        "auth.delete_group",
        "auth.view_permission",
        "users.view_user",
    ],
}


@transaction.atomic
def sync_factory_permissions() -> dict:
    """Create/update factory groups and assign built-in Django permissions."""
    summary = {"groups_created": 0, "permissions_assigned": 0, "missing": []}
    affected_user_ids: set[str] = set()
    missing: set[str] = set()

    for group_name, permission_names in FACTORY_GROUPS.items():
        group, created = Group.objects.get_or_create(name=group_name)
        if created:
            summary["groups_created"] += 1
        resolved: list[Permission] = []
        for name in permission_names:
            if "." not in name:
                missing.add(name)
                continue
            app_label, codename = name.split(".", 1)
            permission = (
                Permission.objects.select_related("content_type")
                .filter(content_type__app_label=app_label, codename=codename)
                .first()
            )
            if permission is None:
                missing.add(name)
                continue
            resolved.append(permission)
        group.permissions.set(resolved)
        summary["permissions_assigned"] += len(resolved)
        affected_user_ids.update(group_member_ids(group))

    summary["missing"] = sorted(missing)
    bump_permission_version()
    notify_permissions_changed(affected_user_ids)
    record_audit(
        action="permission.factory_synced",
        target_type="permissions",
        target_id="factory",
        status_code=200,
        metadata=summary,
    )
    if missing:
        logger.warning("Factory permissions missing: %s", sorted(missing))
    return summary
