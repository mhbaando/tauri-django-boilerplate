import logging

from django.conf import settings
from django.http import JsonResponse

from .policies import get_policy
from .scopes import (
    UnknownRateLimitScopeError,
    get_scoped_policy,
    scope_for_request,
)
from .services import RateLimitDecision, check_rate_limit

logger = logging.getLogger(__name__)


def _client_ip(request) -> str:
    # Loopback sidecar deployment: never trust spoofable X-Forwarded-For unless a
    # trusted proxy layer is explicitly introduced later.
    return (request.META.get("REMOTE_ADDR") or "").strip() or "unknown"


def _apply_rate_headers(response, decision: RateLimitDecision) -> None:
    response["X-RateLimit-Policy"] = decision.policy.name
    response["X-RateLimit-Limit"] = str(decision.limit)
    response["X-RateLimit-Remaining"] = str(decision.remaining)
    response["X-RateLimit-Reset"] = str(decision.reset_after)


class ApiRateLimitMiddleware:
    """Redis-backed layered rate limiter for every `/api/` request.

    Runs before Blocklist/JWT/DRF, so blocked devices, invalid tokens, public auth
    calls, private APIs, and error paths are all counted consistently.
    Policies: global per-IP cap -> global per-device cap -> endpoint-specific cap.
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if not getattr(settings, "RATE_LIMIT_ENABLED", True):
            return self.get_response(request)

        path = request.path
        if not path.startswith("/api/") or request.method == "OPTIONS":
            return self.get_response(request)

        ip = _client_ip(request)
        device_id = (request.headers.get("X-Device-Id") or "").strip()[:128]
        endpoint_scope = scope_for_request(request)

        checks: list[tuple[str, str]] = [("global_ip", ip)]
        if device_id:
            checks.append(("global_device", device_id))
        if endpoint_scope:
            # Scoped policies are keyed by client IP to resist X-Device-Id spoofing.
            checks.append((endpoint_scope, ip))

        report_decision: RateLimitDecision | None = None

        for name, identity in checks:
            try:
                if name in ("global_ip", "global_device"):
                    policy = get_policy(name)
                else:
                    policy = get_scoped_policy(name)
            except KeyError, ValueError, UnknownRateLimitScopeError:
                logger.error("Ignoring invalid rate limit scope=%s path=%s", name, path)
                continue
            decision = check_rate_limit(policy=policy, identity=identity)
            report_decision = decision

            if not decision.allowed:
                logger.warning(
                    "Rate limit exceeded policy=%s path=%s method=%s ip=%s device=%s",
                    name,
                    path,
                    request.method,
                    ip,
                    device_id or "-",
                )
                response = JsonResponse(
                    {
                        "error": True,
                        "Message": (
                            f"Too many requests. Try again in {decision.reset_after} seconds."
                        ),
                        "data": [],
                    },
                    status=429,
                )
                response["Retry-After"] = str(decision.reset_after)
                _apply_rate_headers(response, decision)
                return response

        response = self.get_response(request)
        if report_decision is not None:
            _apply_rate_headers(response, report_decision)
        return response
