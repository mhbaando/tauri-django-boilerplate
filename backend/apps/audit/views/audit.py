from rest_framework import viewsets
from rest_framework.permissions import IsAdminUser

from apps.audit.selectors.audit import limit_value, list_audit_logs, list_error_logs
from apps.audit.serializers.audit import AuditLogSerializer, ErrorLogSerializer
from common.responses import success_response

AUDIT_FILTER_KEYS = (
    "action",
    "outcome",
    "actor_email",
    "path",
    "method",
    "status_code",
    "request_id",
    "target_type",
    "target_id",
)
ERROR_FILTER_KEYS = (
    "error_type",
    "severity",
    "actor_email",
    "path",
    "method",
    "status_code",
    "request_id",
)


class AuditLogViewSet(viewsets.ReadOnlyModelViewSet):
    """Staff-only read-only access to audit logs."""

    permission_classes = [IsAdminUser]
    http_method_names = ["get", "head", "options"]
    serializer_class = AuditLogSerializer

    def get_queryset(self):
        params = self.request.query_params
        filters = {key: params.get(key) for key in AUDIT_FILTER_KEYS if params.get(key)}
        return list_audit_logs(filters=filters)

    def list(self, request, *args, **kwargs):
        queryset = self.filter_queryset(self.get_queryset())
        limit = limit_value(request.query_params.get("limit"))
        serializer = self.get_serializer(queryset[:limit], many=True)
        return success_response(serializer.data)

    def retrieve(self, request, *args, **kwargs):
        serializer = self.get_serializer(self.get_object())
        return success_response(serializer.data)


class ErrorLogViewSet(viewsets.ReadOnlyModelViewSet):
    """Staff-only read-only access to error logs."""

    permission_classes = [IsAdminUser]
    http_method_names = ["get", "head", "options"]
    serializer_class = ErrorLogSerializer

    def get_queryset(self):
        params = self.request.query_params
        filters = {key: params.get(key) for key in ERROR_FILTER_KEYS if params.get(key)}
        return list_error_logs(filters=filters)

    def list(self, request, *args, **kwargs):
        queryset = self.filter_queryset(self.get_queryset())
        limit = limit_value(request.query_params.get("limit"))
        serializer = self.get_serializer(queryset[:limit], many=True)
        return success_response(serializer.data)

    def retrieve(self, request, *args, **kwargs):
        serializer = self.get_serializer(self.get_object())
        return success_response(serializer.data)
