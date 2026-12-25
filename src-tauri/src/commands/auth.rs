use serde::{Deserialize, Serialize};
use tauri::State;

use crate::api::{ApiClient, ApiError};
use crate::device::DeviceInfo;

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

#[derive(Debug, Deserialize)]
pub struct RefreshTokenInput {
    pub refresh: String,
    pub device_id: String,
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
struct LoginRequest {
    email: String,
    password: String,
    device_id: String,
    device_name: String,
    platform: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    device_ip: Option<String>,
    mac_address: String,
    os: String,
    os_version: String,
    app_version: String,
}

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

#[derive(Debug, Serialize, Deserialize)]
pub struct SessionResponse {
    pub otp_required: bool,
    pub access: String,
    pub refresh: String,
    pub device: DeviceDto,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct RefreshResponse {
    pub access: String,
    pub refresh: String,
}

#[derive(Debug, Serialize)]
struct RefreshBody<'a> {
    refresh: &'a str,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct PasswordResetRequestInput {
    pub email: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct PasswordResetRequestResponse {
    pub requested: bool,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct PasswordResetConfirmInput {
    pub email: String,
    pub code: String,
    pub new_password: String,
    pub confirm_password: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct PasswordResetConfirmResponse {
    pub reset: bool,
}

/// Public auth: password verification (may trigger an OTP challenge for a new device).
/// Enriches the payload with the device's IP, MAC, OS, OS version and app version.
#[tauri::command]
pub async fn auth_login(
    client: State<'_, ApiClient>,
    input: LoginInput,
) -> Result<LoginResponse, ApiError> {
    let device = DeviceInfo::collect();
    let platform = if input.platform.trim().is_empty() {
        device.os.clone()
    } else {
        input.platform.trim().to_lowercase()
    };
    let device_name = if input.device_name.trim().is_empty() {
        device.device_name.clone()
    } else {
        input.device_name.trim().to_string()
    };

    client.set_device_id(input.device_id.clone());

    let request = LoginRequest {
        email: input.email,
        password: input.password,
        device_id: input.device_id,
        device_name,
        platform,
        device_ip: device.api_ip(),
        mac_address: device.api_mac(),
        os: device.os.clone(),
        os_version: device.os_version.clone(),
        app_version: device.app_version.clone(),
    };

    client.post("/api/v1/auth/login/", &request).await
}

/// Public auth: verify the 6-digit OTP and receive device-bound JWTs.
#[tauri::command]
pub async fn auth_verify_otp(
    client: State<'_, ApiClient>,
    input: VerifyOtpInput,
) -> Result<SessionResponse, ApiError> {
    client.post("/api/v1/auth/otp/verify/", &input).await
}

/// Public auth: rotate a device-bound refresh token. Requires matching X-Device-Id.
#[tauri::command]
pub async fn auth_refresh_token(
    client: State<'_, ApiClient>,
    input: RefreshTokenInput,
) -> Result<RefreshResponse, ApiError> {
    client.set_device_id(input.device_id);
    let body = RefreshBody {
        refresh: &input.refresh,
    };
    client.post("/api/v1/auth/token/refresh/", &body).await
}

/// Public auth: request a password reset code (generic response).
#[tauri::command]
pub async fn auth_request_password_reset(
    client: State<'_, ApiClient>,
    input: PasswordResetRequestInput,
) -> Result<PasswordResetRequestResponse, ApiError> {
    client
        .post("/api/v1/auth/password-reset/request/", &input)
        .await
}

/// Public auth: confirm the reset code and set a new password.
#[tauri::command]
pub async fn auth_confirm_password_reset(
    client: State<'_, ApiClient>,
    input: PasswordResetConfirmInput,
) -> Result<PasswordResetConfirmResponse, ApiError> {
    client
        .post("/api/v1/auth/password-reset/confirm/", &input)
        .await
}
