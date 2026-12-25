"""API v1 URL configuration (mounted at /api/v1/)."""

from django.urls import include, path

urlpatterns = [
    path("auth/", include("apps.auth.urls")),
    path("users/", include("apps.users.urls")),
    path("security/", include("apps.security.urls")),
    path("audit/", include("apps.audit.urls")),
    path("permissions/", include("apps.permissions.urls")),
    # Add future app routes under v1 here:
    # path("", include("apps.items.urls")),
]
