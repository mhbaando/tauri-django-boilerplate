from rest_framework import status, viewsets

from apps.users.selectors.user import list_users
from apps.users.serializers import (
    UserCreateSerializer,
    UserSerializer,
    UserUpdateSerializer,
)
from apps.users.services import create_user, delete_user, update_user
from common.pagination import PaginatedListMixin
from common.responses import success_response


class UserViewSet(PaginatedListMixin, viewsets.ModelViewSet):
    """User CRUD. Permissions come from DRF default (IsAuthenticated)."""

    def get_queryset(self):
        params = self.request.query_params
        return list_users(
            search=params.get("search"),
            is_active=params.get("is_active"),
            is_staff=params.get("is_staff"),
        )

    def get_serializer_class(self):
        if self.action == "create":
            return UserCreateSerializer
        if self.action in {"update", "partial_update"}:
            return UserUpdateSerializer
        return UserSerializer

    def list(self, request, *args, **kwargs):
        queryset = self.filter_queryset(self.get_queryset())
        return self.paginated_list_response(request, queryset)

    def retrieve(self, request, *args, **kwargs):
        serializer = self.get_serializer(self.get_object())
        return success_response(serializer.data)

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = create_user(actor=request.user, **serializer.validated_data)
        output = UserSerializer(user, context=self.get_serializer_context())
        return success_response(output.data, status=status.HTTP_201_CREATED)

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop("partial", False)
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        user = update_user(
            user=instance,
            actor=request.user,
            **serializer.validated_data,
        )
        output = UserSerializer(user, context=self.get_serializer_context())
        return success_response(output.data)

    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        delete_user(user=instance, actor=request.user)
        return success_response([], status=status.HTTP_200_OK)
