from django.urls import path

from apps.auth.views import (
    LoginView,
    PasswordResetConfirmView,
    PasswordResetRequestView,
    PasswordResetVerifyView,
    RefreshTokenView,
    SessionStatusView,
    VerifyOTPView,
)

urlpatterns = [
    path("login/", LoginView.as_view(), name="auth_login"),
    path("otp/verify/", VerifyOTPView.as_view(), name="auth_otp_verify"),
    path("token/refresh/", RefreshTokenView.as_view(), name="token_refresh"),
    path("session/status/", SessionStatusView.as_view(), name="auth_session_status"),
    path(
        "password-reset/request/",
        PasswordResetRequestView.as_view(),
        name="auth_password_reset_request",
    ),
    path(
        "password-reset/verify/",
        PasswordResetVerifyView.as_view(),
        name="auth_password_reset_verify",
    ),
    path(
        "password-reset/confirm/",
        PasswordResetConfirmView.as_view(),
        name="auth_password_reset_confirm",
    ),
]
