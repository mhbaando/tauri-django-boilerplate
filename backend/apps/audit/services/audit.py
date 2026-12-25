import logging
import uuid
from typing import Any

from apps.audit.context import get_request_context
from apps.audit.models import AuditLog

logger = logging.getLogger(__name__)

_SENSITIVE_KEY_PARTS = (
    "password",
    "token",
    "secret",
    "otp",
    "authorization",
    "api_key",
    "private_key",
)
_SENSITIVE_EXACT_KEYS = {"code", "access", "refresh", "key", "pin"}


def _is_sensitive_key(key: Any) -> bool:
    lower = str(key).lower()
    if lower in _SENSITIVE_EXACT_KEYS:
        return True
    return any(part in lower for part in _SENSITIVE_KEY_PARTS)


def sanitize_data(value: Any) -> Any:
    """Recursively redact sensitive fields and make values JSON-safe."""
    if isinstance(value, dict):
        return {
            str(key): "***" if _is_sensitive_key(key) else sanitize_data(item)
            for key, item in value.items()
        }
    if isinstance(value, (list, tuple, set)):
        return [sanitize_data(item) for item in value]
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    return str(value)


def single_line(value: str, *, limit: int = 2000) -> str:
    cleaned = " ".join(str(value or "").split())
    return cleaned[:limit]


def _request_uuid(value) -> uuid.UUID | None:
    if value is None or value == "":
        return None
    if isinstance(value, uuid.UUID):
        return value
    try:
        return uuid.UUID(str(value))
    except ValueError, TypeError, AttributeError:
        return None


def record_audit(
    *,
    action: str,
    actor=None,
    actor_email: str = "",
    target_type: str = "",
    target_id: str = "",
    outcome: str = AuditLog.Outcome.SUCCESS,
    method: str = "",
    path: str = "",
    status_code: int | None = None,
    duration_ms: int | None = None,
    ip_address: str | None = None,
    device_id: str = "",
    device_ip: str | None = None,
    mac_address: str = "",
    os: str = "",
    os_version: str = "",
    app_version: str = "",
    request_id=None,
    message: str = "",
    changes: dict | None = None,
    metadata: dict | None = None,
) -> AuditLog | None:
    """Create an audit log entry. Never raises into request/business flow."""
    context = get_request_context()
    if context is not None:
        if actor is None:
            actor = context.user
        if not actor_email:
            actor_email = context.actor_email or getattr(actor, "email", "")
        method = method or context.method
        path = path or context.path
        ip_address = ip_address or context.ip_address
        device_id = device_id or context.device_id
        device_ip = device_ip or context.device_ip
        mac_address = mac_address or context.mac_address
        os = os or context.os
        os_version = os_version or context.os_version
        app_version = app_version or context.app_version
        request_id = request_id or context.request_id
    if not actor_email and actor is not None:
        actor_email = getattr(actor, "email", "")

    try:
        return AuditLog.objects.create(
            action=action,
            outcome=outcome,
            actor=actor,
            actor_email=actor_email or "",
            target_type=target_type or "",
            target_id=str(target_id) if target_id else "",
            method=method or "",
            path=path or "",
            status_code=status_code,
            duration_ms=duration_ms,
            ip_address=ip_address or None,
            device_id=device_id or "",
            device_ip=device_ip or None,
            mac_address=mac_address or "",
            os=os or "",
            os_version=os_version or "",
            app_version=app_version or "",
            request_id=_request_uuid(request_id),
            message=single_line(message),
            changes=sanitize_data(changes or {}),
            metadata=sanitize_data(metadata or {}),
            created_by=actor if getattr(actor, "pk", None) else None,
        )
    except Exception:
        logger.exception("Failed to persist audit log action=%s", action)
        return None
