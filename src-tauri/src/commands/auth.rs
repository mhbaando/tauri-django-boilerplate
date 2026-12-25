use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State};

use crate::api::ApiError;
use crate::auth::AuthSession;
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
struct BackendSessionResponse {
    otp_required: bool,
    access: String,
    refresh: String,
    device: DeviceDto,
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
struct PasswordResetRequestPayload {
    email: String,
    device_id: String,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct PasswordResetVerifyInput {
    pub email: String,
    pub code: String,
}

#[derive(Debug, Serialize)]
struct PasswordResetVerifyPayload {
    email: String,
    device_id: String,
    code: String,
}

#[derive(Debug, Deserialize)]
struct BackendPasswordResetVerifyResponse {
    reset_token: String,
    expires_in: i64,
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
struct PasswordResetConfirmPayload {
    reset_token: String,
    new_password: String,
    confirm_password: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct PasswordResetConfirmResponse {
    pub reset: bool,
}

/// Public auth: password verification (may trigger an OTP challenge for a new device).
/// Enriches the payload with the device's IP, MAC, OS, OS version and app version.
/// When tokens are issued they are stored in the OS credential store and stripped
/// from the response before it reaches the frontend.
#[tauri::command]
pub async fn auth_login(
    app: AppHandle,
    session: State<'_, AuthSession>,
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

    session.set_device_id(input.device_id.clone());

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

    let mut response: LoginResponse = session
        .client()
        .post("/api/v1/auth/login/", &request)
        .await?;

    if let (Some(access), Some(refresh)) = (response.access.take(), response.refresh.take()) {
        session.save_tokens(&access, &refresh).await?;
        crate::start_realtime(&app);
    }

    Ok(response)
}

/// Public auth: verify the 6-digit OTP, store device-bound JWTs securely,
/// and return only the trusted device metadata to the frontend.
#[tauri::command]
pub async fn auth_verify_otp(
    app: AppHandle,
    session: State<'_, AuthSession>,
    input: VerifyOtpInput,
) -> Result<PublicSessionResponse, ApiError> {
    let response: BackendSessionResponse = session
        .client()
        .post("/api/v1/auth/otp/verify/", &input)
        .await?;
    session
        .save_tokens(&response.access, &response.refresh)
        .await?;
    crate::start_realtime(&app);
    Ok(PublicSessionResponse {
        otp_required: response.otp_required,
        device: response.device,
    })
}

/// Rotate the stored refresh token now (usually automatic inside private requests).
#[tauri::command]
pub async fn auth_refresh_token(
    session: State<'_, AuthSession>,
) -> Result<RefreshResponse, ApiError> {
    session.refresh_now().await?;
    Ok(RefreshResponse { refreshed: true })
}

/// Local logout: delete stored tokens for this device without touching device info.
#[tauri::command]
pub async fn auth_logout(
    app: AppHandle,
    session: State<'_, AuthSession>,
) -> Result<LogoutResponse, ApiError> {
    session.logout().await?;
    crate::stop_realtime(&app);
    Ok(LogoutResponse { logged_out: true })
}

/// Check stored session, refreshing automatically when the access token is expired.
#[tauri::command]
pub async fn auth_session_status(
    session: State<'_, AuthSession>,
) -> Result<SessionStatusResponse, ApiError> {
    match session.ensure_tokens().await {
        Ok(Some(_)) => Ok(SessionStatusResponse {
            authenticated: true,
        }),
        Ok(None) => Ok(SessionStatusResponse {
            authenticated: false,
        }),
        Err(error) if matches!(error.status, Some(401 | 403)) => Ok(SessionStatusResponse {
            authenticated: false,
        }),
        Err(error) => Err(error),
    }
}

/// Public auth: request a device-bound password reset code (generic response).
#[tauri::command]
pub async fn auth_request_password_reset(
    session: State<'_, AuthSession>,
    input: PasswordResetRequestInput,
) -> Result<PasswordResetRequestResponse, ApiError> {
    let device_id = session.device_id();
    if device_id.is_empty() {
        return Err(ApiError::unauthorized("Device identity is not registered."));
    }
    session.clear_reset_token();
    let payload = PasswordResetRequestPayload {
        email: input.email,
        device_id,
    };
    session
        .client()
        .post("/api/v1/auth/password-reset/request/", &payload)
        .await
}

/// Public auth: verify the reset code; store the secret reset token in Rust memory only.
#[tauri::command]
pub async fn auth_verify_password_reset(
    session: State<'_, AuthSession>,
    input: PasswordResetVerifyInput,
) -> Result<PasswordResetVerifyResponse, ApiError> {
    let device_id = session.device_id();
    if device_id.is_empty() {
        return Err(ApiError::unauthorized("Device identity is not registered."));
    }
    let payload = PasswordResetVerifyPayload {
        email: input.email,
        device_id,
        code: input.code,
    };
    let response: BackendPasswordResetVerifyResponse = session
        .client()
        .post("/api/v1/auth/password-reset/verify/", &payload)
        .await?;
    session.save_reset_token(&response.reset_token)?;
    Ok(PasswordResetVerifyResponse {
        verified: true,
        expires_in: response.expires_in,
    })
}

/// Public auth: use the in-memory secret reset token to set a new password.
#[tauri::command]
pub async fn auth_confirm_password_reset(
    session: State<'_, AuthSession>,
    input: PasswordResetConfirmInput,
) -> Result<PasswordResetConfirmResponse, ApiError> {
    let reset_token = session.get_reset_token().ok_or_else(|| {
        ApiError::from_envelope(
            400,
            "Verify your reset code before setting a new password.",
            serde_json::json!([]),
        )
    })?;
    let payload = PasswordResetConfirmPayload {
        reset_token,
        new_password: input.new_password,
        confirm_password: input.confirm_password,
    };
    let response: PasswordResetConfirmResponse = session
        .client()
        .post("/api/v1/auth/password-reset/confirm/", &payload)
        .await?;
    session.clear_reset_token();
    Ok(response)
}
