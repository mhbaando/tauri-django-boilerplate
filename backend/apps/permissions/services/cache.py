import logging

from django.conf import settings
from django.contrib.auth.models import Permission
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
    if not getattr(user, "is_active", True):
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
    # Least privilege: superusers do not bypass authorization. Effective
    # permissions come only from explicit user and group permission assignments.
    for attr in ("_perm_cache", "_user_perm_cache", "_group_perm_cache"):
        if hasattr(user, attr):
            delattr(user, attr)
    direct_permissions = user.user_permissions.values_list("content_type__app_label", "codename")
    group_permissions = Permission.objects.filter(group__in=user.groups.all()).values_list(
        "content_type__app_label", "codename"
    )
    permissions = sorted(
        {f"{app_label}.{codename}" for app_label, codename in direct_permissions}
        | {f"{app_label}.{codename}" for app_label, codename in group_permissions}
    )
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
    return permission in set(get_effective_permissions(user))


def has_any_perm(user, permissions) -> bool:
    if not getattr(user, "is_authenticated", False):
        return False
    effective = set(get_effective_permissions(user))
    return any(permission in effective for permission in permissions)
