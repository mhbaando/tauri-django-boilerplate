import re
from dataclasses import dataclass

from django.conf import settings

DEFAULT_RATE_LIMITS = {
    "global_ip": "300/min",
    "global_device": "120/min",
    "auth_login": "12/min",
    "auth_otp_verify": "12/min",
    "auth_refresh": "20/min",
    "auth_password_reset_request": "6/min",
    "auth_password_reset_confirm": "10/min",
    "auth_session_status": "30/min",
    "health": "60/min",
}

ENDPOINT_POLICY_SCOPES = {
    "/api/v1/auth/login/": "auth_login",
    "/api/v1/auth/otp/verify/": "auth_otp_verify",
    "/api/v1/auth/token/refresh/": "auth_refresh",
    "/api/v1/auth/password-reset/request/": "auth_password_reset_request",
    "/api/v1/auth/password-reset/confirm/": "auth_password_reset_confirm",
    "/api/v1/auth/session/status/": "auth_session_status",
    "/api/health/": "health",
}

_RATE_PATTERN = re.compile(r"^\s*(\d+)\s*/\s*(s|sec|m|min|h|hour|d|day)\s*$")
_PERIOD_SECONDS = {
    "s": 1,
    "sec": 1,
    "m": 60,
    "min": 60,
    "h": 3600,
    "hour": 3600,
    "d": 86400,
    "day": 86400,
}


@dataclass(frozen=True)
class RateLimitPolicy:
    name: str
    limit: int
    window_seconds: int


def parse_rate(rate: str) -> tuple[int, int]:
    match = _RATE_PATTERN.match(rate or "")
    if not match:
        raise ValueError(f"Invalid rate limit expression: {rate!r}")
    limit = int(match.group(1))
    if limit <= 0:
        raise ValueError(f"Rate limit must be positive: {rate!r}")
    return limit, _PERIOD_SECONDS[match.group(2)]


def get_policy(name: str) -> RateLimitPolicy:
    configured = getattr(settings, "RATE_LIMIT_POLICIES", {}) or {}
    rate = configured.get(name, DEFAULT_RATE_LIMITS[name])
    limit, window_seconds = parse_rate(rate)
    return RateLimitPolicy(name=name, limit=limit, window_seconds=window_seconds)


def policy_scope_for_path(path: str) -> str | None:
    normalized = path if path.endswith("/") else f"{path}/"
    return ENDPOINT_POLICY_SCOPES.get(normalized)
