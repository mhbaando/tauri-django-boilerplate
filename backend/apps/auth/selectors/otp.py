import uuid

from django.utils import timezone

from apps.auth.models import OTPChallenge


def _parse_uuid(value) -> uuid.UUID | None:
    try:
        return uuid.UUID(str(value))
    except ValueError, TypeError, AttributeError:
        return None


def get_otp_by_id_for_update(*, otp_id) -> OTPChallenge | None:
    challenge_uuid = _parse_uuid(otp_id)
    if challenge_uuid is None:
        return None
    return OTPChallenge.objects.select_for_update().filter(pk=challenge_uuid).first()


def get_pending_otp(*, user, device_id: str) -> OTPChallenge | None:
    return (
        OTPChallenge.objects.filter(
            user=user,
            device_id=device_id.strip(),
            consumed_at__isnull=True,
            expires_at__gt=timezone.now(),
        )
        .order_by("-created_at")
        .first()
    )
