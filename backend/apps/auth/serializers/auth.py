from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.serializers import TokenRefreshSerializer

from apps.auth.models import Device
from apps.auth.services.tokens import validate_refresh_token_device
from common.exceptions import AccessDeniedError, AuthenticationError


class DeviceSerializer(serializers.ModelSerializer):
    class Meta:
        model = Device
        fields = ["id", "device_id", "device_name", "platform", "last_used_at"]
        read_only_fields = fields


class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, trim_whitespace=False)
    device_id = serializers.CharField(max_length=128)
    device_name = serializers.CharField(
        max_length=150, required=False, allow_blank=True, default=""
    )
    platform = serializers.CharField(max_length=50, required=False, allow_blank=True, default="")

    def validate_email(self, value: str) -> str:
        return value.strip().lower()

    def validate_device_id(self, value: str) -> str:
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Device id cannot be blank.")
        return value


class VerifyOTPSerializer(serializers.Serializer):
    otp_id = serializers.UUIDField()
    code = serializers.CharField(max_length=6, min_length=6, trim_whitespace=True)

    def validate_code(self, value: str) -> str:
        value = value.strip()
        if not value.isdigit() or len(value) != 6:
            raise serializers.ValidationError("Enter the 6-digit code.")
        return value


class DeviceBoundRefreshSerializer(TokenRefreshSerializer):
    def validate(self, attrs):
        request = self.context.get("request")
        device_identifier = request.headers.get("X-Device-Id") if request is not None else None
        try:
            validate_refresh_token_device(
                refresh_token=attrs["refresh"],
                device_identifier=device_identifier,
            )
        except (AccessDeniedError, AuthenticationError) as exc:
            raise AuthenticationFailed(str(exc)) from exc
        return super().validate(attrs)
