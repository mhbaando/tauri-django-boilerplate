import logging

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.db import transaction

from apps.permissions.services.cache import (
    get_effective_permissions,
    get_permission_version,
)
from apps.users.models import User

logger = logging.getLogger(__name__)


def permissions_group(user_id) -> str:
    return f"permissions.user.{user_id}"


def _broadcast_user_permissions(user_id: str) -> None:
    layer = get_channel_layer()
    if layer is None:
        return
    user = User.objects.filter(pk=user_id).first()
    if user is None:
        return
    try:
        async_to_sync(layer.group_send)(
            permissions_group(user.id),
            {
                "type": "permissions.updated",
                "version": get_permission_version(),
                "permissions": get_effective_permissions(user),
            },
        )
    except Exception:
        logger.exception("Failed to broadcast permissions update user=%s", user_id)


def notify_permissions_changed(user_ids) -> None:
    """Broadcast fresh effective permissions after the current transaction commits."""
    ids = list({str(uid) for uid in user_ids if uid})
    if not ids:
        return
    transaction.on_commit(lambda: [_broadcast_user_permissions(user_id) for user_id in ids])
