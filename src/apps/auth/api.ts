import { apiRequest } from "@/lib/api-client";

import type { LoginResponse, VerifyOtpResponse } from "./types";

export type LoginInput = {
  email: string;
  password: string;
  device_id: string;
  device_name?: string;
  platform?: string;
};

export function login(input: LoginInput) {
  return apiRequest<LoginResponse>("/api/v1/auth/login/", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function verifyOtp(input: { otp_id: string; code: string }) {
  return apiRequest<VerifyOtpResponse>("/api/v1/auth/otp/verify/", {
    method: "POST",
    body: JSON.stringify(input),
  });
}
