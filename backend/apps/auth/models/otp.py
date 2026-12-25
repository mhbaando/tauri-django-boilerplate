from django.conf import settings
from django.db import models
from django.utils import timezone

from common.models import BaseModel


class OTPChallenge(BaseModel):
    """One-time password challenge bound to a user + device login attempt."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="otp_challenges",
    )
    device_id = models.CharField(max_length=128)
    device_name = models.CharField(max_length=150, blank=True, default="")
    platform = models.CharField(max_length=50, blank=True, default="")
    mac_address = models.CharField(max_length=64, blank=True, default="")
    os = models.CharField(max_length=50, blank=True, default="")
    os_version = models.CharField(max_length=64, blank=True, default="")
    app_version = models.CharField(max_length=32, blank=True, default="")
    code_hash = models.CharField(max_length=255)
    expires_at = models.DateTimeField()
    attempts = models.PositiveSmallIntegerField(default=0)
    max_attempts = models.PositiveSmallIntegerField(default=2)
    consumed_at = models.DateTimeField(null=True, blank=True)
    verified_at = models.DateTimeField(null=True, blank=True)
    cooldown_level = models.PositiveSmallIntegerField(default=1)
    cooldown_until = models.DateTimeField(null=True, blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["user", "device_id", "consumed_at"]),
        ]
        base_manager_name = "all_objects"
        default_manager_name = "objects"

    @property
    def is_expired(self) -> bool:
        return self.expires_at <= timezone.now()

    @property
    def is_consumed(self) -> bool:
        return self.consumed_at is not None

    def __str__(self) -> str:
        return f"OTPChallenge({self.user_id}, {self.device_id}, {self.pk})"
