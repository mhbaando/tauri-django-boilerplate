from django.conf import settings
from django.db import models
from django.utils import timezone

from common.models import BaseModel


class BlockEntry(BaseModel):
    """Blocklist entry for a user, device_id, or IP address."""

    class BlockType(models.TextChoices):
        USER = "user", "User"
        DEVICE = "device", "Device"
        IP = "ip", "IP"

    block_type = models.CharField(max_length=16, choices=BlockType.choices, db_index=True)
    value = models.CharField(max_length=255, db_index=True)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="block_entries",
    )
    reason = models.CharField(max_length=255, blank=True, default="")
    batch_id = models.UUIDField(null=True, blank=True, db_index=True)
    is_active = models.BooleanField(default=True, db_index=True)
    expires_at = models.DateTimeField(null=True, blank=True, db_index=True)
    metadata = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(
                fields=["block_type", "value", "is_active"],
                name="security_block_lookup_idx",
            ),
            models.Index(
                fields=["block_type", "is_active", "expires_at"],
                name="security_block_active_idx",
            ),
        ]
        base_manager_name = "all_objects"
        default_manager_name = "objects"
        permissions = [
            ("block_user", "Can block and unblock users"),
            ("block_device", "Can block and unblock devices"),
            ("block_ip", "Can block and unblock IP addresses"),
        ]

    @property
    def is_effective(self) -> bool:
        return self.is_active and (self.expires_at is None or self.expires_at > timezone.now())

    def __str__(self) -> str:
        return f"{self.block_type}:{self.value}"
