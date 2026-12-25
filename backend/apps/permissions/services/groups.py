from django.contrib.auth.models import Group, Permission
from django.db import transaction

from apps.audit.services.audit import record_audit
from apps.permissions.services.cache import bump_permission_version
from apps.permissions.services.realtime import notify_permissions_changed
from apps.users.models import User
from common.exceptions import ConflictError, ValidationError


def permission_string(permission: Permission) -> str:
    return f"{permission.content_type.app_label}.{permission.codename}"


def resolve_permissions(permission_names) -> list[Permission]:
    names = sorted({str(name).strip() for name in permission_names if str(name).strip()})
    found: list[Permission] = []
    missing: list[str] = []
    for name in names:
        if "." not in name:
            missing.append(name)
            continue
        app_label, codename = name.split(".", 1)
        permission = (
            Permission.objects.select_related("content_type")
            .filter(content_type__app_label=app_label, codename=codename)
            .first()
        )
        if permission is None:
            missing.append(name)
        else:
            found.append(permission)
    if missing:
        raise ValidationError(f"Unknown permissions: {', '.join(missing)}")
    return found


def group_member_ids(group: Group) -> list[str]:
    return [str(uid) for uid in group.user_set.values_list("pk", flat=True)]


def group_permission_names(group: Group) -> list[str]:
    return sorted(
        permission_string(permission)
        for permission in group.permissions.select_related("content_type")
    )


@transaction.atomic
def create_group(*, name: str, actor=None) -> Group:
    name = (name or "").strip()
    if not name:
        raise ValidationError("Group name cannot be blank.")
    if Group.objects.filter(name=name).exists():
        raise ConflictError("A group with this name already exists.")
    group = Group.objects.create(name=name)
    bump_permission_version()
    record_audit(
        action="permission.group_created",
        actor=actor,
        target_type="group",
        target_id=str(group.id),
        status_code=201,
        changes={"after": {"name": group.name}},
    )
    return group


@transaction.atomic
def update_group(*, group: Group, name: str, actor=None) -> Group:
    name = (name or "").strip()
    if not name:
        raise ValidationError("Group name cannot be blank.")
    if Group.objects.filter(name=name).exclude(pk=group.pk).exists():
        raise ConflictError("A group with this name already exists.")
    before = group.name
    if name != group.name:
        group.name = name
        group.save(update_fields=["name"])
        bump_permission_version()
        notify_permissions_changed(group_member_ids(group))
        record_audit(
            action="permission.group_updated",
            actor=actor,
            target_type="group",
            target_id=str(group.id),
            status_code=200,
            changes={"before": {"name": before}, "after": {"name": name}},
        )
    return group


@transaction.atomic
def delete_group(*, group: Group, actor=None) -> None:
    member_ids = group_member_ids(group)
    snapshot = {"name": group.name, "permissions": group_permission_names(group)}
    group_id = str(group.id)
    group.delete()
    bump_permission_version()
    notify_permissions_changed(member_ids)
    record_audit(
        action="permission.group_deleted",
        actor=actor,
        target_type="group",
        target_id=group_id,
        status_code=200,
        changes={"before": snapshot},
        metadata={"affected_users": member_ids},
    )


@transaction.atomic
def set_group_permissions(*, group: Group, permission_names, actor=None) -> Group:
    permissions = resolve_permissions(permission_names)
    before = group_permission_names(group)
    group.permissions.set(permissions)
    after = sorted(permission_string(permission) for permission in permissions)
    bump_permission_version()
    notify_permissions_changed(group_member_ids(group))
    record_audit(
        action="permission.group_permissions_updated",
        actor=actor,
        target_type="group",
        target_id=str(group.id),
        status_code=200,
        changes={"before": {"permissions": before}, "after": {"permissions": after}},
    )
    return group


@transaction.atomic
def add_user_to_group(*, group: Group, user: User, actor=None) -> None:
    group.user_set.add(user)
    bump_permission_version()
    notify_permissions_changed([user.id])
    record_audit(
        action="permission.group_user_added",
        actor=actor,
        target_type="user",
        target_id=str(user.id),
        status_code=200,
        changes={"after": {"group_id": str(group.id), "group_name": group.name}},
        metadata={"user_email": user.email},
    )


@transaction.atomic
def remove_user_from_group(*, group: Group, user: User, actor=None) -> None:
    group.user_set.remove(user)
    bump_permission_version()
    notify_permissions_changed([user.id])
    record_audit(
        action="permission.group_user_removed",
        actor=actor,
        target_type="user",
        target_id=str(user.id),
        status_code=200,
        changes={"before": {"group_id": str(group.id), "group_name": group.name}},
        metadata={"user_email": user.email},
    )
