from django.urls import Resolver404, resolve

from .policies import RateLimitPolicy, parse_rate

RATE_LIMIT_SCOPE_ATTR = "rate_limit_scope"

# Scoped endpoint limits live here so views and limits can be reviewed together.
# Format: N/s, N/min, N/h, N/day; scoped limits apply per client IP in addition
# to the universal global-IP/global-device limits.
SCOPED_RATE_LIMITS: dict[str, str] = {
    "auth_login": "12/min",
    "auth_otp_verify": "12/min",
    "auth_refresh": "20/min",
    "auth_password_reset_request": "6/min",
    "auth_password_reset_verify": "10/min",
    "auth_password_reset_confirm": "10/min",
    "auth_session_status": "30/min",
}


class UnknownRateLimitScopeError(KeyError):
    pass


def get_scoped_policy(scope: str) -> RateLimitPolicy:
    try:
        rate = SCOPED_RATE_LIMITS[scope]
    except KeyError as exc:
        raise UnknownRateLimitScopeError(f"Unknown rate limit scope: {scope!r}") from exc
    limit, window_seconds = parse_rate(rate)
    return RateLimitPolicy(name=scope, limit=limit, window_seconds=window_seconds)


def scope_for_request(request) -> str | None:
    """Resolve the view's declared scope (class attribute or decorator).

    No URL-to-policy map is maintained: scopes live next to the views, and every
    API route without a declared scope automatically receives the universal
    global IP/device policies.
    """
    try:
        match = resolve(request.path_info)
    except Resolver404:
        return None

    view_class = getattr(match.func, "view_class", None)
    scope = getattr(view_class, RATE_LIMIT_SCOPE_ATTR, None) if view_class else None
    if scope is None:
        scope = getattr(match.func, RATE_LIMIT_SCOPE_ATTR, None)

    if not isinstance(scope, str):
        return None
    scope = scope.strip()
    return scope or None
