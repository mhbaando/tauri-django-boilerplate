use tauri::{AppHandle, State};

use crate::api::ApiError;
use crate::auth::AuthSession;
use crate::device::DeviceInfo;

use super::types::{
    BackendSessionResponse, LoginInput, LoginRequest, LoginResponse, PublicSessionResponse,
    VerifyOtpInput,
};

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
