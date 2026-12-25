from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView

from apps.permissions.permissions import HasDjangoPermission
from apps.permissions.selectors.groups import list_group_members, list_groups, list_permissions
from apps.permissions.serializers.groups import (
    GroupPermissionsUpdateSerializer,
    GroupSerializer,
    GroupUserSerializer,
    PermissionSerializer,
)
from apps.permissions.services.cache import (
    get_effective_permissions,
    get_permission_version,
)
from apps.permissions.services.groups import (
    add_user_to_group,
    create_group,
    delete_group,
    remove_user_from_group,
    set_group_permissions,
    update_group,
)
from apps.users.models import User
from apps.users.serializers import UserSerializer
from common.exceptions import ValidationError
from common.pagination import PaginatedListMixin
from common.responses import success_response


class MePermissionsView(APIView):
    """Current authenticated user's effective permissions snapshot."""

    permission_classes = [IsAuthenticated]

    def get(self, request, *args, **kwargs):
        return success_response(
            {
                "version": get_permission_version(),
                "permissions": get_effective_permissions(request.user),
                "groups": sorted(request.user.groups.values_list("name", flat=True)),
            }
        )


class PermissionViewSet(PaginatedListMixin, viewsets.ReadOnlyModelViewSet):
    serializer_class = PermissionSerializer
    http_method_names = ["get", "head", "options"]

    def get_queryset(self):
        params = self.request.query_params
        return list_permissions(
            app_label=params.get("app_label"),
            search=params.get("search"),
        )

    def list(self, request, *args, **kwargs):
        return self.paginated_list_response(request, self.get_queryset())

    def retrieve(self, request, *args, **kwargs):
        serializer = self.get_serializer(self.get_object())
        return success_response(serializer.data)


class GroupViewSet(PaginatedListMixin, viewsets.ModelViewSet):
    serializer_class = GroupSerializer

    def get_queryset(self):
        if self.action == "list":
            return list_groups(search=self.request.query_params.get("search"))
        return list_groups()

    def get_permissions(self):
        if self.action == "add_user":
            return [
                HasDjangoPermission("auth.change_group"),
                HasDjangoPermission("users.view_user"),
            ]
        if self.action in {"set_permissions", "remove_user"}:
            return [HasDjangoPermission("auth.change_group")]
        return super().get_permissions()

    def list(self, request, *args, **kwargs):
        return self.paginated_list_response(request, self.get_queryset())

    def retrieve(self, request, *args, **kwargs):
        serializer = self.get_serializer(self.get_object())
        return success_response(serializer.data)

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        group = create_group(
            name=serializer.validated_data["name"],
            actor=request.user,
        )
        return success_response(
            GroupSerializer(group).data,
            status=status.HTTP_201_CREATED,
        )

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop("partial", False)
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        group = update_group(
            group=instance,
            name=serializer.validated_data.get("name", instance.name),
            actor=request.user,
        )
        return success_response(GroupSerializer(group).data)

    def destroy(self, request, *args, **kwargs):
        group = self.get_object()
        delete_group(group=group, actor=request.user)
        return success_response([], status=status.HTTP_200_OK)

    @action(detail=True, methods=["get"], url_path="members")
    def members(self, request, pk=None, *args, **kwargs):
        group = self.get_object()
        queryset = list_group_members(
            group=group,
            search=request.query_params.get("search"),
        )
        paginator = self.pagination_class()
        page = paginator.paginate_queryset(queryset, request, view=self)
        serializer = UserSerializer(page, many=True, context=self.get_serializer_context())
        return paginator.get_paginated_response(serializer.data)

    @action(detail=True, methods=["put"], url_path="permissions")
    def set_permissions(self, request, pk=None, *args, **kwargs):
        group = self.get_object()
        serializer = GroupPermissionsUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        group = set_group_permissions(
            group=group,
            permission_names=serializer.validated_data["permissions"],
            actor=request.user,
        )
        return success_response(GroupSerializer(group).data)

    @action(detail=True, methods=["post"], url_path="users")
    def add_user(self, request, pk=None, *args, **kwargs):
        group = self.get_object()
        serializer = GroupUserSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = User.objects.filter(
            pk=serializer.validated_data["user_id"],
            is_active=True,
        ).first()
        if user is None:
            raise ValidationError("User not found.")
        add_user_to_group(group=group, user=user, actor=request.user)
        return success_response(GroupSerializer(self.get_object()).data)

    @action(detail=True, methods=["delete"], url_path=r"users/(?P<user_id>[^/.]+)")
    def remove_user(self, request, pk=None, user_id=None, *args, **kwargs):
        group = self.get_object()
        try:
            user = User.objects.filter(pk=user_id).first()
        except ValueError, DjangoValidationError:
            user = None
        if user is None:
            raise ValidationError("User not found.")
        remove_user_from_group(group=group, user=user, actor=request.user)
        return success_response(GroupSerializer(self.get_object()).data)
