use serde::{Deserialize, Serialize};

#[derive(Debug, Deserialize, Serialize)]
pub struct LoginInput {
    pub email: String,
    pub password: String,
    pub device_id: String,
    #[serde(default)]
    pub device_name: String,
    #[serde(default)]
    pub platform: String,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct VerifyOtpInput {
    pub otp_id: String,
    pub code: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeviceDto {
    pub id: String,
    pub device_id: String,
    pub device_name: String,
    pub platform: String,
    #[serde(default)]
    pub os: String,
    #[serde(default)]
    pub os_version: String,
    #[serde(default)]
    pub app_version: String,
    #[serde(default)]
    pub mac_address: String,
    #[serde(default)]
    pub last_ip: Option<String>,
    pub last_used_at: Option<String>,
}

/// Request body sent to Django `/api/v1/auth/login/`.
#[derive(Debug, Serialize)]
pub struct LoginRequest {
    pub email: String,
    pub password: String,
    pub device_id: String,
    pub device_name: String,
    pub platform: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub device_ip: Option<String>,
    pub mac_address: String,
    pub os: String,
    pub os_version: String,
    pub app_version: String,
}

/// Backend login payload; tokens are consumed by the Rust session and stripped
/// before the response reaches the webview.
#[derive(Debug, Serialize, Deserialize)]
pub struct LoginResponse {
    pub otp_required: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub otp_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub expires_in: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub resend_after: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub access: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub refresh: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub device: Option<DeviceDto>,
}

#[derive(Debug, Deserialize)]
pub struct BackendSessionResponse {
    pub otp_required: bool,
    pub access: String,
    pub refresh: String,
    pub device: DeviceDto,
}

/// Sanitized session response returned to the frontend (no tokens).
#[derive(Debug, Serialize)]
pub struct PublicSessionResponse {
    pub otp_required: bool,
    pub device: DeviceDto,
}

#[derive(Debug, Serialize)]
pub struct RefreshResponse {
    pub refreshed: bool,
}

#[derive(Debug, Serialize)]
pub struct LogoutResponse {
    pub logged_out: bool,
}

#[derive(Debug, Serialize)]
pub struct SessionStatusResponse {
    pub authenticated: bool,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct PasswordResetRequestInput {
    pub email: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct PasswordResetRequestResponse {
    pub requested: bool,
}

#[derive(Debug, Serialize)]
pub struct PasswordResetRequestPayload {
    pub email: String,
    pub device_id: String,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct PasswordResetVerifyInput {
    pub email: String,
    pub code: String,
}

#[derive(Debug, Serialize)]
pub struct PasswordResetVerifyPayload {
    pub email: String,
    pub device_id: String,
    pub code: String,
}

#[derive(Debug, Deserialize)]
pub struct BackendPasswordResetVerifyResponse {
    pub reset_token: String,
    pub expires_in: i64,
}

/// Sanitized response: the secret reset token stays in Rust memory only.
#[derive(Debug, Serialize)]
pub struct PasswordResetVerifyResponse {
    pub verified: bool,
    pub expires_in: i64,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct PasswordResetConfirmInput {
    pub new_password: String,
    pub confirm_password: String,
}

#[derive(Debug, Serialize)]
pub struct PasswordResetConfirmPayload {
    pub reset_token: String,
    pub new_password: String,
    pub confirm_password: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct PasswordResetConfirmResponse {
    pub reset: bool,
}
