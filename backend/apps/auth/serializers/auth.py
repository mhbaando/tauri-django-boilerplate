import ipaddress

from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.serializers import TokenRefreshSerializer

from apps.auth.models import Device
from apps.auth.services.tokens import validate_refresh_token_device
from apps.users.validators.user import validate_password_strength
from common.exceptions import AccessDeniedError, AuthenticationError
from common.exceptions import ValidationError as DomainValidationError


class DeviceSerializer(serializers.ModelSerializer):
    class Meta:
        model = Device
        fields = [
            "id",
            "device_id",
            "device_name",
            "platform",
            "os",
            "os_version",
            "app_version",
            "mac_address",
            "last_ip",
            "last_used_at",
        ]
        read_only_fields = fields


class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, trim_whitespace=False)
    device_id = serializers.CharField(max_length=128)
    device_name = serializers.CharField(
        max_length=150, required=False, allow_blank=True, default=""
    )
    platform = serializers.CharField(max_length=50, required=False, allow_blank=True, default="")
    device_ip = serializers.CharField(
        max_length=45, required=False, allow_blank=True, allow_null=True, default=None
    )
    mac_address = serializers.CharField(max_length=64, required=False, allow_blank=True, default="")
    os = serializers.CharField(max_length=50, required=False, allow_blank=True, default="")
    os_version = serializers.CharField(max_length=64, required=False, allow_blank=True, default="")
    app_version = serializers.CharField(max_length=32, required=False, allow_blank=True, default="")

    def validate_email(self, value: str) -> str:
        return value.strip().lower()

    def validate_device_id(self, value: str) -> str:
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Device id cannot be blank.")
        return value

    def validate_device_ip(self, value):
        if value is None:
            return None
        value = value.strip()
        if not value:
            return None
        try:
            return str(ipaddress.ip_address(value))
        except ValueError as exc:
            raise serializers.ValidationError("Enter a valid device IP address.") from exc

    def validate_mac_address(self, value: str) -> str:
        value = value.strip()
        if value.lower() in {"", "unavailable", "unknown", "n/a"}:
            return ""
        return value.upper()

    def validate_platform(self, value: str) -> str:
        return value.strip().lower()

    def validate_os(self, value: str) -> str:
        return value.strip().lower()

    def validate_os_version(self, value: str) -> str:
        return value.strip()

    def validate_app_version(self, value: str) -> str:
        return value.strip()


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


class PasswordResetRequestSerializer(serializers.Serializer):
    email = serializers.EmailField()
    device_id = serializers.CharField(max_length=128)

    def validate_email(self, value: str) -> str:
        return value.strip().lower()

    def validate_device_id(self, value: str) -> str:
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Device id cannot be blank.")
        return value


class PasswordResetVerifySerializer(serializers.Serializer):
    email = serializers.EmailField()
    device_id = serializers.CharField(max_length=128)
    code = serializers.CharField(max_length=6, min_length=6, trim_whitespace=True)

    def validate_email(self, value: str) -> str:
        return value.strip().lower()

    def validate_device_id(self, value: str) -> str:
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Device id cannot be blank.")
        return value

    def validate_code(self, value: str) -> str:
        value = value.strip()
        if not value.isdigit() or len(value) != 6:
            raise serializers.ValidationError("Enter the 6-digit code.")
        return value


class PasswordResetConfirmSerializer(serializers.Serializer):
    reset_token = serializers.CharField(write_only=True, trim_whitespace=False)
    new_password = serializers.CharField(write_only=True, trim_whitespace=False)
    confirm_password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate(self, attrs):
        if attrs["new_password"] != attrs["confirm_password"]:
            raise serializers.ValidationError({"confirm_password": "Passwords do not match."})
        try:
            validate_password_strength(attrs["new_password"])
        except DomainValidationError as exc:
            raise serializers.ValidationError({"new_password": str(exc)}) from exc
        return attrs
