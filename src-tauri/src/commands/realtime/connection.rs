use tauri::AppHandle;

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
