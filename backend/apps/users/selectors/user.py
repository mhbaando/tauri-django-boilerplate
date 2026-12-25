from django.db.models import Q, QuerySet

from apps.auth.models import Device
from apps.users.models import User
from common.exceptions import NotFoundError


def get_user_by_email(*, email: str) -> User | None:
    return User.objects.filter(email=email.strip().lower()).first()


def get_user_by_id(*, user_id) -> User:
    try:
        return User.objects.get(pk=user_id)
    except User.DoesNotExist as exc:
        raise NotFoundError("User not found.") from exc


def user_exists_by_email(*, email: str) -> bool:
    return User.objects.filter(email=email.strip().lower()).exists()


def _parse_bool(value: str | None) -> bool | None:
    if value is None:
        return None
    lowered = str(value).strip().lower()
    if lowered in {"1", "true", "yes", "on"}:
        return True
    if lowered in {"0", "false", "no", "off"}:
        return False
    return None


def list_users(
    *,
    search: str | None = None,
    is_active: str | None = None,
    is_staff: str | None = None,
) -> QuerySet[User]:
    queryset = User.objects.all().order_by("email")
    if search and (query := search.strip()):
        queryset = queryset.filter(
            Q(email__icontains=query)
            | Q(first_name__icontains=query)
            | Q(last_name__icontains=query)
            | Q(phone__icontains=query)
        )
    active_filter = _parse_bool(is_active)
    if active_filter is not None:
        queryset = queryset.filter(is_active=active_filter)
    staff_filter = _parse_bool(is_staff)
    if staff_filter is not None:
        queryset = queryset.filter(is_staff=staff_filter)
    return queryset


def list_user_sessions(*, user: User):
    """All trusted devices/sessions for a user, including soft-deleted history."""
    return Device.all_objects.filter(user=user).order_by("-last_used_at", "-created_at")
