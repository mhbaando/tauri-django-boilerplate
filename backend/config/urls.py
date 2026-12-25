"""
Root URL configuration.

All API routes are versioned under /api/v1/, /api/v2/, etc.
The only unversioned operational endpoints are /admin/ and future /api/health/.
"""

from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path, re_path

urlpatterns = [
    path("admin/", admin.site.urls),
    re_path(r"^api/(?P<version>v1)/", include("config.api.v1.urls")),
]

# Static files are served by WhiteNoise (dev + production).
# Media files (user uploads) are served by Django only in development.
if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
