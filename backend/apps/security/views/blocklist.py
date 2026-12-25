from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action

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
        return self.paginated_list_response(request, queryset)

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
