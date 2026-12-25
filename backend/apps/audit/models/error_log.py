from django.conf import settings
from django.db import models

from common.models import BaseModel


class ErrorLog(BaseModel):
    """Persisted API/server error with request context and traceback."""

    class Severity(models.TextChoices):
        WARNING = "warning", "Warning"
        ERROR = "error", "Error"
        CRITICAL = "critical", "Critical"

    class ErrorType(models.TextChoices):
        VALIDATION = "validation_error", "Validation error"
        AUTHENTICATION = "authentication_error", "Authentication error"
        PERMISSION = "permission_error", "Permission error"
        NOT_FOUND = "not_found", "Not found"
        RATE_LIMIT = "rate_limit", "Rate limit"
        DOMAIN_ERROR = "domain_error", "Domain error"
        CLIENT_ERROR = "client_error", "Client error"
        HTTP_ERROR = "http_error", "HTTP error"
        SERVER_ERROR = "server_error", "Server error"
        UNHANDLED = "unhandled_exception", "Unhandled exception"

    severity = models.CharField(
        max_length=16,
        choices=Severity.choices,
        default=Severity.ERROR,
        db_index=True,
    )
    error_type = models.CharField(max_length=32, choices=ErrorType.choices, db_index=True)
    exception_class = models.CharField(max_length=255, blank=True, default="")
    message = models.TextField()
    status_code = models.PositiveSmallIntegerField(null=True, blank=True, db_index=True)
    method = models.CharField(max_length=10, blank=True, default="")
    path = models.CharField(max_length=500, blank=True, default="", db_index=True)
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="error_logs",
    )
    actor_email = models.EmailField(blank=True, default="", db_index=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True, db_index=True)
    device_id = models.CharField(max_length=128, blank=True, default="", db_index=True)
    device_ip = models.GenericIPAddressField(null=True, blank=True, db_index=True)
    mac_address = models.CharField(max_length=64, blank=True, default="")
    os = models.CharField(max_length=50, blank=True, default="")
    os_version = models.CharField(max_length=64, blank=True, default="")
    app_version = models.CharField(max_length=32, blank=True, default="")
    request_id = models.UUIDField(null=True, blank=True, db_index=True)
    traceback = models.TextField(blank=True, default="")
    metadata = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["error_type", "created_at"], name="error_type_created_idx"),
            models.Index(fields=["status_code", "created_at"], name="error_status_created_idx"),
        ]
        base_manager_name = "all_objects"
        default_manager_name = "objects"

    def __str__(self) -> str:
        return f"{self.error_type}: {self.message[:80]}"
