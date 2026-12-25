pub mod api;
pub mod auth;
mod commands;
mod device;

use std::time::Duration;

use api::ApiClient;
use auth::AuthSession;
use tauri::{Manager, webview::PageLoadEvent};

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
            commands::system::device_info,
            commands::system::set_device_id,
            commands::bootstrap::app_bootstrap,
            commands::bootstrap::app_ready,
            commands::auth::auth_login,
            commands::auth::auth_verify_otp,
            commands::auth::auth_refresh_token,
            commands::auth::auth_logout,
            commands::auth::auth_session_status,
            commands::auth::auth_request_password_reset,
            commands::auth::auth_confirm_password_reset,
        ])
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}
