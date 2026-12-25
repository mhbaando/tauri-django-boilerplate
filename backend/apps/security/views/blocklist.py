from rest_framework import mixins, status, viewsets
from rest_framework.permissions import IsAdminUser

from apps.security.selectors.blocklist import list_active_blocks
from apps.security.serializers.blocklist import (
    BlockEntryCreateSerializer,
    BlockEntrySerializer,
)
from apps.security.services.blocklist import block_entity, unblock_entry
from common.responses import success_response


class BlocklistViewSet(
    mixins.ListModelMixin,
    mixins.CreateModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    """Staff-only blocklist management: list, block entity, unblock entry."""

    permission_classes = [IsAdminUser]

    def get_queryset(self):
        return list_active_blocks(
            block_type=self.request.query_params.get("block_type"),
            value=self.request.query_params.get("value"),
        )

    def get_serializer_class(self):
        if self.action == "create":
            return BlockEntryCreateSerializer
        return BlockEntrySerializer

    def list(self, request, *args, **kwargs):
        serializer = BlockEntrySerializer(
            self.filter_queryset(self.get_queryset()),
            many=True,
        )
        return success_response(serializer.data)

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        entry = block_entity(actor=request.user, **serializer.validated_data)
        return success_response(
            BlockEntrySerializer(entry).data,
            status=status.HTTP_201_CREATED,
        )

    def destroy(self, request, *args, **kwargs):
        entry = self.get_object()
        unblock_entry(entry=entry, actor=request.user)
        return success_response([], status=status.HTTP_200_OK)
