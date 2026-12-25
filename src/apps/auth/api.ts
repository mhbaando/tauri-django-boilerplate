import { apiRequest } from "@/lib/api-client";
import { invokeCommand, isTauriRuntime } from "@/lib/tauri-command";

import type { AuthTokens, LoginResponse, VerifyOtpResponse } from "./types";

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

export type RefreshTokenInput = {
  refresh: string;
  device_id: string;
};

export type RefreshTokenResponse = AuthTokens;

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

export async function refreshToken(input: RefreshTokenInput) {
  if (isTauriRuntime()) {
    return invokeCommand<RefreshTokenResponse>("auth_refresh_token", { input });
  }
  return apiRequest<RefreshTokenResponse>("/api/v1/auth/token/refresh/", {
    method: "POST",
    headers: { "X-Device-Id": input.device_id },
    body: JSON.stringify({ refresh: input.refresh }),
  });
}
