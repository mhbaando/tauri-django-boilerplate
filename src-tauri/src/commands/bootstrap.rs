use serde::Serialize;
use tauri::{AppHandle, State};

use crate::api::ApiError;
use crate::auth::{AuthSession, BootStatus};

#[derive(Debug, Serialize)]
pub struct BootResponse {
    pub status: BootStatus,
}

/// Splash bootstrap: resolves blocked / unauthenticated / authenticated state.
#[tauri::command]
pub async fn app_bootstrap(
    app: AppHandle,
    session: State<'_, AuthSession>,
) -> Result<BootResponse, ApiError> {
    let status = session.bootstrap().await;
    if matches!(status, BootStatus::Authenticated) {
        crate::start_realtime(&app);
    } else {
        crate::stop_realtime(&app);
    }
    Ok(BootResponse { status })
}

/// Frontend calls this after rendering the resolved screen; reveals main + closes splash.
#[tauri::command]
pub fn app_ready(app: AppHandle) {
    crate::reveal_main_window(&app);
}
