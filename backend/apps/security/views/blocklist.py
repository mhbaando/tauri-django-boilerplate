from collections import defaultdict

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import Count, Max, Q
from django.utils import timezone
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action

from apps.auth.models import Device
from apps.permissions.permissions import HasDjangoPermission
from apps.security.models import BlockEntry
from apps.security.selectors.blocklist import list_block_entries
from apps.security.serializers.blocklist import (
    BlockEntryCreateSerializer,
    BlockEntrySerializer,
)
from apps.security.services.blocklist import block_entity, delete_entry, unblock_entry
from common.pagination import PaginatedListMixin
from common.responses import success_response


class BlocklistViewSet(
    PaginatedListMixin,
    mixins.ListModelMixin,
    mixins.CreateModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    """Staff-only blocklist management: list, block entity, unblock entry."""

    def get_queryset(self):
        return list_block_entries(
            block_type=self.request.query_params.get("block_type"),
            value=self.request.query_params.get("value"),
            search=self.request.query_params.get("search"),
            status=self.request.query_params.get("status"),
        )

    def get_permissions(self):
        if self.action == "create":
            block_type = str(self.request.data.get("block_type", "")).strip().lower()
            if block_type in {"user", "device", "ip"}:
                return [HasDjangoPermission(f"security.block_{block_type}")]
            return [HasDjangoPermission("security.add_blockentry")]
        if self.action == "unblock":
            entry_id = self.kwargs.get(self.lookup_url_kwarg or self.lookup_field)
            try:
                entry = BlockEntry.objects.filter(pk=entry_id).first()
            except ValueError, DjangoValidationError:
                entry = None
            if entry is not None and entry.block_type in {"user", "device", "ip"}:
                return [HasDjangoPermission(f"security.block_{entry.block_type}")]
            return [HasDjangoPermission("security.add_blockentry")]
        if self.action == "destroy":
            return [HasDjangoPermission("security.delete_blockentry")]
        return super().get_permissions()

    def get_serializer_class(self):
        if self.action == "create":
            return BlockEntryCreateSerializer
        return BlockEntrySerializer

    def list(self, request, *args, **kwargs):
        base = BlockEntry.objects.all()
        block_type = request.query_params.get("block_type")
        value = request.query_params.get("value")
        search = (request.query_params.get("search") or "").strip()
        status_filter = request.query_params.get("status")

        if block_type:
            base = base.filter(block_type=block_type)
        if value:
            base = base.filter(value=value)
        if search:
            matched_device_ids = Device.objects.filter(
                Q(device_id__icontains=search)
                | Q(device_name__icontains=search)
                | Q(os__icontains=search)
                | Q(os_version__icontains=search)
                | Q(app_version__icontains=search)
                | Q(mac_address__icontains=search)
            ).values_list("device_id", flat=True)
            base = base.filter(
                Q(value__icontains=search)
                | Q(reason__icontains=search)
                | Q(block_type__icontains=search)
                | Q(value__in=matched_device_ids)
            )

        now = timezone.now()
        effective_active = Q(is_active=True) & (Q(expires_at__isnull=True) | Q(expires_at__gt=now))
        groups = base.values("block_type", "value").annotate(
            block_count=Count("id"),
            active_count=Count("id", filter=effective_active),
            latest_created=Max("created_at"),
        )
        if status_filter == "active":
            groups = groups.filter(active_count__gt=0)
        elif status_filter == "inactive":
            groups = groups.filter(active_count=0)
        groups = groups.order_by("-latest_created")

        paginator = self.pagination_class()
        page_groups = paginator.paginate_queryset(groups, request, view=self)

        group_query = Q()
        for group in page_groups:
            group_query |= Q(block_type=group["block_type"], value=group["value"])

        entries_by_group = defaultdict(list)
        if page_groups:
            for entry in base.filter(group_query).order_by("-created_at"):
                entries_by_group[(entry.block_type, entry.value)].append(entry)

        page_entries = []
        block_counts = {}
        for group in page_groups:
            key = (group["block_type"], group["value"])
            group_entries = entries_by_group.get(key, [])
            if not group_entries:
                continue
            active_entries = [
                entry
                for entry in group_entries
                if entry.is_active and (entry.expires_at is None or entry.expires_at > now)
            ]
            page_entries.append(active_entries[0] if active_entries else group_entries[0])
            block_counts[key] = group["block_count"]

        device_ids = [
            row.value for row in page_entries if row.block_type == BlockEntry.BlockType.DEVICE
        ]
        devices = {}
        if device_ids:
            for device in (
                Device.objects.select_related("user")
                .filter(device_id__in=device_ids)
                .order_by("-last_used_at", "-created_at")
            ):
                devices.setdefault(device.device_id, device)

        serializer = self.get_serializer(
            page_entries,
            many=True,
            context={
                **self.get_serializer_context(),
                "devices": devices,
                "block_counts": block_counts,
            },
        )
        return paginator.get_paginated_response(serializer.data)

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        entry = block_entity(actor=request.user, **serializer.validated_data)
        return success_response(
            BlockEntrySerializer(entry).data,
            status=status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=["post"], url_path="unblock")
    def unblock(self, request, pk=None, *args, **kwargs):
        entry = self.get_object()
        entry = unblock_entry(entry=entry, actor=request.user)
        return success_response(
            BlockEntrySerializer(entry).data,
            status=status.HTTP_200_OK,
        )

    def destroy(self, request, *args, **kwargs):
        entry = self.get_object()
        delete_entry(entry=entry, actor=request.user)
        return success_response([], status=status.HTTP_200_OK)
