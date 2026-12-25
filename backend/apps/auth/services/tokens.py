import secrets

from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.settings import api_settings
from rest_framework_simplejwt.tokens import AccessToken, RefreshToken

from apps.auth.selectors.device import get_user_device_by_id
from apps.security.services.blocklist import is_device_blocked, is_user_blocked
from apps.users.models import User
from common.exceptions import AccessDeniedError, AuthenticationError


def issue_tokens_for_device(*, user: User, device) -> dict[str, str]:
    refresh = RefreshToken.for_user(user)
    refresh["device_id"] = str(device.id)
    return {"access": str(refresh.access_token), "refresh": str(refresh)}


def _get_active_user(user_id) -> User | None:
    if not user_id:
        return None
    try:
        return User.objects.filter(pk=user_id, is_active=True).first()
    except ValueError, DjangoValidationError:
        return None


def _check_device_binding(*, token, user: User, device_identifier: str | None) -> None:
    device_claim = token.get("device_id")
    if not device_claim or not device_identifier:
        raise AuthenticationError("Device information missing.")
    device = get_user_device_by_id(user=user, device_id=device_claim)
    if device is None or not secrets.compare_digest(device.device_id, device_identifier):
        raise AuthenticationError("Device is not recognized.")
    if is_device_blocked(device.device_id):
        raise AccessDeniedError("Access denied.")


def authenticate_access_token(
    *,
    token: str | bytes,
    device_identifier: str | None,
) -> tuple[User, object, AccessToken]:
    try:
        access = AccessToken(token)
    except TokenError as exc:
        raise AuthenticationError(str(exc) or "Invalid or expired token.") from exc

    if access.get("token_type") != "access":
        raise AuthenticationError("Invalid token type.")

    user = _get_active_user(access.get(api_settings.USER_ID_CLAIM))
    if user is None:
        raise AuthenticationError("User not found or inactive.")
    if is_user_blocked(str(user.id)):
        raise AccessDeniedError("Access denied.")

    _check_device_binding(token=access, user=user, device_identifier=device_identifier)
    device = get_user_device_by_id(user=user, device_id=access.get("device_id"))
    return user, device, access


def validate_refresh_token_device(
    *,
    refresh_token: str | bytes,
    device_identifier: str | None,
) -> None:
    if not device_identifier:
        raise AuthenticationError("Device information missing.")
    try:
        refresh = RefreshToken(refresh_token)
    except TokenError as exc:
        raise AuthenticationError(str(exc) or "Invalid or expired refresh token.") from exc

    if refresh.get("token_type") != "refresh":
        raise AuthenticationError("Invalid token type.")

    user = _get_active_user(refresh.get(api_settings.USER_ID_CLAIM))
    if user is None:
        raise AuthenticationError("User not found or inactive.")
    if is_user_blocked(str(user.id)):
        raise AccessDeniedError("Access denied.")

    _check_device_binding(token=refresh, user=user, device_identifier=device_identifier)
