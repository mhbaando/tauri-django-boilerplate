import { invoke, isTauri } from "@tauri-apps/api/core";

export type DeviceNetworkInfo = {
  ip: string;
  mac: string;
};

const UNAVAILABLE: DeviceNetworkInfo = {
  ip: "Unavailable",
  mac: "Unavailable",
};

export async function getDeviceNetworkInfo(): Promise<DeviceNetworkInfo> {
  if (!isTauri()) return UNAVAILABLE;

  try {
    return await invoke<DeviceNetworkInfo>("network_info");
  } catch {
    return UNAVAILABLE;
  }
}
