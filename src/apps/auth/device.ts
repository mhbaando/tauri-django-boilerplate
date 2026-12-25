import { APP_VERSION } from "@/lib/app-meta";
import { getDeviceId } from "@/lib/device-id";

function detectPlatform(): string {
  const userAgent = navigator.userAgent;

  if (/Mac/i.test(userAgent)) return "macos";
  if (/Win/i.test(userAgent)) return "windows";
  if (/Linux/i.test(userAgent)) return "linux";
  return "desktop";
}

export function getDeviceMetadata() {
  const platform = detectPlatform();
  return {
    device_id: getDeviceId(),
    device_name: "Boilerplate Desktop",
    platform,
    os: platform,
    app_version: APP_VERSION,
  };
}
