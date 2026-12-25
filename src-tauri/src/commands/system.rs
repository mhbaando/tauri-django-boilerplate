use serde::Serialize;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkInfo {
    pub ip: String,
    pub mac: String,
}

#[tauri::command]
pub fn network_info() -> NetworkInfo {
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
