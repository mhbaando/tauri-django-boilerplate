from django.db.models import QuerySet

from apps.audit.models import AuditLog, ErrorLog


def limit_value(raw, default: int = 200, maximum: int = 500) -> int:
    try:
        value = int(raw) if raw is not None and raw != "" else default
    except TypeError, ValueError:
        value = default
    return max(1, min(value, maximum))


def _int_or_none(raw):
    try:
        return int(raw)
    except TypeError, ValueError:
        return None


def list_audit_logs(*, filters: dict | None = None) -> QuerySet[AuditLog]:
    filters = filters or {}
    queryset = AuditLog.objects.all()
    if filters.get("action"):
        queryset = queryset.filter(action=filters["action"])
    if filters.get("outcome"):
        queryset = queryset.filter(outcome=filters["outcome"])
    if filters.get("actor_email"):
        queryset = queryset.filter(actor_email__icontains=filters["actor_email"])
    if filters.get("path"):
        queryset = queryset.filter(path__icontains=filters["path"])
    if filters.get("method"):
        queryset = queryset.filter(method=filters["method"].upper())
    if status_code := _int_or_none(filters.get("status_code")):
        queryset = queryset.filter(status_code=status_code)
    if filters.get("request_id"):
        queryset = queryset.filter(request_id=filters["request_id"])
    if filters.get("target_type"):
        queryset = queryset.filter(target_type=filters["target_type"])
    if filters.get("target_id"):
        queryset = queryset.filter(target_id=filters["target_id"])
    return queryset.order_by("-created_at")


def list_error_logs(*, filters: dict | None = None) -> QuerySet[ErrorLog]:
    filters = filters or {}
    queryset = ErrorLog.objects.all()
    if filters.get("error_type"):
        queryset = queryset.filter(error_type=filters["error_type"])
    if filters.get("severity"):
        queryset = queryset.filter(severity=filters["severity"])
    if filters.get("actor_email"):
        queryset = queryset.filter(actor_email__icontains=filters["actor_email"])
    if filters.get("path"):
        queryset = queryset.filter(path__icontains=filters["path"])
    if filters.get("method"):
        queryset = queryset.filter(method=filters["method"].upper())
    if status_code := _int_or_none(filters.get("status_code")):
        queryset = queryset.filter(status_code=status_code)
    if filters.get("request_id"):
        queryset = queryset.filter(request_id=filters["request_id"])
    return queryset.order_by("-created_at")
