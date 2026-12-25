import logging

from django.conf import settings
from django.core.cache import cache

logger = logging.getLogger(__name__)

PERMISSION_VERSION_KEY = "permissions:version"


def get_permission_version() -> int:
    try:
        version = cache.get(PERMISSION_VERSION_KEY)
        if version is None:
            cache.add(PERMISSION_VERSION_KEY, 1, timeout=None)
            version = cache.get(PERMISSION_VERSION_KEY)
        return int(version) if version is not None else 0
    except Exception:
        return 0


def bump_permission_version() -> int:
    try:
        cache.add(PERMISSION_VERSION_KEY, 1, timeout=None)
        return int(cache.incr(PERMISSION_VERSION_KEY))
    except Exception:
        logger.warning("Permission cache unavailable; falling back to database permissions")
        return 0


def _cache_key(*, user_id, version: int) -> str:
    return f"permissions:user:{user_id}:v{version}"


def get_effective_permissions(user) -> list[str]:
    """Return sorted effective Django permission strings, versioned in Redis/cache."""
    if not getattr(user, "is_authenticated", False):
        return []
    version = get_permission_version()
    key = _cache_key(user_id=user.pk, version=version)
    if version:
        try:
            cached = cache.get(key)
            if cached is not None:
                return list(cached)
        except Exception:
            pass
    # Clear Django's per-instance permission caches so version bumps are honored
    # even for long-lived User objects.
    for attr in ("_perm_cache", "_user_perm_cache", "_group_perm_cache"):
        if hasattr(user, attr):
            delattr(user, attr)
    permissions = sorted(user.get_all_permissions())
    if version:
        try:
            cache.set(
                key,
                permissions,
                timeout=settings.PERMISSION_CACHE_TTL_SECONDS,
            )
        except Exception:
            pass
    return permissions


def has_perm(user, permission: str) -> bool:
    if not getattr(user, "is_authenticated", False):
        return False
    if getattr(user, "is_superuser", False):
        return True
    return permission in set(get_effective_permissions(user))


def has_any_perm(user, permissions) -> bool:
    if not getattr(user, "is_authenticated", False):
        return False
    if getattr(user, "is_superuser", False):
        return True
    effective = set(get_effective_permissions(user))
    return any(permission in effective for permission in permissions)
