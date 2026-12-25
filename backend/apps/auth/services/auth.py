from dataclasses import dataclass
from datetime import datetime

from django.conf import settings
from django.contrib.auth import authenticate
from django.db import transaction
from django.utils import timezone

from apps.audit.context import update_request_context
from apps.audit.services.audit import record_audit
from apps.auth.models import Device
from apps.auth.selectors.device import get_user_device
from apps.auth.selectors.otp import get_latest_otp
from apps.auth.services.otp import (
    create_otp_challenge,
    send_otp_code,
    verify_otp_challenge,
)
from apps.auth.services.tokens import issue_tokens_for_device
from apps.security.services.attempts import (
    clear_unknown_user_attempts,
    clear_wrong_password_attempts,
    record_unknown_user_attempt,
    record_wrong_password_attempt,
)
from apps.security.services.blocklist import (
    block_machine,
    block_user_account,
    is_device_blocked,
    is_ip_blocked,
    is_user_blocked,
)
from apps.users.models import User
from common.exceptions import (
    AccessDeniedError,
    AuthenticationError,
    TooManyRequestsError,
)


@dataclass(frozen=True)
class LoginResult:
    otp_required: bool
    otp_id: str | None = None
    expires_in: int | None = None
    resend_after: int | None = None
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
    device_ip: str | None = None,
    mac_address: str = "",
    os: str = "",
    os_version: str = "",
    app_version: str = "",
    ip_address: str | None = None,
) -> LoginResult:
    """Step 1: verify password. Trusted device gets tokens; new device gets OTP."""
    normalized_email = email.strip().lower()
    device_id = device_id.strip()
    device_metadata = {
        "device_name": device_name.strip(),
        "platform": platform.strip().lower(),
        "mac_address": (
            ""
            if mac_address.strip().lower() in {"", "unavailable", "unknown", "n/a"}
            else mac_address.strip().upper()
        ),
        "os": (os or platform).strip().lower(),
        "os_version": os_version.strip(),
        "app_version": app_version.strip(),
    }
    device_ip_address = device_ip.strip() if isinstance(device_ip, str) else None
    device_ip_address = device_ip_address or None
    update_request_context(
        device_id=device_id,
        device_ip=device_ip_address,
        mac_address=device_metadata["mac_address"],
        os=device_metadata["os"],
        os_version=device_metadata["os_version"],
        app_version=device_metadata["app_version"],
    )

    # Defense in depth: middleware blocks these for HTTP requests too.
    if is_ip_blocked(ip_address) or is_device_blocked(device_id):
        record_audit(
            action="auth.login.denied",
            actor_email=normalized_email,
            outcome="denied",
            status_code=403,
            metadata={"reason": "blocked_machine", "device_id": device_id},
        )
        raise AccessDeniedError("Access denied.")

    user_record = User.objects.filter(email=normalized_email).first()
    if user_record is not None and (
        not user_record.is_active or is_user_blocked(str(user_record.id))
    ):
        record_audit(
            action="auth.login.denied",
            actor=user_record,
            actor_email=normalized_email,
            target_type="user",
            target_id=str(user_record.id),
            outcome="denied",
            status_code=403,
            metadata={"reason": "user_inactive_or_blocked", "device_id": device_id},
        )
        raise AccessDeniedError("Access denied.")

    user = authenticate(email=normalized_email, password=password)
    if user is None:
        if user_record is None:
            failures = record_unknown_user_attempt(
                email=normalized_email,
                ip_address=ip_address,
                device_id=device_id,
            )
            blocked = failures >= settings.UNKNOWN_USER_MAX_ATTEMPTS
            record_audit(
                action="auth.login.failed",
                actor_email=normalized_email,
                outcome="denied" if blocked else "failure",
                status_code=403 if blocked else 401,
                target_type="user" if user_record else "",
                target_id=str(user_record.id) if user_record else "",
                metadata={
                    "reason": "unknown_user",
                    "attempts": failures,
                    "blocked": blocked,
                    "device_id": device_id,
                },
            )
            if blocked:
                block_machine(
                    ip_address=ip_address,
                    device_id=device_id,
                    reason="unknown_user",
                    metadata={"attempts": failures},
                )
                raise AccessDeniedError("Access denied.")
        else:
            failures = record_wrong_password_attempt(
                user=user_record,
                email=normalized_email,
                ip_address=ip_address,
                device_id=device_id,
            )
            blocked = failures >= settings.WRONG_PASSWORD_MAX_ATTEMPTS
            record_audit(
                action="auth.login.failed",
                actor=user_record,
                actor_email=normalized_email,
                target_type="user",
                target_id=str(user_record.id),
                outcome="denied" if blocked else "failure",
                status_code=403 if blocked else 401,
                metadata={
                    "reason": "wrong_password",
                    "attempts": failures,
                    "blocked": blocked,
                    "device_id": device_id,
                },
            )
            if blocked:
                block_user_account(
                    user=user_record,
                    device_id=device_id,
                    ip_address=ip_address,
                    reason="wrong_password",
                    metadata={"attempts": failures},
                )
                raise AccessDeniedError("Access denied.")
        # Generic message avoids user enumeration (OWASP authentication guidance).
        raise AuthenticationError("Invalid email or password.")

    clear_unknown_user_attempts(ip_address=ip_address, device_id=device_id)
    clear_wrong_password_attempts(user=user)

    now = timezone.now()
    device = get_user_device(user=user, device_id=device_id)
    if device is not None:
        update_fields = ["last_used_at", "updated_at"]
        for field, value in device_metadata.items():
            if value and getattr(device, field) != value:
                setattr(device, field, value)
                update_fields.append(field)
        resolved_ip = device_ip_address or ip_address
        if resolved_ip:
            device.last_ip = resolved_ip
            update_fields.append("last_ip")
        device.last_used_at = now
        device.save(update_fields=list(dict.fromkeys(update_fields)))
        tokens = issue_tokens_for_device(user=user, device=device)
        record_audit(
            action="auth.login.success",
            actor=user,
            target_type="device",
            target_id=str(device.id),
            outcome="success",
            status_code=200,
            metadata={"otp_required": False, "device_id": device_id},
        )
        return LoginResult(otp_required=False, tokens=tokens, device=device)

    latest = get_latest_otp(user=user, device_id=device_id)
    next_level = 1
    if latest is not None and latest.verified_at is None:
        next_level = latest.cooldown_level + 1
        if latest.cooldown_until is not None and now < latest.cooldown_until:
            remaining = max(1, int((latest.cooldown_until - now).total_seconds()))
            still_usable = latest.consumed_at is None and not latest.is_expired
            if still_usable:
                # Keep the pending challenge's device metadata fresh for verification.
                challenge_update_fields: list[str] = []
                for field, value in device_metadata.items():
                    if value and getattr(latest, field) != value:
                        setattr(latest, field, value)
                        challenge_update_fields.append(field)
                if device_ip_address and latest.ip_address != device_ip_address:
                    latest.ip_address = device_ip_address
                    challenge_update_fields.append("ip_address")
                if challenge_update_fields:
                    latest.save(
                        update_fields=list(dict.fromkeys(challenge_update_fields + ["updated_at"]))
                    )
                # Resend during cooldown: reuse the active challenge, no new email.
                record_audit(
                    action="auth.login.otp_challenge",
                    actor=user,
                    target_type="otp_challenge",
                    target_id=str(latest.id),
                    outcome="success",
                    status_code=200,
                    metadata={
                        "otp_required": True,
                        "reused": True,
                        "device_id": device_id,
                        "resend_after": remaining,
                    },
                )
                return LoginResult(
                    otp_required=True,
                    otp_id=str(latest.id),
                    expires_in=_expires_in_seconds(latest.expires_at, now),
                    resend_after=remaining,
                )
            raise TooManyRequestsError(f"Too many OTP requests. Try again in {remaining} seconds.")

    with transaction.atomic():
        challenge, code = create_otp_challenge(
            user=user,
            device_id=device_id,
            device_name=device_metadata["device_name"],
            platform=device_metadata["platform"],
            ip_address=device_ip_address or ip_address,
            cooldown_level=next_level,
            mac_address=device_metadata["mac_address"],
            os=device_metadata["os"],
            os_version=device_metadata["os_version"],
            app_version=device_metadata["app_version"],
        )
    send_otp_code(user=user, code=code)
    record_audit(
        action="auth.login.otp_challenge",
        actor=user,
        target_type="otp_challenge",
        target_id=str(challenge.id),
        outcome="success",
        status_code=200,
        metadata={
            "otp_required": True,
            "reused": False,
            "device_id": device_id,
            "cooldown_level": challenge.cooldown_level,
        },
    )
    return LoginResult(
        otp_required=True,
        otp_id=str(challenge.id),
        expires_in=_expires_in_seconds(challenge.expires_at, now),
        resend_after=_expires_in_seconds(challenge.cooldown_until, now),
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
    record_audit(
        action="auth.otp.verified",
        actor=user,
        target_type="device",
        target_id=str(device.id),
        outcome="success",
        status_code=200,
        metadata={"device_id": device.device_id},
    )
    return tokens, device
