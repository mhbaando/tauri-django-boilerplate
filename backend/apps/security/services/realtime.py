import hashlib
import logging

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.db import transaction

from apps.security.models import BlockEntry

logger = logging.getLogger(__name__)


def user_group(user_id) -> str:
    return f"security.user.{user_id}"


def device_group(device_id) -> str:
    return f"security.device.{device_id}"


def ip_group(ip_address: str) -> str:
    digest = hashlib.sha256(str(ip_address).encode("utf-8")).hexdigest()[:32]
    return f"security.ip.{digest}"


def _groups_for_entry(block_type: str, value: str) -> list[tuple[str, str]]:
    if block_type == BlockEntry.BlockType.USER:
        return [(user_group(value), "user")]
    if block_type == BlockEntry.BlockType.DEVICE:
        from apps.auth.models import Device

        device_ids = list(Device.objects.filter(device_id=value).values_list("id", flat=True))
        return [(device_group(device_id), "device") for device_id in device_ids]
    if block_type == BlockEntry.BlockType.IP:
        return [(ip_group(value), "ip")]
    return []


def _broadcast(block_type: str, value: str) -> None:
    layer = get_channel_layer()
    if layer is None:
        return
    for group, scope in _groups_for_entry(block_type, value):
        try:
            async_to_sync(layer.group_send)(
                group,
                {
                    "type": "security.blocked",
                    "scope": scope,
                    "message": "Access denied.",
                },
            )
        except Exception:
            logger.exception("Failed to broadcast block event group=%s", group)


def schedule_block_notification(*, block_type: str, value: str) -> None:
    """Broadcast after the current transaction commits (never before rollback-safe)."""
    transaction.on_commit(lambda: _broadcast(block_type, value))
