from django.http import JsonResponse

from apps.auth.services.tokens import authenticate_access_token
from common.exceptions import AccessDeniedError, AuthenticationError


class JWTAuthenticationMiddleware:
    """Validate Bearer access tokens on API requests; return 403 envelope if invalid/expired."""

    EXEMPT_PREFIXES = ("/api/v1/auth/",)

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        path = request.path
        if path.startswith("/api/") and not path.startswith(self.EXEMPT_PREFIXES):
            header = request.headers.get("Authorization", "")
            if header.startswith("Bearer "):
                token = header.split(" ", 1)[1].strip()
                try:
                    authenticate_access_token(
                        token=token,
                        device_identifier=request.headers.get("X-Device-Id"),
                    )
                except (AccessDeniedError, AuthenticationError) as exc:
                    return JsonResponse(
                        {"error": True, "Message": str(exc), "data": []},
                        status=403,
                    )
        return self.get_response(request)
