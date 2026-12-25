import hashlib
import logging
import secrets
from datetime import timedelta

from django.conf import settings
from django.contrib.auth.hashers import check_password
from django.core.mail import send_mail
from django.db import transaction
from django.utils import timezone

from apps.audit.services.audit import record_audit
from apps.auth.models import PasswordResetChallenge
from apps.auth.selectors.password_reset import (
    get_active_code_reset_for_update,
    get_latest_active_code_reset,
    get_password_reset_by_token_for_update,
)
from apps.auth.services.otp import generate_otp_code, hash_otp_code
from apps.users.models import User
from apps.users.validators.user import validate_password_strength
from common.exceptions import ValidationError

logger = logging.getLogger(__name__)

RESET_ERROR = "Invalid or expired reset code."
TOKEN_ERROR = "Invalid or expired reset token."


def hash_reset_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def generate_reset_token() -> str:
    return secrets.token_urlsafe(32)


def send_password_reset_code(*, user: User, code: str) -> None:
    send_mail(
        subject="Reset your Boilerplate password",
        message=(
            f"Your password reset code is {code}. "
            f"It expires in {settings.OTP_EXPIRY_MINUTES} minutes. "
            "If you did not request this, you can ignore this email."
        ),
        from_email=settings.DEFAULT_FROM_EMAIL,
        recipient_list=[user.email],
        fail_silently=False,
    )
    if settings.DEBUG:
        logger.info("DEV ONLY password reset code for %s: %s", user.email, code)


def request_password_reset(
    *,
    email: str,
    device_id: str,
    ip_address: str | None = None,
) -> None:
    """Request a reset code bound to this device. Generic response prevents enumeration."""
    normalized_email = email.strip().lower()
    normalized_device_id = device_id.strip()
    user = User.objects.filter(email=normalized_email, is_active=True).first()
    if user is None:
        record_audit(
            action="auth.password_reset.requested",
            actor_email=normalized_email,
            outcome="success",
            metadata={"sent": False},
        )
        return

    now = timezone.now()
    issued_code: str | None = None

    with transaction.atomic():
        latest = get_latest_active_code_reset(user=user)
        if latest is not None and latest.cooldown_until is not None and now < latest.cooldown_until:
            # Respect the cooldown without revealing whether the account exists.
            pass
        else:
            PasswordResetChallenge.objects.filter(user=user, consumed_at__isnull=True).update(
                consumed_at=now
            )
            issued_code = generate_otp_code()
            PasswordResetChallenge.objects.create(
                user=user,
                device_id=normalized_device_id,
                code_hash=hash_otp_code(issued_code),
                expires_at=now + timedelta(minutes=settings.OTP_EXPIRY_MINUTES),
                max_attempts=settings.OTP_MAX_ATTEMPTS,
                cooldown_until=now + timedelta(minutes=settings.OTP_COOLDOWN_INITIAL_MINUTES),
                ip_address=ip_address or None,
                created_by=user,
                updated_by=user,
            )

    if issued_code is not None:
        try:
            send_password_reset_code(user=user, code=issued_code)
        except Exception:
            logger.exception("Failed to send password reset email for user_id=%s", user.pk)

    record_audit(
        action="auth.password_reset.requested",
        actor=user,
        actor_email=user.email,
        target_type="user",
        target_id=str(user.id),
        outcome="success",
        metadata={"sent": issued_code is not None},
    )


def verify_password_reset(
    *,
    email: str,
    device_id: str,
    code: str,
) -> tuple[str, int]:
    """Verify the reset code for this user+device and issue a device-bound secret token."""
    normalized_email = email.strip().lower()
    normalized_device_id = device_id.strip()
    normalized_code = code.strip()
    error = RESET_ERROR
    token = ""
    expires_in = 0

    with transaction.atomic():
        user = (
            User.objects.select_for_update().filter(email=normalized_email, is_active=True).first()
        )
        challenge = (
            get_active_code_reset_for_update(user=user, device_id=normalized_device_id)
            if user is not None
            else None
        )

        if (
            challenge is None
            or challenge.is_expired
            or challenge.attempts >= challenge.max_attempts
        ):
            error = RESET_ERROR
        elif not check_password(normalized_code, challenge.code_hash):
            challenge.attempts += 1
            if challenge.attempts >= challenge.max_attempts:
                challenge.consumed_at = timezone.now()
            challenge.save(update_fields=["attempts", "consumed_at", "updated_at"])
            error = "Invalid reset code."
        else:
            now = timezone.now()
            token = generate_reset_token()
            challenge.verified_at = now
            if not challenge.device_id:
                # Admin-issued reset codes have no device yet; bind to the device
                # that successfully verifies the code so the token stays device-bound.
                challenge.device_id = normalized_device_id
            challenge.reset_token_hash = hash_reset_token(token)
            challenge.token_expires_at = now + timedelta(
                minutes=settings.PASSWORD_RESET_TOKEN_TTL_MINUTES
            )
            challenge.save(
                update_fields=[
                    "verified_at",
                    "device_id",
                    "reset_token_hash",
                    "token_expires_at",
                    "updated_at",
                ]
            )
            expires_in = max(0, int((challenge.token_expires_at - now).total_seconds()))
            error = ""

    if error:
        raise ValidationError(error)

    record_audit(
        action="auth.password_reset.code_verified",
        actor=user,
        actor_email=user.email,
        target_type="user",
        target_id=str(user.id),
        outcome="success",
    )
    return token, expires_in


def confirm_password_reset(
    *,
    reset_token: str,
    device_id: str,
    new_password: str,
) -> User:
    """Consume a secret reset token issued to this user+device and set the new password."""
    normalized_device_id = device_id.strip()
    token_hash = hash_reset_token(reset_token.strip())
    validate_password_strength(new_password)
    error = TOKEN_ERROR
    user: User | None = None

    with transaction.atomic():
        challenge = get_password_reset_by_token_for_update(token_hash=token_hash)
        if (
            challenge is None
            or challenge.consumed_at is not None
            or challenge.verified_at is None
            or challenge.device_id != normalized_device_id
            or challenge.token_expires_at is None
            or challenge.token_expires_at <= timezone.now()
        ):
            error = TOKEN_ERROR
        else:
            user = (
                User.objects.select_for_update()
                .filter(pk=challenge.user_id, is_active=True)
                .first()
            )
            if user is None:
                error = TOKEN_ERROR
            else:
                now = timezone.now()
                challenge.consumed_at = now
                challenge.reset_token_hash = ""
                challenge.save(update_fields=["consumed_at", "reset_token_hash", "updated_at"])
                user.set_password(new_password)
                user.save(update_fields=["password", "updated_at"])
                PasswordResetChallenge.objects.filter(user=user, consumed_at__isnull=True).update(
                    consumed_at=now
                )
                error = ""

    if error:
        raise ValidationError(error)

    assert user is not None
    record_audit(
        action="auth.password_reset.completed",
        actor=user,
        actor_email=user.email,
        target_type="user",
        target_id=str(user.id),
        outcome="success",
    )
    return user
