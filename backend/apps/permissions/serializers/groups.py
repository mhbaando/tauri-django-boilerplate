from django.contrib.auth.models import Group, Permission
from rest_framework import serializers


class GroupSerializer(serializers.ModelSerializer):
    name = serializers.CharField(max_length=150)
    permissions = serializers.SerializerMethodField()
    user_count = serializers.SerializerMethodField()

    class Meta:
        model = Group
        fields = ["id", "name", "permissions", "user_count"]

    def get_permissions(self, obj) -> list[str]:
        return sorted(
            f"{permission.content_type.app_label}.{permission.codename}"
            for permission in obj.permissions.all()
        )

    def get_user_count(self, obj) -> int:
        annotated = getattr(obj, "user_count", None)
        return annotated if annotated is not None else obj.user_set.count()


class PermissionSerializer(serializers.ModelSerializer):
    app_label = serializers.CharField(source="content_type.app_label", read_only=True)
    model = serializers.CharField(source="content_type.model", read_only=True)

    class Meta:
        model = Permission
        fields = ["id", "name", "codename", "app_label", "model"]
        read_only_fields = fields


class GroupPermissionsUpdateSerializer(serializers.Serializer):
    permissions = serializers.ListField(
        child=serializers.CharField(max_length=255),
        allow_empty=True,
    )


class GroupUserSerializer(serializers.Serializer):
    user_id = serializers.UUIDField()
