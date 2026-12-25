from rest_framework.routers import DefaultRouter

from apps.security.views import BlocklistViewSet

router = DefaultRouter()
router.register("blocklist", BlocklistViewSet, basename="block-entry")

urlpatterns = router.urls
