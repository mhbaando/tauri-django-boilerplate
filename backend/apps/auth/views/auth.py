from rest_framework.permissions import AllowAny
from rest_framework.views import APIView
from rest_framework_simplejwt.views import TokenRefreshView

from apps.auth.serializers.auth import (
    DeviceBoundRefreshSerializer,
    DeviceSerializer,
    LoginSerializer,
    PasswordResetConfirmSerializer,
    PasswordResetRequestSerializer,
    PasswordResetVerifySerializer,
    VerifyOTPSerializer,
)
from apps.auth.services.auth import login_with_password, verify_otp_and_issue_tokens
from apps.auth.services.password_reset import (
    confirm_password_reset,
    request_password_reset,
    verify_password_reset,
)
from apps.auth.services.tokens import authenticate_access_token
from common.exceptions import AccessDeniedError, AuthenticationError, ValidationError
from common.responses import success_response


def _client_ip(request) -> str | None:
    return request.META.get("REMOTE_ADDR") or None


class EnvelopeTokenViewMixin:
    """Wrap SimpleJWT success payloads in the project response envelope."""

    def post(self, request, *args, **kwargs):
        response = super().post(request, *args, **kwargs)
        return success_response(response.data, status=response.status_code)


class LoginView(APIView):
    rate_limit_scope = "auth_login"
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request, *args, **kwargs):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        result = login_with_password(
            **serializer.validated_data,
            ip_address=_client_ip(request),
        )
        if result.otp_required:
            return success_response(
                {
                    "otp_required": True,
                    "otp_id": result.otp_id,
                    "expires_in": result.expires_in,
                    "resend_after": result.resend_after,
                }
            )
        return success_response(
            {
                "otp_required": False,
                **result.tokens,
                "device": DeviceSerializer(result.device).data,
            }
        )


class VerifyOTPView(APIView):
    rate_limit_scope = "auth_otp_verify"
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request, *args, **kwargs):
        serializer = VerifyOTPSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        tokens, device = verify_otp_and_issue_tokens(
            otp_id=serializer.validated_data["otp_id"],
            code=serializer.validated_data["code"],
            ip_address=_client_ip(request),
        )
        return success_response(
            {
                "otp_required": False,
                **tokens,
                "device": DeviceSerializer(device).data,
            }
        )


class RefreshTokenView(EnvelopeTokenViewMixin, TokenRefreshView):
    rate_limit_scope = "auth_refresh"
    serializer_class = DeviceBoundRefreshSerializer


def _require_device_match(request, device_id: str) -> str:
    device_id = (device_id or "").strip()
    header_device_id = (request.headers.get("X-Device-Id") or "").strip()
    if not device_id or not header_device_id or device_id != header_device_id:
        raise ValidationError("Device verification failed.")
    return device_id


class PasswordResetRequestView(APIView):
    rate_limit_scope = "auth_password_reset_request"
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request, *args, **kwargs):
        serializer = PasswordResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        device_id = _require_device_match(request, serializer.validated_data["device_id"])
        request_password_reset(
            email=serializer.validated_data["email"],
            device_id=device_id,
            ip_address=_client_ip(request),
        )
        return success_response({"requested": True})


class PasswordResetVerifyView(APIView):
    rate_limit_scope = "auth_password_reset_verify"
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request, *args, **kwargs):
        serializer = PasswordResetVerifySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        device_id = _require_device_match(request, serializer.validated_data["device_id"])
        reset_token, expires_in = verify_password_reset(
            email=serializer.validated_data["email"],
            device_id=device_id,
            code=serializer.validated_data["code"],
        )
        return success_response(
            {
                "reset_token": reset_token,
                "expires_in": expires_in,
            }
        )


class PasswordResetConfirmView(APIView):
    rate_limit_scope = "auth_password_reset_confirm"
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request, *args, **kwargs):
        serializer = PasswordResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        header_device_id = (request.headers.get("X-Device-Id") or "").strip()
        if not header_device_id:
            raise ValidationError("Device verification failed.")
        confirm_password_reset(
            reset_token=serializer.validated_data["reset_token"],
            device_id=header_device_id,
            new_password=serializer.validated_data["new_password"],
        )
        return success_response({"reset": True})


class SessionStatusView(APIView):
    """Public device/session probe used during splash bootstrap.

    Blocked devices/IPs are rejected with 403 ``Access denied.`` by BlocklistMiddleware
    before this view runs. Invalid/expired tokens return 200 with authenticated=false;
    blocked users raise AccessDeniedError so the client can show the blocked screen.
    """

    rate_limit_scope = "auth_session_status"
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request, *args, **kwargs):
        header = request.headers.get("Authorization", "")
        if not header.startswith("Bearer "):
            return success_response({"authenticated": False})

        token = header.split(" ", 1)[1].strip()
        try:
            _, device, _ = authenticate_access_token(
                token=token,
                device_identifier=request.headers.get("X-Device-Id"),
            )
        except AuthenticationError:
            return success_response({"authenticated": False})
        except AccessDeniedError:
            raise

        return success_response(
            {
                "authenticated": True,
                "device_id": device.device_id if device is not None else "",
            }
        )
