import { ApiError, apiRequest } from "@/lib/api-client";
import { invokeCommand, isTauriRuntime } from "@/lib/tauri-command";
import { hasSession } from "./session";

import type { LoginResponse, VerifyOtpResponse } from "./types";

export type LoginInput = {
  email: string;
  password: string;
  device_id: string;
  device_name?: string;
  platform?: string;
  device_ip?: string | null;
  mac_address?: string;
  os?: string;
  os_version?: string;
  app_version?: string;
};

export type RefreshSessionResponse = {
  refreshed: boolean;
};

export type LogoutResponse = {
  logged_out: boolean;
};

export type SessionStatusResponse = {
  authenticated: boolean;
};

export async function login(input: LoginInput) {
  if (isTauriRuntime()) {
    return invokeCommand<LoginResponse>("auth_login", { input });
  }
  return apiRequest<LoginResponse>("/api/v1/auth/login/", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function verifyOtp(input: { otp_id: string; code: string }) {
  if (isTauriRuntime()) {
    return invokeCommand<VerifyOtpResponse>("auth_verify_otp", { input });
  }
  return apiRequest<VerifyOtpResponse>("/api/v1/auth/otp/verify/", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function refreshSession() {
  if (isTauriRuntime()) {
    return invokeCommand<RefreshSessionResponse>("auth_refresh_token");
  }
  throw new ApiError("Token refresh requires the Tauri desktop runtime.", 0);
}

export async function logout() {
  if (isTauriRuntime()) {
    return invokeCommand<LogoutResponse>("auth_logout");
  }
  return { logged_out: true } satisfies LogoutResponse;
}

export async function getSessionStatus() {
  if (isTauriRuntime()) {
    return invokeCommand<SessionStatusResponse>("auth_session_status");
  }
  return { authenticated: true } satisfies SessionStatusResponse;
}


export type PasswordResetRequestInput = {
  email: string;
};

export type PasswordResetRequestResponse = {
  requested: boolean;
};

export type PasswordResetConfirmInput = {
  email: string;
  code: string;
  new_password: string;
  confirm_password: string;
};

export type PasswordResetConfirmResponse = {
  reset: boolean;
};

export async function requestPasswordReset(input: PasswordResetRequestInput) {
  if (isTauriRuntime()) {
    return invokeCommand<PasswordResetRequestResponse>("auth_request_password_reset", { input });
  }
  return apiRequest<PasswordResetRequestResponse>("/api/v1/auth/password-reset/request/", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function confirmPasswordReset(input: PasswordResetConfirmInput) {
  if (isTauriRuntime()) {
    return invokeCommand<PasswordResetConfirmResponse>("auth_confirm_password_reset", { input });
  }
  return apiRequest<PasswordResetConfirmResponse>("/api/v1/auth/password-reset/confirm/", {
    method: "POST",
    body: JSON.stringify(input),
  });
}


export type BootStatus = "blocked" | "unauthenticated" | "authenticated";

export type BootstrapResponse = {
  status: BootStatus;
};

export async function bootstrapSession(): Promise<BootstrapResponse> {
  if (isTauriRuntime()) {
    return invokeCommand<BootstrapResponse>("app_bootstrap");
  }
  return { status: hasSession() ? "authenticated" : "unauthenticated" };
}
