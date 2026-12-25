from django.db import transaction

from apps.audit.services.audit import record_audit
from apps.users.models import User
from apps.users.selectors.user import user_exists_by_email
from apps.users.validators.user import validate_name, validate_password_strength, validate_phone
from common.exceptions import ConflictError, ValidationError


def _user_snapshot(user: User) -> dict:
    return {
        "email": user.email,
        "first_name": user.first_name,
        "last_name": user.last_name,
        "phone": user.phone,
        "photo": user.photo.name if user.photo else "",
        "is_active": user.is_active,
        "is_staff": user.is_staff,
    }


@transaction.atomic
def create_user(
    *,
    email: str,
    password: str | None = None,
    first_name: str = "",
    last_name: str = "",
    phone: str = "",
    actor: User | None = None,
) -> User:
    normalized_email = email.strip().lower()
    if not normalized_email:
        raise ValidationError("Email cannot be blank.")
    if user_exists_by_email(email=normalized_email):
        raise ConflictError("An account with this email already exists.")
    if password:
        validate_password_strength(password)
    first_name = validate_name(first_name, field="First name")
    last_name = validate_name(last_name, field="Last name")
    phone = validate_phone(phone)
    user = User.objects.create_user(
        email=normalized_email,
        password=password,
        first_name=first_name,
        last_name=last_name,
        phone=phone,
        created_by=actor,
        updated_by=actor,
    )
    record_audit(
        action="user.created",
        actor=actor,
        target_type="user",
        target_id=str(user.id),
        outcome="success",
        status_code=201,
        changes={"after": _user_snapshot(user)},
        metadata={"email": user.email},
    )
    return user


@transaction.atomic
def update_user(*, user: User, actor: User | None = None, **data) -> User:
    before = _user_snapshot(user)
    update_fields: list[str] = []

    if "email" in data:
        email = data["email"].strip().lower()
        if not email:
            raise ValidationError("Email cannot be blank.")
        if email != user.email:
            if user_exists_by_email(email=email):
                raise ConflictError("An account with this email already exists.")
            user.email = email
            update_fields.append("email")

    for field in ("first_name", "last_name"):
        if field in data:
            setattr(
                user,
                field,
                validate_name(data[field], field=field.replace("_", " ").title()),
            )
            update_fields.append(field)

    if "phone" in data:
        user.phone = validate_phone(data["phone"])
        update_fields.append("phone")

    if "photo" in data:
        user.photo = data["photo"]
        update_fields.append("photo")

    if actor is not None:
        user.updated_by = actor
        update_fields.append("updated_by")

    if update_fields:
        user.full_clean()
        update_fields.append("updated_at")
        user.save(update_fields=update_fields)
        record_audit(
            action="user.updated",
            actor=actor,
            target_type="user",
            target_id=str(user.id),
            outcome="success",
            status_code=200,
            changes={"before": before, "after": _user_snapshot(user)},
            metadata={
                "email": user.email,
                "fields": sorted(set(update_fields) - {"updated_at", "updated_by"}),
            },
        )
    return user


@transaction.atomic
def delete_user(*, user: User, actor: User | None = None) -> None:
    before = _user_snapshot(user)
    if actor is not None:
        user.updated_by = actor
        user.save(update_fields=["updated_by", "updated_at"])
    user.delete()
    record_audit(
        action="user.deleted",
        actor=actor,
        target_type="user",
        target_id=str(user.id),
        outcome="success",
        status_code=200,
        changes={"before": before, "after": {"is_deleted": True}},
        metadata={"email": user.email},
    )


@transaction.atomic
def change_user_password(*, user: User, new_password: str, actor: User | None = None) -> User:
    validate_password_strength(new_password, user=user)
    user.set_password(new_password)
    if actor is not None:
        user.updated_by = actor
    user.save(update_fields=["password", "updated_by", "updated_at"])
    record_audit(
        action="user.password_changed",
        actor=actor,
        target_type="user",
        target_id=str(user.id),
        outcome="success",
        status_code=200,
        metadata={"email": user.email},
    )
    return user
