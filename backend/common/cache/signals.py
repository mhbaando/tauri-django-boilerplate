from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group, Permission
from django.db.models.signals import m2m_changed, post_delete, post_save

from common.cache.services import invalidate_namespaces


def _invalidate_users(sender, **kwargs):
    invalidate_namespaces("users", "permissions")


def _invalidate_permissions(sender, **kwargs):
    invalidate_namespaces("permissions")


def _invalidate_security(sender, **kwargs):
    invalidate_namespaces("security")


def _invalidate_audit(sender, **kwargs):
    invalidate_namespaces("audit")


def connect_signals() -> None:
    from apps.audit.models import AuditLog, ErrorLog
    from apps.security.models import BlockEntry

    user_model = get_user_model()
    post_save.connect(_invalidate_users, sender=user_model, dispatch_uid="cache_users_save")
    post_delete.connect(_invalidate_users, sender=user_model, dispatch_uid="cache_users_delete")

    post_save.connect(_invalidate_permissions, sender=Group, dispatch_uid="cache_group_save")
    post_delete.connect(_invalidate_permissions, sender=Group, dispatch_uid="cache_group_delete")
    post_save.connect(
        _invalidate_permissions, sender=Permission, dispatch_uid="cache_permission_save"
    )
    post_delete.connect(
        _invalidate_permissions, sender=Permission, dispatch_uid="cache_permission_delete"
    )
    for sender in (
        Group.permissions.through,
        user_model.groups.through,
        user_model.user_permissions.through,
    ):
        m2m_changed.connect(
            _invalidate_permissions,
            sender=sender,
            dispatch_uid=f"cache_m2m_{sender._meta.label_lower}",
        )

    post_save.connect(_invalidate_security, sender=BlockEntry, dispatch_uid="cache_blockentry_save")
    post_delete.connect(
        _invalidate_security, sender=BlockEntry, dispatch_uid="cache_blockentry_delete"
    )

    post_delete.connect(_invalidate_audit, sender=AuditLog, dispatch_uid="cache_auditlog_delete")
    post_delete.connect(_invalidate_audit, sender=ErrorLog, dispatch_uid="cache_errorlog_delete")
