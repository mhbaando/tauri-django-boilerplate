import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, LoaderCircle } from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";

import { FormMessage } from "../components/form-message";
import { PasswordInput } from "../components/password-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { login } from "../api";
import { getDeviceMetadata } from "../device";
import {
  clearPendingOtp,
  clearPendingPassword,
  savePendingOtp,
  saveSessionFromLogin,
  setPendingPassword,
} from "../session";
import { usePageTitle } from "@/hooks/use-page-title";
import { ApiError } from "@/lib/api-client";
import { toastError, toastSuccess } from "@/lib/toast";

type FieldErrors = {
  email?: string;
  password?: string;
};

function validateEmail(email: string): string | undefined {
  const trimmed = email.trim();
  if (!trimmed) return "Enter your email address.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return "Enter a valid email address.";
  return undefined;
}

export function LoginPage() {
  usePageTitle("Sign in");
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;

    const nextErrors: FieldErrors = {
      email: validateEmail(email),
    };
    if (!password) nextErrors.password = "Enter your password.";
    setFieldErrors(nextErrors);

    if (nextErrors.email || nextErrors.password) return;

    setSubmitting(true);
    setFormError(null);

    const normalizedEmail = email.trim().toLowerCase();

    try {
      const response = await login({
        email: normalizedEmail,
        password,
        ...getDeviceMetadata(),
      });

      if (!response.otp_required) {
        saveSessionFromLogin(response, normalizedEmail);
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
      savePendingOtp({
        otpId: response.otp_id,
        email: normalizedEmail,
        expiresAt: now + Math.max(0, response.expires_in) * 1000,
        resendAvailableAt: now + Math.max(0, response.resend_after) * 1000,
      });
      setPendingPassword(password);
      toastSuccess("Verification code sent", "Check your inbox for the 6-digit code.");
      void navigate({ to: "/verify-otp" });
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.message
          : "Could not sign in right now. Please try again.";
      setFormError(message);
      toastError("Sign in failed", message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="w-full">
      <div className="mb-6">
        <div className="flex items-center gap-2">
          <span className="h-px w-6 bg-accent" aria-hidden="true" />
          <p className="font-mono text-[10px] tracking-[0.16em] text-muted-foreground uppercase">
            Secure sign in
          </p>
        </div>
        <h1 className="mt-3 text-[32px] leading-[1.08] font-bold tracking-[-0.03em]">
          Welcome back
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Sign in with your workspace credentials. New devices are confirmed with a one-time
          code.
        </p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {formError && <FormMessage tone="error">{formError}</FormMessage>}

        <div className="space-y-1.5">
          <label htmlFor="login-email" className="text-sm font-medium text-foreground">
            Email
          </label>
          <Input
            id="login-email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="you@company.com"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              if (fieldErrors.email) setFieldErrors((current) => ({ ...current, email: undefined }));
              if (formError) setFormError(null);
            }}
            disabled={submitting}
            aria-invalid={Boolean(fieldErrors.email) || undefined}
            aria-describedby={fieldErrors.email ? "login-email-error" : undefined}
            className="h-11 rounded-[8px] bg-background px-3 text-sm"
          />
          {fieldErrors.email && (
            <p id="login-email-error" className="text-xs text-destructive">
              {fieldErrors.email}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="login-password" className="text-sm font-medium text-foreground">
              Password
            </label>
            <Link
              to="/forgot-password"
              className="text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 rounded-sm"
            >
              Forgot password?
            </Link>
          </div>
          <PasswordInput
            id="login-password"
            name="password"
            autoComplete="current-password"
            placeholder="Enter your password"
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              if (fieldErrors.password) {
                setFieldErrors((current) => ({ ...current, password: undefined }));
              }
              if (formError) setFormError(null);
            }}
            disabled={submitting}
            aria-invalid={Boolean(fieldErrors.password) || undefined}
            aria-describedby={fieldErrors.password ? "login-password-error" : undefined}
          />
          {fieldErrors.password && (
            <p id="login-password-error" className="text-xs text-destructive">
              {fieldErrors.password}
            </p>
          )}
        </div>

        <Button
          type="submit"
          size="lg"
          disabled={submitting}
          aria-busy={submitting}
          className="h-11 w-full rounded-[8px] text-sm font-semibold"
        >
          {submitting ? (
            <>
              <LoaderCircle size={17} strokeWidth={1.75} className="animate-spin" aria-hidden="true" />
              Signing in…
            </>
          ) : (
            <>
              Sign in
              <ArrowRight size={17} strokeWidth={1.75} aria-hidden="true" />
            </>
          )}
        </Button>
      </form>

      <div className="mt-6 border-t border-border pt-4">
        <p className="text-xs leading-relaxed text-muted-foreground">
          Accounts are managed by your workspace administrator. Need access? Contact an admin
          instead of creating a new account.
        </p>
      </div>
    </section>
  );
}
