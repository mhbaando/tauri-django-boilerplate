from django.db.models import QuerySet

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


def list_users() -> QuerySet[User]:
    return User.objects.all().order_by("email")
