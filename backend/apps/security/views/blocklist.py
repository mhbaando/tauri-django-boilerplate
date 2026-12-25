from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action

from apps.auth.models import Device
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

    def get_serializer_class(self):
        if self.action == "create":
            return BlockEntryCreateSerializer
        return BlockEntrySerializer

    def list(self, request, *args, **kwargs):
        queryset = self.filter_queryset(self.get_queryset())
        paginator = self.pagination_class()
        page = paginator.paginate_queryset(queryset, request, view=self)
        device_ids = [row.value for row in page if row.block_type == BlockEntry.BlockType.DEVICE]
        devices = {}
        if device_ids:
            for device in (
                Device.objects.select_related("user")
                .filter(device_id__in=device_ids)
                .order_by("-last_used_at", "-created_at")
            ):
                devices.setdefault(device.device_id, device)
        serializer = self.get_serializer(
            page,
            many=True,
            context={**self.get_serializer_context(), "devices": devices},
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
