from rest_framework import status, viewsets
from rest_framework.decorators import action

from apps.auth.selectors.device import get_user_device_by_id
from apps.permissions.permissions import HasDjangoPermission
from apps.security.selectors.blocklist import get_active_device_blocks
from apps.users.selectors.user import list_user_sessions, list_users
from apps.users.serializers import (
    UserCreateSerializer,
    UserPasswordChangeSerializer,
    UserSerializer,
    UserSessionSerializer,
    UserUpdateSerializer,
)
from apps.users.services import (
    block_user_session,
    change_user_password,
    create_user,
    delete_user,
    reset_user_password,
    unblock_user_session,
    update_user,
)
from common.exceptions import NotFoundError
from common.pagination import CustomPageNumberPagination, PaginatedListMixin
from common.responses import success_response


class UserViewSet(PaginatedListMixin, viewsets.ModelViewSet):
    """User CRUD. Permissions come from DRF default (IsAuthenticated)."""

    def get_queryset(self):
        params = self.request.query_params
        if self.action == "list":
            return list_users(
                search=params.get("search"),
                is_active=params.get("is_active"),
                is_staff=params.get("is_staff"),
            )
        return list_users()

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

    def get_permissions(self):
        if self.action == "change_password":
            return [HasDjangoPermission("users.change_user_password")]
        if self.action == "reset_password":
            return [HasDjangoPermission("users.reset_user_password")]
        if self.action == "sessions":
            return [
                HasDjangoPermission("users.view_user"),
                HasDjangoPermission("app_auth.view_device"),
            ]
        if self.action in {"block_session", "unblock_session"}:
            return [
                HasDjangoPermission("users.change_user"),
                HasDjangoPermission("security.block_device"),
            ]
        return super().get_permissions()

    @action(detail=True, methods=["post"], url_path="change-password")
    def change_password(self, request, pk=None, *args, **kwargs):
        serializer = UserPasswordChangeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = self.get_object()
        change_user_password(
            user=user,
            old_password=serializer.validated_data["old_password"],
            new_password=serializer.validated_data["new_password"],
            actor=request.user,
        )
        return success_response({"changed": True})

    @action(detail=True, methods=["post"], url_path="reset-password")
    def reset_password(self, request, pk=None, *args, **kwargs):
        user = self.get_object()
        _, channel = reset_user_password(user=user, actor=request.user)
        return success_response({"reset": True, "channel": channel})

    @action(detail=True, methods=["get"], url_path="sessions")
    def sessions(self, request, pk=None, *args, **kwargs):
        user = self.get_object()
        devices = list(list_user_sessions(user=user))
        active_blocks = get_active_device_blocks(
            device_ids=[device.device_id for device in devices]
        )
        current_device_id = (request.headers.get("X-Device-Id") or "").strip()
        status_filter = (request.query_params.get("status") or "").strip().lower()
        if status_filter == "current":
            devices = [
                device
                for device in devices
                if current_device_id and device.device_id == current_device_id
            ]
        elif status_filter == "active":
            devices = [
                device
                for device in devices
                if not device.is_deleted
                and device.device_id not in active_blocks
                and user.is_active
            ]
        elif status_filter == "inactive":
            devices = [
                device
                for device in devices
                if device.is_deleted or device.device_id in active_blocks or not user.is_active
            ]
        search = (request.query_params.get("search") or "").strip().lower()
        if search:
            devices = [
                device
                for device in devices
                if search
                in " ".join(
                    filter(
                        None,
                        [
                            device.device_name,
                            device.device_id,
                            device.platform,
                            device.os,
                            device.os_version,
                            device.app_version,
                            device.mac_address,
                            str(device.last_ip or ""),
                        ],
                    )
                ).lower()
            ]
        paginator = CustomPageNumberPagination()
        page = paginator.paginate_queryset(devices, request, view=self)
        serializer = UserSessionSerializer(
            page,
            many=True,
            context={
                **self.get_serializer_context(),
                "active_blocks": active_blocks,
                "current_device_id": current_device_id,
                "user_active": user.is_active,
            },
        )
        return paginator.get_paginated_response(serializer.data)

    @action(detail=True, methods=["post"], url_path=r"sessions/(?P<session_id>[^/.]+)/block")
    def block_session(self, request, pk=None, session_id=None, *args, **kwargs):
        user = self.get_object()
        device = get_user_device_by_id(user=user, device_id=session_id)
        if device is None:
            raise NotFoundError("Session not found.")
        block_user_session(user=user, device=device, actor=request.user)
        return success_response({"blocked": True})

    @action(detail=True, methods=["post"], url_path=r"sessions/(?P<session_id>[^/.]+)/unblock")
    def unblock_session(self, request, pk=None, session_id=None, *args, **kwargs):
        user = self.get_object()
        device = get_user_device_by_id(user=user, device_id=session_id)
        if device is None:
            raise NotFoundError("Session not found.")
        unblock_user_session(user=user, device=device, actor=request.user)
        return success_response({"unblocked": True})
