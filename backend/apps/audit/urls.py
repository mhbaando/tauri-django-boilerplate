from rest_framework.routers import DefaultRouter

from apps.audit.views import AuditLogViewSet, ErrorLogViewSet

router = DefaultRouter()
router.register("logs", AuditLogViewSet, basename="audit-log")
router.register("errors", ErrorLogViewSet, basename="error-log")

urlpatterns = router.urls
