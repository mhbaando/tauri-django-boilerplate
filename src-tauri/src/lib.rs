use serde::Serialize;
use tauri::{Manager, webview::PageLoadEvent};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct NetworkInfo {
    ip: String,
    mac: String,
}

#[tauri::command]
fn network_info() -> NetworkInfo {
    let ip = local_ip_address::local_ip()
        .map(|address| address.to_string())
        .unwrap_or_else(|_| "Unavailable".to_string());
    let mac = mac_address::get_mac_address()
        .ok()
        .flatten()
        .map(|address| address.to_string().to_uppercase())
        .unwrap_or_else(|| "Unavailable".to_string());

    NetworkInfo { ip, mac }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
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
        .invoke_handler(tauri::generate_handler![network_info])
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}
