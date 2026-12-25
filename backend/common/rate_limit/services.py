import hashlib
import logging
import math
import time
from dataclasses import dataclass

from django.core.cache import cache

from .policies import RateLimitPolicy

logger = logging.getLogger(__name__)

RATE_LIMIT_CACHE_PREFIX = "rl"


@dataclass(frozen=True)
class RateLimitDecision:
    allowed: bool
    policy: RateLimitPolicy
    limit: int
    remaining: int
    reset_after: int


def _identity_hash(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()[:32]


def _increment_counter(key: str, timeout: int) -> int:
    # Fixed-window counter using atomic Redis SET NX EX + INCR via Django cache.
    # Bucket keys are time-scoped, so no read-modify-write history list is needed.
    if cache.add(key, 1, timeout=timeout):
        return 1
    try:
        return int(cache.incr(key))
    except ValueError:
        # The key can expire between add() and incr(); retry the atomic add once.
        if cache.add(key, 1, timeout=timeout):
            return 1
        return int(cache.incr(key))


def check_rate_limit(
    *,
    policy: RateLimitPolicy,
    identity: str,
    now: float | None = None,
) -> RateLimitDecision:
    """Consume one token from a Redis-backed fixed window.

    Cache failures fail open (logged) so a rate-limit outage cannot take down
    authentication or the entire API; security controls and request limits remain
    in place in the application.
    """
    current = time.time() if now is None else now
    bucket = int(current // policy.window_seconds)
    reset_at = (bucket + 1) * policy.window_seconds
    reset_after = max(1, int(math.ceil(reset_at - current)))
    key = f"{RATE_LIMIT_CACHE_PREFIX}:{policy.name}:{_identity_hash(identity)}:{bucket}"

    try:
        count = _increment_counter(key, policy.window_seconds + 5)
    except Exception:
        logger.warning("Rate limit cache unavailable; allowing request", exc_info=True)
        return RateLimitDecision(
            allowed=True,
            policy=policy,
            limit=policy.limit,
            remaining=policy.limit,
            reset_after=reset_after,
        )

    remaining = max(0, policy.limit - count)
    return RateLimitDecision(
        allowed=count <= policy.limit,
        policy=policy,
        limit=policy.limit,
        remaining=remaining,
        reset_after=reset_after,
    )
