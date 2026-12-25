from rest_framework_simplejwt.views import TokenObtainPairView

from apps.auth.serializers.auth import EmailTokenObtainPairSerializer


class LoginView(TokenObtainPairView):
    serializer_class = EmailTokenObtainPairSerializer
