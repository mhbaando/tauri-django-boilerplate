import { Link, Navigate, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, KeyRound, LoaderCircle, Mail } from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";

import { confirmPasswordReset } from "../api";
import { isBlockedError } from "../errors";
import { OtpInput } from "../components/otp-input";
import { PasswordInput } from "../components/password-input";
import {
  clearPendingPasswordResetEmail,
  getPendingPasswordResetEmail,
} from "../session";
import { Button } from "@/components/ui/button";
import { usePageTitle } from "@/hooks/use-page-title";
import { ApiError } from "@/lib/api-client";
import { toastError, toastSuccess } from "@/lib/toast";

export function ResetPasswordPage() {
  usePageTitle("Reset password");
  const navigate = useNavigate();
  const [email] = useState<string | null>(() => getPendingPasswordResetEmail());
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (!email) {
    return <Navigate to="/forgot-password" replace />;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;

    let validationMessage: string | null = null;
    if (code.length !== 6) {
      validationMessage = "Enter the 6-digit reset code.";
    } else if (!newPassword) {
      validationMessage = "Enter a new password.";
    } else if (newPassword !== confirmPassword) {
      validationMessage = "Passwords do not match.";
    }
    if (validationMessage) {
      toastError("Check your details", validationMessage);
      return;
    }

    setSubmitting(true);

    try {
      await confirmPasswordReset({
        email,
        code,
        new_password: newPassword,
        confirm_password: confirmPassword,
      });
      clearPendingPasswordResetEmail();
      toastSuccess("Password updated", "Sign in with your new password.");
      void navigate({ to: "/login", replace: true });
    } catch (resetError) {
      const message =
        resetError instanceof ApiError
          ? resetError.message
          : "Could not reset your password. Please try again.";
      if (isBlockedError(resetError)) {
        toastError("Access blocked", message);
        void navigate({ to: "/blocked", replace: true });
      } else {
        toastError("Password reset failed", message);
      }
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
            Account recovery
          </p>
        </div>
        <h1 className="mt-3 text-[32px] leading-[1.08] font-bold tracking-[-0.03em]">
          Set a new password
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Enter the 6-digit code sent to{" "}
          <span className="font-medium break-all text-foreground">{email}</span> and choose a new
          password.
        </p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-3">
            <label
              htmlFor="reset-code"
              className="text-sm font-medium text-foreground"
            >
              Reset code
            </label>
            <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
              <Mail size={12} strokeWidth={1.75} aria-hidden="true" />
              Check your inbox
            </span>
          </div>
          <OtpInput
            onChange={(nextCode) => {
              setCode(nextCode.replace(/\D/g, "").slice(0, 6));
            }}
            disabled={submitting}
            autoFocus
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="reset-new-password" className="text-sm font-medium text-foreground">
            New password
          </label>
          <PasswordInput
            id="reset-new-password"
            name="new_password"
            autoComplete="new-password"
            placeholder="Enter a new password"
            value={newPassword}
            onChange={(event) => {
              setNewPassword(event.target.value);
            }}
            disabled={submitting}
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="reset-confirm-password" className="text-sm font-medium text-foreground">
            Confirm new password
          </label>
          <PasswordInput
            id="reset-confirm-password"
            name="confirm_password"
            autoComplete="new-password"
            placeholder="Repeat your new password"
            value={confirmPassword}
            onChange={(event) => {
              setConfirmPassword(event.target.value);
            }}
            disabled={submitting}
          />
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
              Updating…
            </>
          ) : (
            <>
              <KeyRound size={16} strokeWidth={1.75} aria-hidden="true" />
              Update password
            </>
          )}
        </Button>
      </form>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 rounded-sm text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
        >
          <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
          Back to sign in
        </Link>
        <Link
          to="/forgot-password"
          onClick={() => clearPendingPasswordResetEmail()}
          className="text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 rounded-sm"
        >
          Request a new code
        </Link>
      </div>
    </section>
  );
}
