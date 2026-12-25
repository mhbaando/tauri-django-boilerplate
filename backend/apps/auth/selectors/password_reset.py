from django.db.models import Q

from apps.auth.models import PasswordResetChallenge


def get_latest_password_reset(*, user) -> PasswordResetChallenge | None:
    return PasswordResetChallenge.objects.filter(user=user).order_by("-created_at").first()


def get_latest_active_code_reset(*, user) -> PasswordResetChallenge | None:
    return (
        PasswordResetChallenge.objects.filter(
            user=user,
            consumed_at__isnull=True,
            verified_at__isnull=True,
        )
        .order_by("-created_at")
        .first()
    )


def get_active_code_reset_for_update(*, user, device_id: str) -> PasswordResetChallenge | None:
    return (
        PasswordResetChallenge.objects.select_for_update()
        .filter(
            user=user,
            consumed_at__isnull=True,
            verified_at__isnull=True,
        )
        .filter(Q(device_id=device_id.strip()) | Q(device_id=""))
        .order_by("-created_at")
        .first()
    )


def get_password_reset_by_token_for_update(*, token_hash: str) -> PasswordResetChallenge | None:
    if not token_hash:
        return None
    return (
        PasswordResetChallenge.objects.select_for_update()
        .filter(reset_token_hash=token_hash)
        .order_by("-created_at")
        .first()
    )
