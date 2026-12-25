from rest_framework import serializers

from apps.audit.models import AuditLog, ErrorLog


class AuditLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = AuditLog
        fields = [
            "id",
            "action",
            "outcome",
            "actor",
            "actor_email",
            "target_type",
            "target_id",
            "method",
            "path",
            "status_code",
            "duration_ms",
            "ip_address",
            "device_id",
            "device_ip",
            "mac_address",
            "os",
            "os_version",
            "app_version",
            "request_id",
            "message",
            "changes",
            "metadata",
            "created_at",
        ]
        read_only_fields = fields


class ErrorLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = ErrorLog
        fields = [
            "id",
            "severity",
            "error_type",
            "exception_class",
            "message",
            "status_code",
            "method",
            "path",
            "actor",
            "actor_email",
            "ip_address",
            "device_id",
            "device_ip",
            "mac_address",
            "os",
            "os_version",
            "app_version",
            "request_id",
            "traceback",
            "metadata",
            "created_at",
        ]
        read_only_fields = fields
