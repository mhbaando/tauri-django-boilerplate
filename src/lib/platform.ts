export type DesktopPlatform = "macos" | "windows" | "linux" | "other";

export function detectDesktopPlatform(): DesktopPlatform {
  const envPlatform = import.meta.env.TAURI_ENV_PLATFORM as string | undefined;
  const platformHint = `${envPlatform ?? ""} ${navigator.userAgent}`.toLowerCase();

  if (platformHint.includes("macos") || platformHint.includes("darwin") || platformHint.includes("mac")) {
    return "macos";
  }
  if (platformHint.includes("windows") || platformHint.includes("win")) {
    return "windows";
  }
  if (platformHint.includes("linux")) {
    return "linux";
  }
  return "other";
}
