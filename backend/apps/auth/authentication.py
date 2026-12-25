from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.authentication import JWTAuthentication

from apps.audit.context import update_request_context
from apps.auth.services.tokens import authenticate_access_token
from common.exceptions import AccessDeniedError, AuthenticationError


class DeviceBoundJWTAuthentication(JWTAuthentication):
    """JWT auth: validates signature/expiry and device binding (token claim + X-Device-Id)."""

    def authenticate(self, request):
        header = self.get_header(request)
        if header is None:
            return None
        raw_token = self.get_raw_token(header)
        if raw_token is None:
            return None
        try:
            user, device, token = authenticate_access_token(
                token=raw_token,
                device_identifier=request.headers.get("X-Device-Id"),
            )
        except (AccessDeniedError, AuthenticationError) as exc:
            raise AuthenticationFailed(str(exc)) from exc
        request.device = device
        update_request_context(user=user, device_id=device.device_id)
        return user, token
