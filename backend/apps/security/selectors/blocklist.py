from django.db.models import Q, QuerySet
from django.utils import timezone

from apps.security.models import BlockEntry


def active_blocks_qs() -> QuerySet[BlockEntry]:
    now = timezone.now()
    return BlockEntry.objects.filter(is_active=True).filter(
        Q(expires_at__isnull=True) | Q(expires_at__gt=now)
    )


def list_active_blocks(
    *,
    block_type: str | None = None,
    value: str | None = None,
    search: str | None = None,
) -> QuerySet[BlockEntry]:
    queryset = active_blocks_qs()
    if block_type:
        queryset = queryset.filter(block_type=block_type)
    if value:
        queryset = queryset.filter(value=value)
    if search:
        query = search.strip()
        if query:
            queryset = queryset.filter(
                Q(value__icontains=query)
                | Q(reason__icontains=query)
                | Q(block_type__icontains=query)
            )
    return queryset


def list_block_entries(
    *,
    block_type: str | None = None,
    value: str | None = None,
    search: str | None = None,
    status: str | None = None,
) -> QuerySet[BlockEntry]:
    """Block records for management UI, including inactive/unblocked history."""
    queryset = BlockEntry.objects.all()
    now = timezone.now()
    effective_active = Q(is_active=True) & (Q(expires_at__isnull=True) | Q(expires_at__gt=now))
    if block_type:
        queryset = queryset.filter(block_type=block_type)
    if value:
        queryset = queryset.filter(value=value)
    if search:
        query = search.strip()
        if query:
            from apps.auth.models import Device

            matched_device_ids = Device.objects.filter(
                Q(device_id__icontains=query)
                | Q(device_name__icontains=query)
                | Q(os__icontains=query)
                | Q(os_version__icontains=query)
                | Q(app_version__icontains=query)
                | Q(mac_address__icontains=query)
            ).values_list("device_id", flat=True)
            queryset = queryset.filter(
                Q(value__icontains=query)
                | Q(reason__icontains=query)
                | Q(block_type__icontains=query)
                | Q(value__in=matched_device_ids)
            )
    if status == "active":
        queryset = queryset.filter(effective_active)
    elif status == "inactive":
        queryset = queryset.exclude(effective_active)
    return queryset.order_by("-created_at")


def get_active_block(*, block_type: str, value: str) -> BlockEntry | None:
    now = timezone.now()
    return (
        BlockEntry.objects.filter(block_type=block_type, value=value, is_active=True)
        .filter(Q(expires_at__isnull=True) | Q(expires_at__gt=now))
        .order_by("-created_at")
        .first()
    )


def list_active_blocks_for_batch(batch_id) -> QuerySet[BlockEntry]:
    return active_blocks_qs().filter(batch_id=batch_id)


def get_active_device_blocks(*, device_ids) -> dict[str, BlockEntry]:
    """Latest effective active block per device_id (for session status decoration)."""
    values = [value for value in set(device_ids or []) if value]
    if not values:
        return {}
    entries = (
        active_blocks_qs()
        .filter(block_type=BlockEntry.BlockType.DEVICE, value__in=values)
        .order_by("-created_at")
    )
    result: dict[str, BlockEntry] = {}
    for entry in entries:
        result.setdefault(entry.value, entry)
    return result
