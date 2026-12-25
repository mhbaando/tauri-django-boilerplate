from apps.auth.models import PasswordResetChallenge


def get_latest_password_reset(*, user) -> PasswordResetChallenge | None:
    return PasswordResetChallenge.objects.filter(user=user).order_by("-created_at").first()


def get_latest_active_password_reset_for_update(*, user) -> PasswordResetChallenge | None:
    return (
        PasswordResetChallenge.objects.select_for_update()
        .filter(user=user, consumed_at__isnull=True)
        .order_by("-created_at")
        .first()
    )
