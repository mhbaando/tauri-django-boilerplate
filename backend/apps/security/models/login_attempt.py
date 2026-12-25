from django.conf import settings
from django.db import models

from common.models import BaseModel


class LoginAttempt(BaseModel):
    """Track failed login attempts for automatic blocklist decisions."""

    class AttemptType(models.TextChoices):
        UNKNOWN_USER = "unknown_user", "Unknown user"
        WRONG_PASSWORD = "wrong_password", "Wrong password"

    attempt_type = models.CharField(max_length=32, choices=AttemptType.choices, db_index=True)
    email = models.EmailField(blank=True, default="")
    ip_address = models.GenericIPAddressField(null=True, blank=True, db_index=True)
    device_id = models.CharField(max_length=128, blank=True, default="", db_index=True)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="login_attempts",
    )
    metadata = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(
                fields=["attempt_type", "ip_address", "device_id", "created_at"],
                name="security_attempt_machine_idx",
            ),
            models.Index(
                fields=["attempt_type", "user", "created_at"],
                name="security_attempt_user_idx",
            ),
        ]
        base_manager_name = "all_objects"
        default_manager_name = "objects"

    def __str__(self) -> str:
        return f"{self.attempt_type}:{self.email or self.user_id or self.ip_address}"
