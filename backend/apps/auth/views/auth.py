from rest_framework_simplejwt.views import (
    TokenObtainPairView,
    TokenRefreshView,
    TokenVerifyView,
)

from apps.auth.serializers.auth import EmailTokenObtainPairSerializer
from common.responses import success_response


class EnvelopeTokenViewMixin:
    """Wrap SimpleJWT success payloads in the project response envelope."""

    def post(self, request, *args, **kwargs):
        response = super().post(request, *args, **kwargs)
        return success_response(response.data, status=response.status_code)


class LoginView(EnvelopeTokenViewMixin, TokenObtainPairView):
    serializer_class = EmailTokenObtainPairSerializer


class RefreshTokenView(EnvelopeTokenViewMixin, TokenRefreshView):
    pass


class VerifyTokenView(EnvelopeTokenViewMixin, TokenVerifyView):
    pass
