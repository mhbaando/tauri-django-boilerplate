import pytest

from apps.users.models import User
from apps.users.services.user import (
    change_user_password,
    register_user,
    update_user_profile,
)
from common.exceptions import ConflictError, ValidationError


@pytest.mark.django_db
def test_register_user_normalizes_email_and_hashes_password():
    user = register_user(
        email="  New.User@Example.COM ",
        password="Str0ng-Passw0rd!42",
        first_name=" New ",
        last_name=" User ",
    )
    assert user.email == "new.user@example.com"
    assert user.first_name == "New"
    assert user.last_name == "User"
    assert user.check_password("Str0ng-Passw0rd!42")
    assert not user.is_staff


@pytest.mark.django_db
def test_register_user_duplicate_email_raises_conflict(user):
    with pytest.raises(ConflictError):
        register_user(email="TESTUSER@example.com", password="Str0ng-Passw0rd!42")


@pytest.mark.django_db
def test_register_user_weak_password_raises_validation_error(db):
    with pytest.raises(ValidationError):
        register_user(email="weak@example.com", password="123")


@pytest.mark.django_db
def test_update_user_profile_sets_audit_field(user):
    actor = User.objects.create_user(email="actor@example.com", password="Str0ng-Passw0rd!42")
    updated = update_user_profile(
        user=user,
        actor=actor,
        first_name="Updated",
        last_name="Name",
    )
    assert updated.first_name == "Updated"
    assert updated.last_name == "Name"
    assert updated.updated_by == actor
    assert updated.created_by is None


@pytest.mark.django_db
def test_update_user_profile_duplicate_email_raises_conflict(user):
    User.objects.create_user(email="taken@example.com", password="Str0ng-Passw0rd!42")
    with pytest.raises(ConflictError):
        update_user_profile(user=user, email="TAKEN@example.com")


@pytest.mark.django_db
def test_change_user_password(user):
    old_hash = user.password
    change_user_password(
        user=user,
        old_password="Str0ng-Passw0rd!42",
        new_password="N3w-Str0ng-Pass!99",
    )
    user.refresh_from_db()
    assert user.password != old_hash
    assert user.check_password("N3w-Str0ng-Pass!99")
    assert user.updated_by == user


@pytest.mark.django_db
def test_change_user_password_wrong_old_password(user):
    with pytest.raises(ValidationError):
        change_user_password(
            user=user,
            old_password="wrong-password",
            new_password="N3w-Str0ng-Pass!99",
        )


@pytest.mark.django_db
def test_base_model_soft_delete_managers_and_restore(user):
    assert User.objects.filter(pk=user.pk).exists()
    assert user.is_deleted is False

    count, detail = user.delete()
    assert count == 1
    assert detail == {"users.User": 1}
    assert user.is_deleted is True
    assert user.deleted_at is not None

    assert not User.objects.filter(pk=user.pk).exists()
    assert User.all_objects.filter(pk=user.pk).exists()
    assert list(User.objects.only_deleted()) == [user]
    assert list(User.objects.with_deleted()) == [user]

    user.restore()
    assert user.is_deleted is False
    assert User.objects.filter(pk=user.pk).exists()


@pytest.mark.django_db
def test_register_user_with_phone():
    user = register_user(
        email="phone@example.com",
        password="Str0ng-Passw0rd!42",
        phone=" +1 555 0199 ",
    )
    assert user.phone == "+1 555 0199"
