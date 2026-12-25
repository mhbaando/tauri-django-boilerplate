from django.urls import include, path
from rest_framework.routers import DefaultRouter

from apps.permissions.views import GroupViewSet, MePermissionsView, PermissionViewSet

router = DefaultRouter()
router.register("groups", GroupViewSet, basename="permission-group")
router.register("catalog", PermissionViewSet, basename="permission-catalog")

urlpatterns = [
    path("me/", MePermissionsView.as_view(), name="my-permissions"),
    path("", include(router.urls)),
]
