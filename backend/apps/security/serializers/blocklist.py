from rest_framework import serializers

from apps.security.models import BlockEntry


class BlockEntrySerializer(serializers.ModelSerializer):
    class Meta:
        model = BlockEntry
        fields = [
            "id",
            "block_type",
            "value",
            "user",
            "reason",
            "batch_id",
            "is_active",
            "expires_at",
            "metadata",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields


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
