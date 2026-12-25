use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State};

use crate::api::ApiError;
use crate::auth::AuthSession;

#[derive(Debug, Serialize, Deserialize)]
pub struct PermissionsSnapshot {
    pub version: u64,
    #[serde(default)]
    pub permissions: Vec<String>,
    #[serde(default)]
    pub groups: Vec<String>,
}

/// Fetch the current effective permissions snapshot for the signed-in user.
#[tauri::command]
pub async fn permissions_me(
    session: State<'_, AuthSession>,
) -> Result<PermissionsSnapshot, ApiError> {
    session.get("/api/v1/permissions/me/").await
}

/// Ensure the background Rust WebSocket client is connected to the security channel.
#[tauri::command]
pub fn realtime_connect(app: AppHandle) {
    crate::start_realtime(&app);
}

/// Stop the background WebSocket client (used on logout).
#[tauri::command]
pub fn realtime_disconnect(app: AppHandle) {
    crate::stop_realtime(&app);
}
