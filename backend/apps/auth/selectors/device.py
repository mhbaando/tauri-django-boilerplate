import uuid

from apps.auth.models import Device
from apps.users.models import User


def _parse_uuid(value) -> uuid.UUID | None:
    try:
        return uuid.UUID(str(value))
    except ValueError, TypeError, AttributeError:
        return None


def get_user_device(*, user: User, device_id: str) -> Device | None:
    return Device.objects.filter(user=user, device_id=device_id.strip()).first()


def get_user_device_by_id(*, user: User, device_id) -> Device | None:
    device_uuid = _parse_uuid(device_id)
    if device_uuid is None:
        return None
    return Device.objects.filter(pk=device_uuid, user=user).first()


def get_user_device_any(*, user: User, device_id: str) -> Device | None:
    """Include soft-deleted devices (used to restore on OTP verification)."""
    return Device.all_objects.filter(user=user, device_id=device_id.strip()).first()
