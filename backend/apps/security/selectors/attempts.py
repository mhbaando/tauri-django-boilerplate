from datetime import timedelta

from django.conf import settings
from django.utils import timezone

from apps.security.models import LoginAttempt


def _window_start():
    return timezone.now() - timedelta(minutes=settings.LOGIN_FAILURE_WINDOW_MINUTES)


def count_unknown_attempts(*, ip_address: str | None, device_id: str) -> int:
    return LoginAttempt.objects.filter(
        attempt_type=LoginAttempt.AttemptType.UNKNOWN_USER,
        ip_address=ip_address,
        device_id=device_id,
        created_at__gte=_window_start(),
    ).count()


def count_wrong_password_attempts(*, user) -> int:
    return LoginAttempt.objects.filter(
        attempt_type=LoginAttempt.AttemptType.WRONG_PASSWORD,
        user=user,
        created_at__gte=_window_start(),
    ).count()
