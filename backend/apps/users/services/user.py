import secrets
from string import ascii_lowercase, ascii_uppercase, digits

from django.conf import settings
from django.db import transaction

from apps.audit.services.audit import record_audit
from apps.users.models import User
from apps.users.selectors.user import user_exists_by_email
from apps.users.validators.user import validate_name, validate_password_strength, validate_phone
from common.exceptions import ConflictError, ValidationError
from common.notifications import send_channel_message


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
def change_user_password(
    *,
    user: User,
    old_password: str,
    new_password: str,
    actor: User | None = None,
) -> User:
    if not old_password or not user.check_password(old_password):
        raise ValidationError("Current password is incorrect.")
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


def generate_random_password(*, user: User | None = None, length: int = 16) -> str:
    lower = ascii_lowercase.translate(str.maketrans("", "", "l"))
    upper = ascii_uppercase.translate(str.maketrans("", "", "IO"))
    numeric = digits.translate(str.maketrans("", "", "01"))
    symbols = "!@#$%^&*-_=+"
    alphabet = lower + upper + numeric + symbols
    if length < 12:
        length = 12
    for _ in range(10):
        required = [
            secrets.choice(lower),
            secrets.choice(upper),
            secrets.choice(numeric),
            secrets.choice(symbols),
        ]
        remainder = [secrets.choice(alphabet) for _ in range(length - len(required))]
        password = "".join(required + remainder)
        characters = list(password)
        secrets.SystemRandom().shuffle(characters)
        candidate = "".join(characters)
        try:
            validate_password_strength(candidate, user=user)
        except ValidationError:
            continue
        return candidate
    raise ValidationError("Could not generate a strong password.")


@transaction.atomic
def reset_user_password(*, user: User, actor: User | None = None) -> tuple[User, str]:
    """Generate a random strong password, update the user, and deliver it by channel."""
    password = generate_random_password(user=user)
    user.set_password(password)
    if actor is not None:
        user.updated_by = actor
    user.save(update_fields=["password", "updated_by", "updated_at"])

    channel = settings.PASSWORD_RESET_DELIVERY_CHANNEL
    subject = "Your Boilerplate password has been reset"
    message = (
        f"Your password has been reset. Your new temporary password is: {password}\n\n"
        "Sign in with this password and change it as soon as possible."
    )
    delivered_channel = send_channel_message(
        user=user,
        subject=subject,
        message=message,
        channel=channel,
    )
    record_audit(
        action="user.password_reset",
        actor=actor,
        target_type="user",
        target_id=str(user.id),
        outcome="success",
        status_code=200,
        metadata={"email": user.email, "channel": delivered_channel},
    )
    return user, delivered_channel


@transaction.atomic
def block_user_session(*, user: User, device, actor: User | None = None):
    from apps.security.services.blocklist import block_device

    return block_device(
        device_id=device.device_id,
        reason="manual",
        user=user,
        actor=actor,
    )


@transaction.atomic
def unblock_user_session(*, user: User, device, actor: User | None = None):
    from apps.security.selectors.blocklist import get_active_block
    from apps.security.services.blocklist import unblock_entry

    entry = get_active_block(block_type="device", value=device.device_id)
    if entry is None:
        raise ValidationError("No active block found for this session.")
    return unblock_entry(entry=entry, actor=actor)
