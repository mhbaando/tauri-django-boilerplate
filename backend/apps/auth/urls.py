from django.urls import path

from apps.auth.views import LoginView, RefreshTokenView, VerifyOTPView

urlpatterns = [
    path("login/", LoginView.as_view(), name="auth_login"),
    path("otp/verify/", VerifyOTPView.as_view(), name="auth_otp_verify"),
    path("token/refresh/", RefreshTokenView.as_view(), name="token_refresh"),
]
