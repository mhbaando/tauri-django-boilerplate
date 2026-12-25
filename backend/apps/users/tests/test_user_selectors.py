import pytest

from apps.users.models import User
from apps.users.selectors.user import (
    get_user_by_email,
    get_user_by_id,
    list_users,
    user_exists_by_email,
)
from common.exceptions import NotFoundError


@pytest.mark.django_db
def test_get_user_by_email_is_case_insensitive(user):
    found = get_user_by_email(email="TESTUSER@EXAMPLE.COM")
    assert found == user


@pytest.mark.django_db
def test_get_user_by_email_missing_returns_none(db):
    assert get_user_by_email(email="missing@example.com") is None


@pytest.mark.django_db
def test_get_user_by_id(user):
    assert get_user_by_id(user_id=user.pk) == user


@pytest.mark.django_db
def test_get_user_by_id_missing_raises_not_found(db):
    import uuid

    with pytest.raises(NotFoundError):
        get_user_by_id(user_id=uuid.uuid4())


@pytest.mark.django_db
def test_user_exists_by_email(user):
    assert user_exists_by_email(email=user.email) is True
    assert user_exists_by_email(email="nobody@example.com") is False


@pytest.mark.django_db
def test_list_users_excludes_soft_deleted(user):
    deleted = User.objects.create_user(email="deleted@example.com", password="Str0ng-Passw0rd!42")
    deleted.delete()
    assert list(list_users()) == [user]
