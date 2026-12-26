import hashlib
import logging
from urllib.parse import parse_qsl, urlencode

from django.conf import settings
from django.core.cache import cache

logger = logging.getLogger(__name__)

GLOBAL_VERSION_KEY = "api:cache:global"
NAMESPACE_VERSION_PREFIX = "api:cache:version:"
RESPONSE_KEY_PREFIX = "api:cache:response:"


def _version_key(namespace: str | None = None) -> str:
    if not namespace:
        return GLOBAL_VERSION_KEY
    return f"{NAMESPACE_VERSION_PREFIX}{namespace}"


def get_cache_version(namespace: str | None = None) -> int:
    key = _version_key(namespace)
    try:
        version = cache.get(key)
        if version is None:
            cache.add(key, 1, timeout=None)
            version = cache.get(key)
        return int(version) if version is not None else 0
    except Exception:
        return 0


def bump_cache_version(namespace: str | None = None) -> int:
    key = _version_key(namespace)
    try:
        cache.add(key, 1, timeout=None)
        return int(cache.incr(key))
    except Exception:
        logger.warning("Cache version backend unavailable for %s", namespace or "global")
        return 0


def invalidate_namespaces(*namespaces: str) -> None:
    for namespace in sorted({name for name in namespaces if name}):
        bump_cache_version(namespace)


def clear_all_response_cache() -> int:
    return bump_cache_version(None)


def namespace_for_path(path: str) -> str:
    parts = [part for part in path.split("/") if part]
    if len(parts) >= 3 and parts[0] == "api":
        return parts[2]
    return "api"


def build_cache_key(request) -> str | None:
    """Return a versioned cache key for authenticated JSON GET API requests."""
    if not getattr(settings, "API_RESPONSE_CACHE_ENABLED", True):
        return None
    if request.method != "GET":
        return None
    path = request.path
    if not path.startswith("/api/") or path.startswith(
        ("/api/health/", "/api/v1/auth/", "/api/v1/audit/")
    ):
        return None
    authorization = request.headers.get("Authorization", "")
    if not authorization:
        # JWT-authenticated requests only; never mix anonymous/session/forced users.
        return None

    namespace = namespace_for_path(path)
    query = urlencode(
        sorted(parse_qsl(request.META.get("QUERY_STRING", ""), keep_blank_values=True))
    )
    from apps.permissions.services.cache import get_permission_version

    material = "|".join(
        [
            path,
            query,
            hashlib.sha256(authorization.encode("utf-8")).hexdigest(),
            request.headers.get("X-Device-Id", ""),
            str(get_cache_version(namespace)),
            str(get_cache_version()),
            str(get_permission_version()),
        ]
    )
    return RESPONSE_KEY_PREFIX + hashlib.sha256(material.encode("utf-8")).hexdigest()
