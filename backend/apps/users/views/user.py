from rest_framework import status, viewsets
from rest_framework.response import Response

from apps.users.selectors.user import list_users
from apps.users.serializers import (
    UserCreateSerializer,
    UserSerializer,
    UserUpdateSerializer,
)
from apps.users.services import create_user, delete_user, update_user


class UserViewSet(viewsets.ModelViewSet):
    """User CRUD. Permissions come from DRF default (IsAuthenticated)."""

    def get_queryset(self):
        return list_users()

    def get_serializer_class(self):
        if self.action == "create":
            return UserCreateSerializer
        if self.action in {"update", "partial_update"}:
            return UserUpdateSerializer
        return UserSerializer

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = create_user(actor=request.user, **serializer.validated_data)
        output = UserSerializer(user, context={"request": request})
        headers = self.get_success_headers(output.data)
        return Response(output.data, status=status.HTTP_201_CREATED, headers=headers)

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
        return Response(UserSerializer(user, context={"request": request}).data)

    def perform_destroy(self, instance):
        delete_user(user=instance, actor=self.request.user)
