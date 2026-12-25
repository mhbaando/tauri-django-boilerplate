import { invoke, isTauri } from "@tauri-apps/api/core";

import { ApiError } from "./api-client";

type CommandErrorPayload = {
  status?: unknown;
  message?: unknown;
};

export function isTauriRuntime(): boolean {
  return isTauri();
}

function normalizeCommandError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;

  if (error && typeof error === "object") {
    const payload = error as CommandErrorPayload;
    const message =
      typeof payload.message === "string" && payload.message
        ? payload.message
        : "The desktop command failed.";
    const status = typeof payload.status === "number" ? payload.status : 0;
    return new ApiError(message, status);
  }

  if (typeof error === "string" && error) return new ApiError(error, 0);
  return new ApiError("The desktop command failed.", 0);
}

export async function invokeCommand<T>(
  command: string,
  args?: Record<string, unknown>,
): Promise<T> {
  if (!isTauriRuntime()) {
    throw new ApiError("This action requires the Tauri desktop runtime.", 0);
  }

  try {
    return await invoke<T>(command, args);
  } catch (error) {
    throw normalizeCommandError(error);
  }
}

export async function notifyAppReady(): Promise<void> {
  if (!isTauriRuntime()) return;

  try {
    await invoke("app_ready");
  } catch {
    // Rust's splash safety timeout will reveal the main window as a fallback.
  }
}
