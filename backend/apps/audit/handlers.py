from apps.audit.services.errors import record_error_from_exception
from common.exceptions.handlers import api_exception_handler as base_api_exception_handler


def api_exception_handler(exc, context):
    """Response envelope + persist every API exception to ErrorLog."""
    response = base_api_exception_handler(exc, context)
    if response is not None:
        try:
            record_error_from_exception(exc=exc, context=context, response=response)
        except Exception:
            pass
    return response
