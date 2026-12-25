from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import exception_handler

from common.exceptions import ConflictError, DomainError, NotFoundError, ValidationError


def api_exception_handler(exc, context):
    """Map domain exceptions to consistent DRF error responses."""
    if isinstance(exc, DomainError):
        if isinstance(exc, NotFoundError):
            status_code, code = status.HTTP_404_NOT_FOUND, "not_found"
        elif isinstance(exc, ConflictError):
            status_code, code = status.HTTP_409_CONFLICT, "conflict"
        elif isinstance(exc, ValidationError):
            status_code, code = status.HTTP_400_BAD_REQUEST, "validation_error"
        else:
            status_code, code = status.HTTP_400_BAD_REQUEST, "domain_error"
        return Response({"detail": str(exc), "code": code}, status=status_code)
    return exception_handler(exc, context)
