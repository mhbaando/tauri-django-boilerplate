use serde::Deserialize;
use tauri::State;

use crate::api::ApiClient;
use crate::device::DeviceInfo;

#[derive(Debug, Deserialize)]
pub struct SetDeviceIdInput {
    pub device_id: String,
}

#[tauri::command]
pub fn device_info() -> DeviceInfo {
    DeviceInfo::collect()
}

#[tauri::command]
pub fn set_device_id(client: State<'_, ApiClient>, input: SetDeviceIdInput) {
    client.set_device_id(input.device_id);
}
