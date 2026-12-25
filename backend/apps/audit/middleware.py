import ipaddress
import logging
import time
import traceback
import uuid

from apps.audit.context import (
    RequestContext,
    reset_request_context,
    set_request_context,
)
from apps.audit.models import ErrorLog
from apps.audit.services.audit import record_audit, sanitize_data
from apps.audit.services.errors import _error_type_for_status, record_error_log

logger = logging.getLogger(__name__)

AUDIT_EXCLUDED_PREFIXES = (
    "/api/health/",
    "/static/",
    "/media/",
    "/favicon.ico",
)


def _valid_ip(value: str | None) -> str | None:
    value = (value or "").strip()
    if not value:
        return None
    try:
        return str(ipaddress.ip_address(value))
    except ValueError:
        return None


class RequestAuditMiddleware:
    """Set request correlation context, log every request to AuditLog and errors to ErrorLog."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if request.path.startswith(AUDIT_EXCLUDED_PREFIXES):
            return self.get_response(request)

        request_id = str(uuid.uuid4())
        user = getattr(request, "user", None)
        authenticated = bool(getattr(user, "is_authenticated", False))
        headers = request.headers
        context = RequestContext(
            request_id=request_id,
            method=request.method,
            path=request.path,
            ip_address=request.META.get("REMOTE_ADDR") or None,
            device_id=(headers.get("X-Device-Id") or "").strip()[:128],
            device_ip=_valid_ip(headers.get("X-Device-IP")),
            mac_address=(headers.get("X-Device-MAC") or "").strip().upper()[:64],
            os=(headers.get("X-Device-OS") or "").strip().lower()[:50],
            os_version=(headers.get("X-Device-OS-Version") or "").strip()[:64],
            app_version=(headers.get("X-App-Version") or "").strip()[:32],
            user=user if authenticated else None,
            actor_email=getattr(user, "email", "") if authenticated else "",
        )
        token = set_request_context(context)
        started = time.monotonic()
        try:
            try:
                response = self.get_response(request)
            except Exception as exc:
                duration_ms = int((time.monotonic() - started) * 1000)
                record_error_log(
                    error_type=ErrorLog.ErrorType.UNHANDLED,
                    message=str(exc) or exc.__class__.__name__,
                    status_code=500,
                    exception_class=f"{exc.__class__.__module__}.{exc.__class__.__qualname__}",
                    traceback="".join(
                        traceback.format_exception(type(exc), exc, exc.__traceback__)
                    ),
                )
                record_audit(
                    action="http.request",
                    outcome="failure",
                    status_code=500,
                    duration_ms=duration_ms,
                    metadata={"exception": exc.__class__.__name__},
                )
                raise

            status_code = response.status_code
            duration_ms = int((time.monotonic() - started) * 1000)
            if status_code >= 400 and not getattr(request, "_error_logged", False):
                record_error_log(
                    error_type=_error_type_for_status(status_code),
                    message=f"HTTP {status_code} {request.method} {request.path}",
                    status_code=status_code,
                    metadata={"source": "middleware"},
                )
            try:
                response["X-Request-ID"] = request_id
            except Exception:
                pass
            outcome = (
                "success" if status_code < 400 else ("denied" if status_code == 403 else "failure")
            )
            record_audit(
                action="http.request",
                outcome=outcome,
                status_code=status_code,
                duration_ms=duration_ms,
                metadata={"query": sanitize_data(request.GET.dict())},
            )
            return response
        finally:
            reset_request_context(token)
