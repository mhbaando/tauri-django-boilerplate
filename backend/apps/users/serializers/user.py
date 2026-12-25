from rest_framework import serializers

from apps.users.models import User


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


class UserUpdateSerializer(serializers.ModelSerializer):
    # Declared explicitly to drop ModelSerializer's auto UniqueValidator;
    # uniqueness is a business rule handled by the service (409 ConflictError).
    email = serializers.EmailField(required=False)
    phone = serializers.CharField(required=False, allow_blank=True, max_length=32)
    photo = serializers.ImageField(required=False, allow_null=True)

    class Meta:
        model = User
        fields = ["email", "first_name", "last_name", "phone", "photo"]

    def validate_email(self, value: str) -> str:
        value = value.strip().lower()
        if not value:
            raise serializers.ValidationError("Email cannot be blank.")
        return value
