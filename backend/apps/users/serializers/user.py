from rest_framework import serializers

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
