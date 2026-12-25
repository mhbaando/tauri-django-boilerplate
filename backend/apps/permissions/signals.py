from django.contrib.auth.models import Group, User
from django.db.models.signals import m2m_changed, post_delete, post_save

from apps.permissions.services.cache import bump_permission_version


def _bump_on_m2m_change(sender, instance, action, **kwargs):
    if action in {"post_add", "post_remove", "post_clear"}:
        bump_permission_version()


def _bump_on_model_change(sender, instance, **kwargs):
    bump_permission_version()


def connect_signals() -> None:
    m2m_changed.connect(_bump_on_m2m_change, sender=Group.permissions.through)
    m2m_changed.connect(_bump_on_m2m_change, sender=User.groups.through)
    m2m_changed.connect(_bump_on_m2m_change, sender=User.user_permissions.through)
    post_save.connect(_bump_on_model_change, sender=Group)
    post_delete.connect(_bump_on_model_change, sender=Group)
