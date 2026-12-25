const DEVICE_ID_STORAGE_KEY = "boilerplate-device-id";

function createDeviceId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `device-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function getDeviceId(): string {
  const existing = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
  if (existing) return existing;

  const id = createDeviceId();
  window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, id);
  return id;
}
