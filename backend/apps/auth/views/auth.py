from rest_framework.permissions import AllowAny
from rest_framework.views import APIView
from rest_framework_simplejwt.views import TokenRefreshView

from apps.auth.serializers.auth import (
    DeviceBoundRefreshSerializer,
    DeviceSerializer,
    LoginSerializer,
    PasswordResetConfirmSerializer,
    PasswordResetRequestSerializer,
    VerifyOTPSerializer,
)
from apps.auth.services.auth import login_with_password, verify_otp_and_issue_tokens
from apps.auth.services.password_reset import confirm_password_reset, request_password_reset
from common.responses import success_response


def _client_ip(request) -> str | None:
    return request.META.get("REMOTE_ADDR") or None


class EnvelopeTokenViewMixin:
    """Wrap SimpleJWT success payloads in the project response envelope."""

    def post(self, request, *args, **kwargs):
        response = super().post(request, *args, **kwargs)
        return success_response(response.data, status=response.status_code)


class LoginView(APIView):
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
    serializer_class = DeviceBoundRefreshSerializer


class PasswordResetRequestView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request, *args, **kwargs):
        serializer = PasswordResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        request_password_reset(
            email=serializer.validated_data["email"],
            ip_address=_client_ip(request),
        )
        return success_response({"requested": True})


class PasswordResetConfirmView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request, *args, **kwargs):
        serializer = PasswordResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        confirm_password_reset(
            email=serializer.validated_data["email"],
            code=serializer.validated_data["code"],
            new_password=serializer.validated_data["new_password"],
        )
        return success_response({"reset": True})
