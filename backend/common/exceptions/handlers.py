import logging

from rest_framework import status
from rest_framework.views import exception_handler as drf_exception_handler

from common.exceptions import (
    AccessDeniedError,
    AuthenticationError,
    ConflictError,
    DomainError,
    NotFoundError,
    TooManyRequestsError,
    ValidationError,
)
from common.responses import error_response

logger = logging.getLogger(__name__)


def _flatten_messages(detail, prefix: str = "") -> list[str]:
    if isinstance(detail, dict):
        messages: list[str] = []
        for key, value in detail.items():
            next_prefix = prefix if key in ("detail", "non_field_errors") else f"{prefix}{key}: "
            messages.extend(_flatten_messages(value, next_prefix))
        return messages
    if isinstance(detail, (list, tuple)):
        messages = []
        for item in detail:
            messages.extend(_flatten_messages(item, prefix))
        return messages
    return [f"{prefix}{detail}"]


def _message_from_detail(detail, default: str) -> str:
    messages = [message for message in _flatten_messages(detail) if message]
    if not messages:
        return default
    return " ".join(dict.fromkeys(messages))


def api_exception_handler(exc, context):
    """Return every API error as {"error": True, "Message": ..., "data": []}."""
    if isinstance(exc, DomainError):
        if isinstance(exc, AuthenticationError):
            status_code, default = status.HTTP_401_UNAUTHORIZED, "Authentication failed."
        elif isinstance(exc, AccessDeniedError):
            status_code, default = status.HTTP_403_FORBIDDEN, "Access denied."
        elif isinstance(exc, TooManyRequestsError):
            status_code, default = status.HTTP_429_TOO_MANY_REQUESTS, "Too many requests."
        elif isinstance(exc, NotFoundError):
            status_code, default = status.HTTP_404_NOT_FOUND, "Not found."
        elif isinstance(exc, ConflictError):
            status_code, default = status.HTTP_409_CONFLICT, "Conflict."
        elif isinstance(exc, ValidationError):
            status_code, default = status.HTTP_400_BAD_REQUEST, "Validation failed."
        else:
            status_code, default = status.HTTP_400_BAD_REQUEST, "Bad request."
        return error_response(str(exc) or default, status=status_code)

    response = drf_exception_handler(exc, context)
    if response is not None:
        message = _message_from_detail(response.data, "Request failed.")
        return error_response(
            message,
            status=response.status_code,
            headers=getattr(response, "headers", None),
        )

    logger.error(
        "Unhandled API exception: %s",
        exc,
        exc_info=(type(exc), exc, exc.__traceback__),
    )
    return error_response("Internal server error.", status=status.HTTP_500_INTERNAL_SERVER_ERROR)
