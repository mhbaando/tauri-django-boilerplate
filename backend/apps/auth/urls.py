from django.urls import path

from apps.auth.views import LoginView, RefreshTokenView, VerifyTokenView

urlpatterns = [
    path("token/", LoginView.as_view(), name="token_obtain_pair"),
    path("token/refresh/", RefreshTokenView.as_view(), name="token_refresh"),
    path("token/verify/", VerifyTokenView.as_view(), name="token_verify"),
]
