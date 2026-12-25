import pytest

from apps.users.models import User
from apps.users.services.user import create_user, delete_user, update_user
from common.exceptions import ConflictError, ValidationError


@pytest.mark.django_db
def test_create_user_normalizes_email_and_hashes_password():
    user = create_user(
        email="  New.User@Example.COM ",
        password="Str0ng-Passw0rd!42",
        first_name=" New ",
        last_name=" User ",
        phone=" +1 555 0199 ",
    )
    assert user.email == "new.user@example.com"
    assert user.first_name == "New"
    assert user.last_name == "User"
    assert user.phone == "+1 555 0199"
    assert user.check_password("Str0ng-Passw0rd!42")
    assert not user.is_staff


@pytest.mark.django_db
def test_create_user_duplicate_email_raises_conflict(user):
    with pytest.raises(ConflictError):
        create_user(email="TESTUSER@example.com", password="Str0ng-Passw0rd!42")


@pytest.mark.django_db
def test_create_user_weak_password_raises_validation_error(db):
    with pytest.raises(ValidationError):
        create_user(email="weak@example.com", password="123")


@pytest.mark.django_db
def test_update_user_sets_audit_fields_and_phone(user):
    actor = User.objects.create_user(email="actor@example.com", password="Str0ng-Passw0rd!42")
    updated = update_user(
        user=user,
        actor=actor,
        first_name="Updated",
        last_name="Name",
        phone="123456789",
    )
    assert updated.first_name == "Updated"
    assert updated.last_name == "Name"
    assert updated.phone == "123456789"
    assert updated.updated_by == actor
    assert updated.created_by is None


@pytest.mark.django_db
def test_update_user_duplicate_email_raises_conflict(user):
    User.objects.create_user(email="taken@example.com", password="Str0ng-Passw0rd!42")
    with pytest.raises(ConflictError):
        update_user(user=user, email="TAKEN@example.com")


@pytest.mark.django_db
def test_delete_user_soft_deletes_and_sets_actor(user):
    actor = User.objects.create_user(email="actor@example.com", password="Str0ng-Passw0rd!42")
    target = create_user(email="target@example.com", password="Str0ng-Passw0rd!42")

    delete_user(user=target, actor=actor)

    assert target.is_deleted is True
    assert target.updated_by == actor
    assert not User.objects.filter(pk=target.pk).exists()
    assert User.all_objects.filter(pk=target.pk).exists()
    assert list(User.objects.only_deleted()) == [target]

    target.restore()
    assert User.objects.filter(pk=target.pk).exists()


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
