pub mod api;
pub mod auth;
mod commands;
mod device;
pub mod realtime;

use std::time::Duration;

use api::ApiClient;
use auth::AuthSession;
use realtime::RealtimeManager;
use tauri::{AppHandle, Manager, webview::PageLoadEvent};

/// Start the authenticated background WebSocket client using the shared session.
pub fn start_realtime(app: &AppHandle) {
    let session = app.state::<AuthSession>().inner().clone();
    app.state::<RealtimeManager>().start(app.clone(), session);
}

/// Stop the background WebSocket client and notify listeners.
pub fn stop_realtime(app: &AppHandle) {
    app.state::<RealtimeManager>().stop(app);
}

/// Idempotently reveal the main window and dismiss the splashscreen.
pub(crate) fn reveal_main_window(app: &tauri::AppHandle) {
    if let Some(splash) = app.get_webview_window("splashscreen") {
        let _ = splash.close();
    }
    if let Some(main) = app.get_webview_window("main")
        && !main.is_visible().unwrap_or(false)
    {
        let _ = main.show();
        let _ = main.set_focus();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            app.manage(AuthSession::new(ApiClient::public()?));
            app.manage(RealtimeManager::new());

            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            Ok(())
        })
        .on_page_load(|webview, payload| {
            // Keep the splashscreen visible while the webview boots and checks
            // device access + session. The frontend calls `app_ready` after rendering
            // the resolved screen; a safety timeout prevents a permanently stuck splash.
            if webview.label() == "main" && payload.event() == PageLoadEvent::Finished {
                let app = webview.app_handle().clone();
                tauri::async_runtime::spawn(async move {
                    tokio::time::sleep(Duration::from_secs(20)).await;
                    reveal_main_window(&app);
                });
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::system::device::device_info,
            commands::system::device::set_device_id,
            commands::bootstrap::lifecycle::app_bootstrap,
            commands::bootstrap::lifecycle::app_ready,
            commands::realtime::permissions::permissions_me,
            commands::realtime::connection::realtime_connect,
            commands::realtime::connection::realtime_disconnect,
            commands::blocklist::list::blocklist_list,
            commands::blocklist::create::blocklist_block,
            commands::blocklist::unblock::blocklist_unblock,
            commands::blocklist::delete::blocklist_delete,
            commands::audit::audit_logs::audit_logs_list,
            commands::audit::error_logs::error_logs_list,
            commands::users::read::users_list,
            commands::users::read::user_get,
            commands::users::write::user_create,
            commands::users::write::user_update,
            commands::users::block::user_block,
            commands::users::block::user_unblock,
            commands::users::write::user_delete,
            commands::users::password::user_change_password,
            commands::users::password::user_reset_password,
            commands::users::sessions::user_sessions_list,
            commands::users::sessions::user_session_block,
            commands::users::sessions::user_session_unblock,
            commands::permissions::groups::permission_groups_list,
            commands::permissions::groups::permission_group_create,
            commands::permissions::groups::permission_group_update,
            commands::permissions::groups::permission_group_delete,
            commands::permissions::group_permissions::permission_group_set_permissions,
            commands::permissions::members::permission_group_members,
            commands::permissions::members::permission_group_add_user,
            commands::permissions::members::permission_group_remove_user,
            commands::permissions::catalog::permission_catalog_list,
            commands::auth::login::auth_login,
            commands::auth::login::auth_verify_otp,
            commands::auth::session::auth_refresh_token,
            commands::auth::session::auth_logout,
            commands::auth::session::auth_session_status,
            commands::auth::password_reset::auth_request_password_reset,
            commands::auth::password_reset::auth_verify_password_reset,
            commands::auth::password_reset::auth_confirm_password_reset,
        ])
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}
