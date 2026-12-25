from apps.security.models import LoginAttempt
from apps.security.selectors.attempts import (
    count_unknown_attempts,
    count_wrong_password_attempts,
)


def record_unknown_user_attempt(
    *,
    email: str,
    ip_address: str | None,
    device_id: str,
) -> int:
    LoginAttempt.objects.create(
        attempt_type=LoginAttempt.AttemptType.UNKNOWN_USER,
        email=email,
        ip_address=ip_address,
        device_id=device_id,
    )
    return count_unknown_attempts(ip_address=ip_address, device_id=device_id)


def record_wrong_password_attempt(
    *,
    user,
    email: str,
    ip_address: str | None,
    device_id: str,
) -> int:
    LoginAttempt.objects.create(
        attempt_type=LoginAttempt.AttemptType.WRONG_PASSWORD,
        email=email,
        ip_address=ip_address,
        device_id=device_id,
        user=user,
    )
    return count_wrong_password_attempts(user=user)


def clear_unknown_user_attempts(*, ip_address: str | None, device_id: str) -> None:
    LoginAttempt.objects.filter(
        attempt_type=LoginAttempt.AttemptType.UNKNOWN_USER,
        ip_address=ip_address,
        device_id=device_id,
    ).delete()


def clear_wrong_password_attempts(*, user) -> None:
    LoginAttempt.objects.filter(
        attempt_type=LoginAttempt.AttemptType.WRONG_PASSWORD,
        user=user,
    ).delete()
