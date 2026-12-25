from dataclasses import dataclass
from datetime import datetime

from django.conf import settings
from django.contrib.auth import authenticate
from django.db import transaction
from django.utils import timezone

from apps.auth.models import Device
from apps.auth.selectors.device import get_user_device
from apps.auth.selectors.otp import get_pending_otp
from apps.auth.services.otp import (
    create_otp_challenge,
    send_otp_code,
    verify_otp_challenge,
)
from apps.auth.services.tokens import issue_tokens_for_device
from common.exceptions import AuthenticationError


@dataclass(frozen=True)
class LoginResult:
    otp_required: bool
    otp_id: str | None = None
    expires_in: int | None = None
    tokens: dict[str, str] | None = None
    device: Device | None = None


def _expires_in_seconds(expires_at: datetime, now: datetime) -> int:
    return max(0, int((expires_at - now).total_seconds()))


def login_with_password(
    *,
    email: str,
    password: str,
    device_id: str,
    device_name: str = "",
    platform: str = "",
    ip_address: str | None = None,
) -> LoginResult:
    """Step 1: verify password. Trusted device gets tokens; new device gets OTP."""
    normalized_email = email.strip().lower()
    device_id = device_id.strip()

    user = authenticate(email=normalized_email, password=password)
    if user is None or not user.is_active:
        # Generic message avoids user enumeration (OWASP authentication guidance).
        raise AuthenticationError("Invalid email or password.")

    now = timezone.now()
    device = get_user_device(user=user, device_id=device_id)
    if device is not None:
        device.last_used_at = now
        update_fields = ["last_used_at", "updated_at"]
        if ip_address:
            device.last_ip = ip_address
            update_fields.append("last_ip")
        device.save(update_fields=update_fields)
        tokens = issue_tokens_for_device(user=user, device=device)
        return LoginResult(otp_required=False, tokens=tokens, device=device)

    pending = get_pending_otp(user=user, device_id=device_id)
    if (
        pending is not None
        and (now - pending.created_at).total_seconds() < settings.OTP_RESEND_COOLDOWN_SECONDS
    ):
        return LoginResult(
            otp_required=True,
            otp_id=str(pending.id),
            expires_in=_expires_in_seconds(pending.expires_at, now),
        )

    with transaction.atomic():
        challenge, code = create_otp_challenge(
            user=user,
            device_id=device_id,
            device_name=device_name,
            platform=platform,
            ip_address=ip_address,
        )
    send_otp_code(user=user, code=code)
    return LoginResult(
        otp_required=True,
        otp_id=str(challenge.id),
        expires_in=_expires_in_seconds(challenge.expires_at, now),
    )


def verify_otp_and_issue_tokens(
    *,
    otp_id,
    code: str,
    ip_address: str | None = None,
) -> tuple[dict[str, str], Device]:
    """Step 2: verify OTP, trust the device, then issue device-bound JWTs."""
    user, device = verify_otp_challenge(otp_id=otp_id, code=code, ip_address=ip_address)
    tokens = issue_tokens_for_device(user=user, device=device)
    return tokens, device
