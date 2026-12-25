from django.conf import settings
from django.db import models
from django.utils import timezone

from common.models import BaseModel


class PasswordResetChallenge(BaseModel):
    """One-time code challenge for resetting an account password."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="password_reset_challenges",
    )
    device_id = models.CharField(max_length=128, blank=True, default="")
    code_hash = models.CharField(max_length=255)
    reset_token_hash = models.CharField(max_length=255, blank=True, default="")
    token_expires_at = models.DateTimeField(null=True, blank=True)
    expires_at = models.DateTimeField()
    attempts = models.PositiveSmallIntegerField(default=0)
    max_attempts = models.PositiveSmallIntegerField(default=2)
    consumed_at = models.DateTimeField(null=True, blank=True)
    verified_at = models.DateTimeField(null=True, blank=True)
    cooldown_until = models.DateTimeField(null=True, blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["user", "consumed_at"]),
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
        return f"PasswordResetChallenge({self.user_id}, {self.pk})"
