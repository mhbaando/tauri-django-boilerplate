"""
Root URL configuration.

All API routes are versioned under /api/v1/, /api/v2/, etc.
The only unversioned operational endpoints are /admin/ and future /api/health/.
"""

from django.contrib import admin
from django.urls import include, path, re_path

urlpatterns = [
    path("admin/", admin.site.urls),
    re_path(r"^api/(?P<version>v1)/", include("config.api.v1.urls")),
]
