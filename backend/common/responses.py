from rest_framework import status as http_status
from rest_framework.response import Response


def success_response(
    data=None,
    *,
    message: str = "Success",
    status: int = http_status.HTTP_200_OK,
    headers: dict | None = None,
) -> Response:
    """Uniform success payload: {"error": False, "Message": ..., "data": ...}."""
    return Response(
        {
            "error": False,
            "Message": message,
            "data": data if data is not None else [],
        },
        status=status,
        headers=headers,
    )


def error_response(
    message: str = "Error",
    *,
    data=None,
    status: int = http_status.HTTP_400_BAD_REQUEST,
    headers: dict | None = None,
) -> Response:
    """Uniform error payload: {"error": True, "Message": ..., "data": [...]}."""
    return Response(
        {
            "error": True,
            "Message": message,
            "data": data if data is not None else [],
        },
        status=status,
        headers=headers,
    )
