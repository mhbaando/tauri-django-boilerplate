use serde::Deserialize;
use tauri::State;

use crate::auth::AuthSession;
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
pub fn set_device_id(session: State<'_, AuthSession>, input: SetDeviceIdInput) {
    session.set_device_id(input.device_id);
}
