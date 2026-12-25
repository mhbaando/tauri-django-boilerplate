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
pub async fn app_bootstrap(session: State<'_, AuthSession>) -> Result<BootResponse, ApiError> {
    Ok(BootResponse {
        status: session.bootstrap().await,
    })
}

/// Frontend calls this after rendering the resolved screen; reveals main + closes splash.
#[tauri::command]
pub fn app_ready(app: AppHandle) {
    crate::reveal_main_window(&app);
}
