from rest_framework import serializers

from apps.auth.models import Device
from apps.users.models import User
from apps.users.validators.user import validate_password_strength
from common.exceptions import ValidationError as DomainValidationError


class UserSerializer(serializers.ModelSerializer):
    full_name = serializers.CharField(read_only=True)

    class Meta:
        model = User
        fields = [
            "id",
            "email",
            "first_name",
            "last_name",
            "full_name",
            "phone",
            "photo",
            "is_active",
            "is_staff",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields


class UserCreateSerializer(serializers.ModelSerializer):
    # Explicit fields drop ModelSerializer's auto UniqueValidator; uniqueness is
    # a business rule handled by the service (409 ConflictError).
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, trim_whitespace=False)
    phone = serializers.CharField(required=False, allow_blank=True, max_length=32)

    class Meta:
        model = User
        fields = ["email", "password", "first_name", "last_name", "phone"]

    def validate_email(self, value: str) -> str:
        return value.strip().lower()

    def validate_password(self, value: str) -> str:
        try:
            validate_password_strength(value)
        except DomainValidationError as exc:
            raise serializers.ValidationError(str(exc)) from exc
        return value


class UserUpdateSerializer(serializers.ModelSerializer):
    email = serializers.EmailField(required=False)
    phone = serializers.CharField(required=False, allow_blank=True, max_length=32)
    photo = serializers.ImageField(required=False, allow_null=True)

    class Meta:
        model = User
        fields = ["email", "first_name", "last_name", "phone", "photo"]


class UserPasswordChangeSerializer(serializers.Serializer):
    old_password = serializers.CharField(write_only=True, trim_whitespace=False)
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


class UserSessionSerializer(serializers.ModelSerializer):
    is_current = serializers.SerializerMethodField()
    is_blocked = serializers.SerializerMethodField()
    is_active = serializers.SerializerMethodField()
    is_deleted = serializers.BooleanField(read_only=True)
    status = serializers.SerializerMethodField()
    block_id = serializers.SerializerMethodField()
    block_reason = serializers.SerializerMethodField()
    block_expires_at = serializers.SerializerMethodField()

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
            "created_at",
            "updated_at",
            "is_current",
            "is_blocked",
            "is_active",
            "is_deleted",
            "status",
            "block_id",
            "block_reason",
            "block_expires_at",
        ]
        read_only_fields = fields

    def _block(self, obj):
        blocks = self.context.get("active_blocks") or {}
        return blocks.get(obj.device_id)

    def get_is_current(self, obj) -> bool:
        current = (self.context.get("current_device_id") or "").strip()
        return bool(current) and obj.device_id == current

    def get_is_blocked(self, obj) -> bool:
        return self._block(obj) is not None

    def get_is_active(self, obj) -> bool:
        return (
            not obj.is_deleted
            and not self.get_is_blocked(obj)
            and bool(self.context.get("user_active", True))
        )

    def get_status(self, obj) -> str:
        if obj.is_deleted:
            return "inactive"
        if self.get_is_blocked(obj):
            return "blocked"
        if not self.context.get("user_active", True):
            return "inactive"
        return "active"

    def get_block_id(self, obj):
        block = self._block(obj)
        return str(block.id) if block is not None else None

    def get_block_reason(self, obj) -> str:
        block = self._block(obj)
        return block.reason if block is not None else ""

    def get_block_expires_at(self, obj):
        block = self._block(obj)
        if block is None or block.expires_at is None:
            return None
        return block.expires_at.isoformat()
