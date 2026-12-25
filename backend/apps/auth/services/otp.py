import logging
import secrets
from datetime import timedelta

from django.conf import settings
from django.contrib.auth.hashers import check_password, make_password
from django.core.mail import send_mail
from django.db import transaction
from django.utils import timezone

from apps.auth.models import Device, OTPChallenge
from apps.auth.selectors.device import get_user_device_any
from apps.auth.selectors.otp import get_otp_by_id_for_update
from apps.security.services.blocklist import is_device_blocked, is_user_blocked
from apps.users.models import User
from common.exceptions import AccessDeniedError, ValidationError

OTP_LENGTH = 6
logger = logging.getLogger(__name__)


def generate_otp_code() -> str:
    return f"{secrets.randbelow(10**OTP_LENGTH):0{OTP_LENGTH}d}"


def otp_cooldown_minutes(level: int) -> int:
    """Exponential cooldown schedule: level 1 = initial (1m), level 2 = 5m,
    then 15m, 45m, 135m, cap 300m (5h)."""
    level = max(1, min(int(level), 20))
    if level == 1:
        return settings.OTP_COOLDOWN_INITIAL_MINUTES
    minutes = settings.OTP_COOLDOWN_SECOND_MINUTES * (settings.OTP_COOLDOWN_FACTOR ** (level - 2))
    return min(minutes, settings.OTP_COOLDOWN_MAX_MINUTES)


def otp_cooldown_seconds(level: int) -> int:
    return otp_cooldown_minutes(level) * 60


def hash_otp_code(code: str) -> str:
    return make_password(code)


def send_otp_code(*, user: User, code: str) -> None:
    """Deliver OTP. Email now; swap/add WhatsApp in this provider function later."""
    channel = getattr(settings, "OTP_DELIVERY_CHANNEL", "email")
    if channel == "email":
        send_mail(
            subject="Your verification code",
            message=(
                f"Your verification code is {code}. "
                f"It expires in {settings.OTP_EXPIRY_MINUTES} minutes."
            ),
            from_email=settings.DEFAULT_FROM_EMAIL,
            recipient_list=[user.email],
            fail_silently=False,
        )
        if settings.DEBUG:
            logger.info("DEV ONLY OTP for %s: %s", user.email, code)
        return
    raise ValidationError("Unsupported OTP delivery channel.")


@transaction.atomic
def create_otp_challenge(
    *,
    user: User,
    device_id: str,
    device_name: str = "",
    platform: str = "",
    ip_address: str | None = None,
    cooldown_level: int = 1,
    mac_address: str = "",
    os: str = "",
    os_version: str = "",
    app_version: str = "",
) -> tuple[OTPChallenge, str]:
    now = timezone.now()
    device_id = device_id.strip()
    cooldown_level = max(1, min(int(cooldown_level), 20))

    # Only one active OTP per user + device.
    OTPChallenge.objects.filter(
        user=user,
        device_id=device_id,
        consumed_at__isnull=True,
    ).update(consumed_at=now)

    code = generate_otp_code()
    challenge = OTPChallenge.objects.create(
        user=user,
        device_id=device_id,
        device_name=device_name.strip(),
        platform=platform.strip(),
        mac_address=mac_address.strip().upper(),
        os=os.strip().lower(),
        os_version=os_version.strip(),
        app_version=app_version.strip(),
        code_hash=hash_otp_code(code),
        expires_at=now + timedelta(minutes=settings.OTP_EXPIRY_MINUTES),
        max_attempts=settings.OTP_MAX_ATTEMPTS,
        cooldown_level=cooldown_level,
        cooldown_until=now + timedelta(seconds=otp_cooldown_seconds(cooldown_level)),
        ip_address=ip_address or None,
    )
    return challenge, code


def verify_otp_challenge(
    *,
    otp_id,
    code: str,
    ip_address: str | None = None,
) -> tuple[User, Device]:
    """Verify OTP atomically; failed attempts persist (raise happens after commit)."""
    error = "Invalid or expired OTP."
    with transaction.atomic():
        challenge = get_otp_by_id_for_update(otp_id=otp_id)
        if challenge is None or challenge.is_consumed or challenge.is_expired:
            error = "Invalid or expired OTP."
        elif challenge.attempts >= challenge.max_attempts:
            error = "Too many attempts. Please request a new code."
        else:
            user = User.objects.filter(pk=challenge.user_id, is_active=True).first()
            if user is None:
                error = "Invalid or expired OTP."
            elif is_user_blocked(str(user.id)) or is_device_blocked(challenge.device_id):
                raise AccessDeniedError("Access denied.")
            elif not check_password(code.strip(), challenge.code_hash):
                challenge.attempts += 1
                if challenge.attempts >= challenge.max_attempts:
                    challenge.consumed_at = timezone.now()
                challenge.save(update_fields=["attempts", "consumed_at", "updated_at"])
                error = "Invalid OTP code."
            else:
                now = timezone.now()
                challenge.consumed_at = now
                challenge.verified_at = now
                challenge.save(update_fields=["consumed_at", "verified_at", "updated_at"])

                device = get_user_device_any(user=user, device_id=challenge.device_id)
                resolved_ip = challenge.ip_address or ip_address
                if device is None:
                    device = Device.objects.create(
                        user=user,
                        device_id=challenge.device_id,
                        device_name=challenge.device_name,
                        platform=challenge.platform,
                        mac_address=challenge.mac_address,
                        os=challenge.os,
                        os_version=challenge.os_version,
                        app_version=challenge.app_version,
                        last_used_at=now,
                        last_ip=resolved_ip or None,
                        created_by=user,
                        updated_by=user,
                    )
                else:
                    if device.is_deleted:
                        device.restore()
                    update_fields: list[str] = []
                    for field, value in (
                        ("device_name", challenge.device_name),
                        ("platform", challenge.platform),
                        ("mac_address", challenge.mac_address),
                        ("os", challenge.os),
                        ("os_version", challenge.os_version),
                        ("app_version", challenge.app_version),
                    ):
                        if value and getattr(device, field) != value:
                            setattr(device, field, value)
                            update_fields.append(field)
                    device.last_used_at = now
                    update_fields.append("last_used_at")
                    if resolved_ip:
                        device.last_ip = resolved_ip
                        update_fields.append("last_ip")
                    device.updated_by = user
                    update_fields.extend(["updated_by", "updated_at"])
                    device.save(update_fields=list(dict.fromkeys(update_fields)))
                return user, device
    raise ValidationError(error)
