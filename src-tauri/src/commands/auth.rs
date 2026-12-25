use serde::{Deserialize, Serialize};
use tauri::State;

use crate::api::{ApiClient, ApiError};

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
    pub last_used_at: Option<String>,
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

/// Public auth: password verification (may trigger an OTP challenge for a new device).
#[tauri::command]
pub async fn auth_login(
    client: State<'_, ApiClient>,
    input: LoginInput,
) -> Result<LoginResponse, ApiError> {
    client.post("/api/v1/auth/login/", &input).await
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
    let body = RefreshBody {
        refresh: &input.refresh,
    };
    client
        .post_with_headers(
            "/api/v1/auth/token/refresh/",
            &body,
            &[("X-Device-Id", input.device_id.as_str())],
        )
        .await
}
