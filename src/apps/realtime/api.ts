import { invokeCommand, isTauriRuntime } from "@/lib/tauri-command";

export type PermissionsSnapshot = {
  version: number;
  permissions: string[];
  groups: string[];
};

export type RealtimeStatus =
  | "connecting"
  | "authenticated"
  | "disconnected"
  | "blocked"
  | "unauthenticated";

export type SecurityBlockedPayload = {
  scope: string;
  message: string;
};

export type PermissionsUpdatedPayload = {
  version: number | null;
  permissions: string[];
};

export type RealtimeStatusPayload = {
  state: RealtimeStatus;
  detail?: string;
};

export async function fetchPermissionsSnapshot(): Promise<PermissionsSnapshot | null> {
  if (!isTauriRuntime()) return null;
  return invokeCommand<PermissionsSnapshot>("permissions_me");
}

export async function startRealtime(): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    await invokeCommand("realtime_connect");
  } catch {
    // The Rust reconnect loop handles transient startup/network failures.
  }
}

export async function stopRealtime(): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    await invokeCommand("realtime_disconnect");
  } catch {
    // Best effort; auth_logout also stops the Rust task.
  }
}
