from django.urls import path

from apps.auth.views import (
    LoginView,
    PasswordResetConfirmView,
    PasswordResetRequestView,
    RefreshTokenView,
    VerifyOTPView,
)

urlpatterns = [
    path("login/", LoginView.as_view(), name="auth_login"),
    path("otp/verify/", VerifyOTPView.as_view(), name="auth_otp_verify"),
    path("token/refresh/", RefreshTokenView.as_view(), name="token_refresh"),
    path(
        "password-reset/request/",
        PasswordResetRequestView.as_view(),
        name="auth_password_reset_request",
    ),
    path(
        "password-reset/confirm/",
        PasswordResetConfirmView.as_view(),
        name="auth_password_reset_confirm",
    ),
]
