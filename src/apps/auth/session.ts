import type { AuthSession, LoginResponse, PendingOtp } from "./types";

const SESSION_STORAGE_KEY = "boilerplate.auth.session";
const PENDING_OTP_STORAGE_KEY = "boilerplate.auth.pending-otp";
const PENDING_PASSWORD_RESET_KEY = "boilerplate.auth.pending-password-reset";

// The password is kept in module memory only so a user can resend the OTP
// without persisting credentials in storage. A reload prompts for confirmation.
let pendingPassword: string | null = null;

function readStorage<T>(storage: Storage, key: string): T | null {
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function getSession(): AuthSession | null {
  const session = readStorage<AuthSession>(window.localStorage, SESSION_STORAGE_KEY);
  if (!session?.access || !session?.refresh) return null;
  return session;
}

export function hasSession(): boolean {
  return getSession() !== null;
}

export function saveSession(session: AuthSession): void {
  window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
}

export function clearSession(): void {
  window.localStorage.removeItem(SESSION_STORAGE_KEY);
}

export function saveSessionFromLogin(response: LoginResponse, email: string): AuthSession {
  if (!response.access || !response.refresh || !response.device) {
    throw new Error("The backend did not return a complete session.");
  }

  const session: AuthSession = {
    access: response.access,
    refresh: response.refresh,
    device: response.device,
    email,
  };
  saveSession(session);
  return session;
}

export function getPendingOtp(): PendingOtp | null {
  const pending = readStorage<PendingOtp>(window.sessionStorage, PENDING_OTP_STORAGE_KEY);
  if (!pending?.otpId || !pending.email) return null;
  if (
    typeof pending.expiresAt !== "number" ||
    typeof pending.resendAvailableAt !== "number"
  ) {
    return null;
  }
  return pending;
}

export function savePendingOtp(pending: PendingOtp): void {
  window.sessionStorage.setItem(PENDING_OTP_STORAGE_KEY, JSON.stringify(pending));
}

export function clearPendingOtp(): void {
  window.sessionStorage.removeItem(PENDING_OTP_STORAGE_KEY);
}

export function setPendingPassword(password: string | null): void {
  pendingPassword = password;
}

export function getPendingPassword(): string | null {
  return pendingPassword;
}

export function clearPendingPassword(): void {
  pendingPassword = null;
}


export function getPendingPasswordResetEmail(): string | null {
  const pending = readStorage<{ email?: string }>(
    window.sessionStorage,
    PENDING_PASSWORD_RESET_KEY,
  );
  return pending?.email?.trim() ? pending.email.trim().toLowerCase() : null;
}

export function savePendingPasswordResetEmail(email: string): void {
  window.sessionStorage.setItem(
    PENDING_PASSWORD_RESET_KEY,
    JSON.stringify({ email: email.trim().toLowerCase() }),
  );
}

export function clearPendingPasswordResetEmail(): void {
  window.sessionStorage.removeItem(PENDING_PASSWORD_RESET_KEY);
}
