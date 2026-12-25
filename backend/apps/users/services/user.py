from django.db import transaction

from apps.users.models import User
from apps.users.selectors.user import user_exists_by_email
from apps.users.validators.user import validate_name, validate_password_strength, validate_phone
from common.exceptions import ConflictError, ValidationError


@transaction.atomic
def register_user(
    *,
    email: str,
    password: str,
    first_name: str = "",
    last_name: str = "",
    phone: str = "",
    created_by: User | None = None,
) -> User:
    normalized_email = email.strip().lower()
    if not normalized_email:
        raise ValidationError("Email cannot be blank.")
    if user_exists_by_email(email=normalized_email):
        raise ConflictError("An account with this email already exists.")
    validate_password_strength(password)
    first_name = validate_name(first_name, field="First name")
    last_name = validate_name(last_name, field="Last name")
    phone = validate_phone(phone)

    return User.objects.create_user(
        email=normalized_email,
        password=password,
        first_name=first_name,
        last_name=last_name,
        phone=phone,
        created_by=created_by,
        updated_by=created_by,
    )


@transaction.atomic
def update_user_profile(*, user: User, actor: User | None = None, **data) -> User:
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
    return user


@transaction.atomic
def change_user_password(
    *,
    user: User,
    old_password: str,
    new_password: str,
    actor: User | None = None,
) -> None:
    if not user.check_password(old_password):
        raise ValidationError("Current password is incorrect.")
    validate_password_strength(new_password, user=user)
    user.set_password(new_password)
    user.updated_by = actor or user
    user.save(update_fields=["password", "updated_by", "updated_at"])
