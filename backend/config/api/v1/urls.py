"""API v1 URL configuration (mounted at /api/v1/)."""

from django.urls import include, path

urlpatterns = [
    path("auth/", include("apps.auth.urls")),
    path("users/", include("apps.users.urls")),
    # Add future app routes under v1 here:
    # path("", include("apps.items.urls")),
]
