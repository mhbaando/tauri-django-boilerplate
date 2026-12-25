use tauri::State;

use crate::api::ApiError;
use crate::auth::AuthSession;

use super::types::{
    BackendPasswordResetVerifyResponse, PasswordResetConfirmInput, PasswordResetConfirmPayload,
    PasswordResetConfirmResponse, PasswordResetRequestInput, PasswordResetRequestPayload,
    PasswordResetRequestResponse, PasswordResetVerifyInput, PasswordResetVerifyPayload,
    PasswordResetVerifyResponse,
};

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
