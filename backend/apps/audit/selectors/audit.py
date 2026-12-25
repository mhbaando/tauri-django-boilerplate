import uuid

from django.db.models import Q, QuerySet

from apps.audit.models import AuditLog, ErrorLog


def _uuid_or_none(raw):
    try:
        return uuid.UUID(str(raw))
    except TypeError, ValueError, AttributeError:
        return None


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
    if raw_user_id := filters.get("user_id"):
        user_uuid = _uuid_or_none(raw_user_id)
        if user_uuid is None:
            return queryset.none()
        from apps.auth.models import Device

        device_ids = list(
            Device.all_objects.filter(user_id=user_uuid).values_list("device_id", flat=True)
        )
        queryset = queryset.filter(
            Q(actor_id=user_uuid)
            | Q(target_type="user", target_id=str(user_uuid))
            | Q(target_type="device", target_id__in=device_ids)
        )
    if search := (filters.get("search") or "").strip():
        queryset = queryset.filter(
            Q(action__icontains=search)
            | Q(outcome__icontains=search)
            | Q(actor_email__icontains=search)
            | Q(path__icontains=search)
            | Q(method__icontains=search)
            | Q(message__icontains=search)
            | Q(device_id__icontains=search)
            | Q(target_type__icontains=search)
            | Q(target_id__icontains=search)
            | Q(request_id__icontains=search)
        )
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
    if raw_user_id := filters.get("user_id"):
        user_uuid = _uuid_or_none(raw_user_id)
        if user_uuid is None:
            return queryset.none()
        from apps.auth.models import Device

        device_ids = list(
            Device.all_objects.filter(user_id=user_uuid).values_list("device_id", flat=True)
        )
        queryset = queryset.filter(Q(actor_id=user_uuid) | Q(device_id__in=device_ids))
    if search := (filters.get("search") or "").strip():
        queryset = queryset.filter(
            Q(error_type__icontains=search)
            | Q(severity__icontains=search)
            | Q(exception_class__icontains=search)
            | Q(message__icontains=search)
            | Q(actor_email__icontains=search)
            | Q(path__icontains=search)
            | Q(method__icontains=search)
            | Q(device_id__icontains=search)
            | Q(request_id__icontains=search)
        )
    return queryset.order_by("-created_at")
