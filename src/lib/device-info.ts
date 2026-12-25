import { invoke, isTauri } from "@tauri-apps/api/core";

export type DeviceInfo = {
  ip: string;
  mac: string;
  os: string;
  osVersion: string;
  appVersion: string;
  deviceName: string;
};

const UNAVAILABLE: DeviceInfo = {
  ip: "Unavailable",
  mac: "Unavailable",
  os: "Unavailable",
  osVersion: "Unavailable",
  appVersion: "Unavailable",
  deviceName: "Boilerplate Desktop",
};

export async function getDeviceInfo(): Promise<DeviceInfo> {
  if (!isTauri()) return UNAVAILABLE;

  try {
    return await invoke<DeviceInfo>("device_info");
  } catch {
    return UNAVAILABLE;
  }
}

export async function registerDeviceId(deviceId: string): Promise<void> {
  if (!isTauri()) return;

  try {
    await invoke("set_device_id", { input: { device_id: deviceId } });
  } catch {
    // The request layer still works; the id will be reset on the next auth call.
  }
}
