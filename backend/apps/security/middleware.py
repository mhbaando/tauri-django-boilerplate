from django.http import JsonResponse

from apps.security.services.blocklist import is_device_blocked, is_ip_blocked

BLOCKLIST_EXEMPT_PREFIXES = ("/api/health/",)


def get_client_ip(request) -> str | None:
    return request.META.get("REMOTE_ADDR") or None


class BlocklistMiddleware:
    """Reject blocked IP/device machines before requests reach API views."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if request.path.startswith("/api/") and not request.path.startswith(
            BLOCKLIST_EXEMPT_PREFIXES
        ):
            if is_ip_blocked(get_client_ip(request)) or is_device_blocked(
                request.headers.get("X-Device-Id")
            ):
                return JsonResponse(
                    {"error": True, "Message": "Access denied.", "data": []},
                    status=403,
                )
        return self.get_response(request)
