use crate::device::DeviceInfo;

#[tauri::command]
pub fn device_info() -> DeviceInfo {
    DeviceInfo::collect()
}
