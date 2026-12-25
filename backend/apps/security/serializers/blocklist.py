from rest_framework import serializers

from apps.auth.models import Device
from apps.security.models import BlockEntry


class BlockEntryDeviceSerializer(serializers.ModelSerializer):
    user_email = serializers.EmailField(source="user.email", read_only=True)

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
            "user_email",
        ]
        read_only_fields = fields


class BlockEntrySerializer(serializers.ModelSerializer):
    device = serializers.SerializerMethodField()
    block_count = serializers.SerializerMethodField()

    class Meta:
        model = BlockEntry
        fields = [
            "id",
            "block_type",
            "value",
            "user",
            "device",
            "block_count",
            "reason",
            "batch_id",
            "is_active",
            "expires_at",
            "metadata",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields

    def get_device(self, obj):
        if obj.block_type != BlockEntry.BlockType.DEVICE:
            return None
        devices = self.context.get("devices")
        if devices is not None:
            device = devices.get(obj.value)
        else:
            device = (
                Device.objects.select_related("user")
                .filter(device_id=obj.value)
                .order_by("-last_used_at", "-created_at")
                .first()
            )
        return BlockEntryDeviceSerializer(device).data if device is not None else None

    def get_block_count(self, obj):
        counts = self.context.get("block_counts")
        if counts is not None:
            return counts.get((obj.block_type, obj.value), 1)
        return BlockEntry.objects.filter(
            block_type=obj.block_type,
            value=obj.value,
        ).count()


class BlockEntryCreateSerializer(serializers.Serializer):
    block_type = serializers.ChoiceField(choices=BlockEntry.BlockType.choices)
    value = serializers.CharField(max_length=255)
    reason = serializers.CharField(
        max_length=255, required=False, allow_blank=True, default="manual"
    )
    expires_at = serializers.DateTimeField(required=False, allow_null=True, default=None)

    def validate_value(self, value: str) -> str:
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Value cannot be blank.")
        return value
