use tauri::{AppHandle, State};

use crate::api::ApiError;
use crate::auth::AuthSession;

use super::types::{LogoutResponse, RefreshResponse, SessionStatusResponse};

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
