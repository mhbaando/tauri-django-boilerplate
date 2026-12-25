from django.conf import settings
from django.db import models

from common.models import BaseModel


class Device(BaseModel):
    """A device trusted for a user after OTP verification."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="devices",
    )
    device_id = models.CharField(max_length=128)
    device_name = models.CharField(max_length=150, blank=True, default="")
    platform = models.CharField(max_length=50, blank=True, default="")
    mac_address = models.CharField(max_length=64, blank=True, default="")
    os = models.CharField(max_length=50, blank=True, default="")
    os_version = models.CharField(max_length=64, blank=True, default="")
    app_version = models.CharField(max_length=32, blank=True, default="")
    last_used_at = models.DateTimeField(null=True, blank=True)
    last_ip = models.GenericIPAddressField(null=True, blank=True)

    class Meta:
        verbose_name = "device"
        verbose_name_plural = "devices"
        ordering = ["-last_used_at", "-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "device_id"],
                name="unique_user_device",
            ),
        ]
        base_manager_name = "all_objects"
        default_manager_name = "objects"

    def __str__(self) -> str:
        return f"{self.user.email} - {self.device_name or self.device_id}"
