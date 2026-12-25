use std::net::IpAddr;

use serde::Serialize;

/// Stable, displayable device metadata used by the title bar and sent with auth requests.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceInfo {
    pub ip: String,
    pub mac: String,
    pub os: String,
    pub os_version: String,
    pub app_version: String,
    pub device_name: String,
}

impl DeviceInfo {
    pub fn collect() -> Self {
        let ip = local_ip_address::local_ip()
            .map(|address| address.to_string())
            .unwrap_or_else(|_| "Unavailable".to_string());
        let mac = mac_address::get_mac_address()
            .ok()
            .flatten()
            .map(|address| address.to_string().to_uppercase())
            .unwrap_or_else(|| "Unavailable".to_string());
        let os = std::env::consts::OS.to_string();
        let version = os_info::get().version().to_string();
        let os_version = if version.eq_ignore_ascii_case("unknown") {
            String::new()
        } else {
            version
        };

        Self {
            ip,
            mac,
            os,
            os_version,
            app_version: env!("CARGO_PKG_VERSION").to_string(),
            device_name: "Boilerplate Desktop".to_string(),
        }
    }

    /// Valid IP string only; `Unavailable` is omitted from backend payloads.
    pub fn api_ip(&self) -> Option<String> {
        self.ip
            .parse::<IpAddr>()
            .ok()
            .map(|address| address.to_string())
    }

    /// Normalized MAC string, or empty when the OS could not provide one.
    pub fn api_mac(&self) -> String {
        if self.mac.eq_ignore_ascii_case("Unavailable") {
            String::new()
        } else {
            self.mac.to_uppercase()
        }
    }
}
