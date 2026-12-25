from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError

from common.exceptions import ValidationError


def validate_password_strength(password: str, user=None) -> None:
    """Run Django's AUTH_PASSWORD_VALIDATORS and raise domain ValidationError."""
    try:
        validate_password(password, user=user)
    except DjangoValidationError as exc:
        raise ValidationError(" ".join(exc.messages)) from exc


def validate_name(name: str, *, field: str = "Name") -> str:
    value = (name or "").strip()
    if len(value) > 150:
        raise ValidationError(f"{field} must be at most 150 characters.")
    return value


def validate_phone(phone: str) -> str:
    value = (phone or "").strip()
    if len(value) > 32:
        raise ValidationError("Phone must be at most 32 characters.")
    return value
