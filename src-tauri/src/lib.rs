pub mod api;
pub mod auth;
mod commands;
mod device;

use api::ApiClient;
use auth::AuthSession;
use tauri::{Manager, webview::PageLoadEvent};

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
            // Keep the splashscreen visible while the main window loads.
            // Once the main page has finished loading, reveal it and close the splash.
            if webview.label() == "main" && payload.event() == PageLoadEvent::Finished {
                let app = webview.app_handle();
                if let Some(splash) = app.get_webview_window("splashscreen") {
                    let _ = splash.close();
                }
                if let Some(main) = app.get_webview_window("main") {
                    let _ = main.show();
                    let _ = main.set_focus();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::system::device_info,
            commands::system::set_device_id,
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
