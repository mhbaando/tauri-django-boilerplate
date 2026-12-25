export type AuthDevice = {
  id: string;
  device_id: string;
  device_name: string;
  platform: string;
  os: string;
  os_version: string;
  app_version: string;
  mac_address: string;
  last_ip: string | null;
  last_used_at: string | null;
};

export type AuthTokens = {
  access: string;
  refresh: string;
};

export type LoginResponse = {
  otp_required: boolean;
  otp_id?: string;
  expires_in?: number;
  resend_after?: number;
  access?: string;
  refresh?: string;
  device?: AuthDevice;
};

export type VerifyOtpResponse = {
  otp_required: false;
  access: string;
  refresh: string;
  device: AuthDevice;
};

export type AuthSession = AuthTokens & {
  device: AuthDevice;
  email: string;
};

export type PendingOtp = {
  otpId: string;
  email: string;
  expiresAt: number;
  resendAvailableAt: number;
};
