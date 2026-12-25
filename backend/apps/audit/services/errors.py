import logging
import traceback
import uuid

from django.http import Http404
from rest_framework.exceptions import (
    APIException,
    AuthenticationFailed,
    NotAuthenticated,
    NotFound,
    PermissionDenied,
    Throttled,
)
from rest_framework.exceptions import ValidationError as DRFValidationError

from apps.audit.context import get_request_context
from apps.audit.models import ErrorLog
from apps.audit.services.audit import sanitize_data, single_line
from common.exceptions import (
    AccessDeniedError,
    AuthenticationError,
    ConflictError,
    DomainError,
    NotFoundError,
    TooManyRequestsError,
    ValidationError,
)

logger = logging.getLogger(__name__)


def _request_uuid(value) -> uuid.UUID | None:
    if value is None or value == "":
        return None
    if isinstance(value, uuid.UUID):
        return value
    try:
        return uuid.UUID(str(value))
    except ValueError, TypeError, AttributeError:
        return None


def _severity_for_status(status_code: int | None) -> str:
    if status_code is not None and status_code >= 500:
        return ErrorLog.Severity.ERROR
    return ErrorLog.Severity.WARNING


def _error_type_for_status(status_code: int) -> str:
    if status_code == 400:
        return ErrorLog.ErrorType.VALIDATION
    if status_code == 401:
        return ErrorLog.ErrorType.AUTHENTICATION
    if status_code == 403:
        return ErrorLog.ErrorType.PERMISSION
    if status_code == 404:
        return ErrorLog.ErrorType.NOT_FOUND
    if status_code == 429:
        return ErrorLog.ErrorType.RATE_LIMIT
    if status_code >= 500:
        return ErrorLog.ErrorType.SERVER_ERROR
    return ErrorLog.ErrorType.CLIENT_ERROR


def _error_type_for_exception(exc: BaseException, status_code: int) -> str:
    if isinstance(exc, DomainError):
        if isinstance(exc, ValidationError):
            return ErrorLog.ErrorType.VALIDATION
        if isinstance(exc, AuthenticationError):
            return ErrorLog.ErrorType.AUTHENTICATION
        if isinstance(exc, AccessDeniedError):
            return ErrorLog.ErrorType.PERMISSION
        if isinstance(exc, NotFoundError):
            return ErrorLog.ErrorType.NOT_FOUND
        if isinstance(exc, TooManyRequestsError):
            return ErrorLog.ErrorType.RATE_LIMIT
        if isinstance(exc, ConflictError):
            return ErrorLog.ErrorType.DOMAIN_ERROR
        return ErrorLog.ErrorType.DOMAIN_ERROR
    if isinstance(exc, DRFValidationError):
        return ErrorLog.ErrorType.VALIDATION
    if isinstance(exc, (NotAuthenticated, AuthenticationFailed)):
        return ErrorLog.ErrorType.AUTHENTICATION
    if isinstance(exc, (PermissionDenied, Http404)):
        return (
            ErrorLog.ErrorType.PERMISSION
            if isinstance(exc, PermissionDenied)
            else ErrorLog.ErrorType.NOT_FOUND
        )
    if isinstance(exc, NotFound):
        return ErrorLog.ErrorType.NOT_FOUND
    if isinstance(exc, Throttled):
        return ErrorLog.ErrorType.RATE_LIMIT
    if isinstance(exc, APIException):
        return _error_type_for_status(status_code)
    return ErrorLog.ErrorType.UNHANDLED


def record_error_log(
    *,
    error_type: str,
    message: str,
    status_code: int | None = None,
    exception_class: str = "",
    method: str = "",
    path: str = "",
    actor=None,
    actor_email: str = "",
    ip_address: str | None = None,
    device_id: str = "",
    device_ip: str | None = None,
    mac_address: str = "",
    os: str = "",
    os_version: str = "",
    app_version: str = "",
    request_id=None,
    traceback: str = "",
    metadata: dict | None = None,
) -> ErrorLog | None:
    """Persist an error log entry. Never raises into request/business flow."""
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

    severity = _severity_for_status(status_code)
    if error_type == ErrorLog.ErrorType.UNHANDLED and status_code is None:
        status_code = 500
    try:
        return ErrorLog.objects.create(
            severity=severity,
            error_type=error_type,
            exception_class=exception_class or "",
            message=single_line(message) or "Error",
            status_code=status_code,
            method=method or "",
            path=path or "",
            actor=actor,
            actor_email=actor_email or "",
            ip_address=ip_address or None,
            device_id=device_id or "",
            device_ip=device_ip or None,
            mac_address=mac_address or "",
            os=os or "",
            os_version=os_version or "",
            app_version=app_version or "",
            request_id=_request_uuid(request_id),
            traceback=traceback or "",
            metadata=sanitize_data(metadata or {}),
        )
    except Exception:
        logger.exception("Failed to persist error log type=%s", error_type)
        return None


def record_error_from_exception(*, exc: BaseException, context: dict, response) -> None:
    """Called by the DRF exception handler wrapper to log every API error."""
    drf_request = context.get("request")
    django_request = getattr(drf_request, "_request", drf_request)
    if django_request is not None:
        try:
            django_request._error_logged = True
        except Exception:
            pass

    request_context = get_request_context()
    user = getattr(drf_request, "user", None)
    actor = user if getattr(user, "is_authenticated", False) else None
    if actor is None and request_context is not None:
        actor = request_context.user
    actor_email = getattr(actor, "email", "") or (
        request_context.actor_email if request_context is not None else ""
    )

    status_code = response.status_code
    response_data = getattr(response, "data", None)
    envelope_message = None
    if isinstance(response_data, dict):
        envelope_message = response_data.get("Message")
    message = envelope_message or str(exc) or "Request failed."

    error_type = _error_type_for_exception(exc, status_code)
    exception_class = f"{exc.__class__.__module__}.{exc.__class__.__qualname__}"
    traceback_text = "".join(traceback.format_exception(type(exc), exc, exc.__traceback__))

    metadata = {"exception_args": [str(arg) for arg in getattr(exc, "args", ())[:3]]}
    record_error_log(
        error_type=error_type,
        message=message,
        status_code=status_code,
        exception_class=exception_class,
        actor=actor,
        actor_email=actor_email,
        traceback=traceback_text,
        metadata=metadata,
    )
