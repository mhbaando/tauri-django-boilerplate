import { Link, Navigate, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Clock, LoaderCircle, RefreshCw } from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";

import { FormMessage } from "../components/form-message";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { OtpInput } from "../components/otp-input";
import { login, verifyOtp } from "../api";
import { formatCountdown, useServerCountdown } from "../countdown";
import { getDeviceMetadata } from "../device";
import {
  clearPendingOtp,
  clearPendingPassword,
  getPendingOtp,
  getPendingPassword,
  savePendingOtp,
  saveSession,
  saveSessionFromLogin,
  setPendingPassword,
} from "../session";
import type { PendingOtp } from "../types";
import { usePageTitle } from "@/hooks/use-page-title";
import { ApiError } from "@/lib/api-client";
import { toastError, toastSuccess } from "@/lib/toast";

export function VerifyOtpPage() {
  usePageTitle("Verify your code");
  const navigate = useNavigate();

  const [pending, setPending] = useState<PendingOtp | null>(() => getPendingOtp());
  const [code, setCode] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [needsPassword, setNeedsPassword] = useState(false);
  const [resendPassword, setResendPassword] = useState("");
  const [otpGeneration, setOtpGeneration] = useState(0);

  const expiresIn = useServerCountdown(pending?.expiresAt ?? null);
  const resendIn = useServerCountdown(pending?.resendAvailableAt ?? null);
  const expired = pending !== null && expiresIn <= 0;

  if (!pending) {
    return <Navigate to="/login" replace />;
  }

  const handleVerify = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (verifying || expired || code.length !== 6) return;

    setVerifying(true);
    setFormError(null);
    setNotice(null);

    try {
      const response = await verifyOtp({ otp_id: pending.otpId, code });
      saveSession({
        access: response.access,
        refresh: response.refresh,
        device: response.device,
        email: pending.email,
      });
      clearPendingOtp();
      clearPendingPassword();
      toastSuccess("Device verified", "Welcome back.");
      void navigate({ to: "/", replace: true });
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.message
          : "Could not verify the code. Please try again.";
      setFormError(message);
      toastError("Verification failed", message);
    } finally {
      setVerifying(false);
    }
  };

  const performResend = async (password: string) => {
    setResending(true);
    setFormError(null);
    setNotice(null);

    try {
      const response = await login({
        email: pending.email,
        password,
        ...getDeviceMetadata(),
      });

      if (!response.otp_required) {
        saveSessionFromLogin(response, pending.email);
        clearPendingOtp();
        clearPendingPassword();
        toastSuccess("Signed in", "Welcome back.");
        void navigate({ to: "/", replace: true });
        return;
      }

      if (
        !response.otp_id ||
        typeof response.expires_in !== "number" ||
        typeof response.resend_after !== "number"
      ) {
        throw new ApiError("The backend returned an incomplete verification challenge.", 0);
      }

      const now = Date.now();
      const nextPending: PendingOtp = {
        otpId: response.otp_id,
        email: pending.email,
        expiresAt: now + Math.max(0, response.expires_in) * 1000,
        resendAvailableAt: now + Math.max(0, response.resend_after) * 1000,
      };
      setPendingPassword(password);
      savePendingOtp(nextPending);
      setPending(nextPending);
      setCode("");
      setOtpGeneration((current) => current + 1);
      setNeedsPassword(false);
      setResendPassword("");
      setNotice("A new 6-digit code has been sent. Check your inbox.");
      toastSuccess("Code sent", "Check your inbox for the new 6-digit code.");
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.message
          : "Could not resend the code. Please try again.";
      setFormError(message);
      toastError("Could not resend code", message);
    } finally {
      setResending(false);
    }
  };

  const handleResendClick = () => {
    if (resending || resendIn > 0) return;
    const storedPassword = getPendingPassword();
    if (storedPassword) {
      void performResend(storedPassword);
      return;
    }
    setNeedsPassword(true);
    setFormError(null);
    setNotice(null);
  };

  const handleResendWithPassword = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (resending) return;
    if (!resendPassword) {
      setFormError("Enter your password to resend the code.");
      return;
    }
    void performResend(resendPassword);
  };

  return (
    <section className="w-full">
      <div className="mb-6">
        <div className="flex items-center gap-2">
          <span className="h-px w-6 bg-accent" aria-hidden="true" />
          <p className="font-mono text-[10px] tracking-[0.16em] text-muted-foreground uppercase">
            Device verification
          </p>
        </div>
        <h1 className="mt-3 text-[32px] leading-[1.08] font-bold tracking-[-0.03em]">
          Check your inbox
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          We sent a 6-digit code to{" "}
          <span className="font-medium break-all text-foreground">{pending.email}</span>. Enter it
          below to trust this device.
        </p>
      </div>

      <form onSubmit={handleVerify} noValidate className="space-y-4">
        {formError && <FormMessage tone="error">{formError}</FormMessage>}
        {!formError && expired && (
          <FormMessage tone="error">
            This code has expired. Request a new code to continue.
          </FormMessage>
        )}
        {notice && !formError && !expired && <FormMessage tone="success">{notice}</FormMessage>}

        <div className="space-y-2.5">
          <OtpInput
            key={otpGeneration}
            onChange={(nextCode) => {
              setCode(nextCode.replace(/\D/g, "").slice(0, 6));
              if (formError) setFormError(null);
            }}
            disabled={verifying || expired}
            invalid={Boolean(formError) || expired}
            autoFocus
          />

          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
              <Clock size={14} strokeWidth={1.75} aria-hidden="true" />
              {expired ? (
                <span className="text-destructive">Code expired</span>
              ) : (
                <>
                  Code expires in{" "}
                  <span className="font-mono text-[11px] tabular-nums text-foreground">
                    {formatCountdown(expiresIn)}
                  </span>
                </>
              )}
            </span>
            <span className="font-mono text-[10px] tracking-[0.04em] text-muted-foreground">
              synced with server
            </span>
          </div>
        </div>

        <Button
          type="submit"
          size="lg"
          disabled={verifying || expired || code.length !== 6}
          aria-busy={verifying}
          className="h-11 w-full rounded-[8px] text-sm font-semibold"
        >
          {verifying ? (
            <>
              <LoaderCircle size={17} strokeWidth={1.75} className="animate-spin" aria-hidden="true" />
              Verifying…
            </>
          ) : (
            "Verify code"
          )}
        </Button>
      </form>

      <div className="mt-5 rounded-[12px] border border-border bg-background/60 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground">Didn&apos;t get the code?</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              {resendIn > 0
                ? `You can request a new code in ${formatCountdown(resendIn)}.`
                : "Request a fresh 6-digit code for this device."}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            disabled={resendIn > 0 || resending || !pending}
            onClick={handleResendClick}
            className="h-9 shrink-0 rounded-[8px] px-3 text-xs font-medium"
          >
            {resending ? (
              <LoaderCircle size={14} strokeWidth={1.75} className="animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />
            )}
            {resendIn > 0
              ? `Resend in ${formatCountdown(resendIn)}`
              : resending
                ? "Sending…"
                : "Resend code"}
          </Button>
        </div>

        {needsPassword && (
          <form onSubmit={handleResendWithPassword} className="mt-4 space-y-2 border-t border-border pt-4">
            <label htmlFor="resend-password" className="text-xs font-medium text-foreground">
              Confirm your password to resend
            </label>
            <div className="flex gap-2">
              <Input
                id="resend-password"
                type="password"
                autoComplete="current-password"
                placeholder="Password"
                value={resendPassword}
                onChange={(event) => {
                  setResendPassword(event.target.value);
                  if (formError) setFormError(null);
                }}
                disabled={resending}
                className="h-10 rounded-[8px] bg-card px-3 text-sm"
              />
              <Button
                type="submit"
                disabled={resending || !resendPassword}
                className="h-10 shrink-0 rounded-[8px] px-3 text-xs font-semibold"
              >
                {resending ? (
                  <LoaderCircle size={14} strokeWidth={1.75} className="animate-spin" aria-hidden="true" />
                ) : null}
                Send code
              </Button>
            </div>
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              Your password is only used for this request and is never stored on disk.
            </p>
          </form>
        )}
      </div>

      <div className="mt-5">
        <Link
          to="/login"
          onClick={() => {
            clearPendingOtp();
            clearPendingPassword();
          }}
          className="inline-flex items-center gap-1.5 rounded-sm text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
        >
          <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
          Use a different account
        </Link>
      </div>
    </section>
  );
}
