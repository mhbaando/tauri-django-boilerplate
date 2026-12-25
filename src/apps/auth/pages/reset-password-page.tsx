import { Link, Navigate, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, LoaderCircle, Mail, ShieldCheck } from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";

import { verifyPasswordReset } from "../api";
import { isBlockedError } from "../errors";
import { OtpInput } from "../components/otp-input";
import {
  clearPendingPasswordResetEmail,
  getPendingPasswordResetEmail,
  setPasswordResetVerified,
} from "../session";
import { Button } from "@/components/ui/button";
import { usePageTitle } from "@/hooks/use-page-title";
import { ApiError } from "@/lib/api-client";
import { toastError, toastSuccess } from "@/lib/toast";

export function ResetPasswordPage() {
  usePageTitle("Verify reset code");
  const navigate = useNavigate();
  const [email] = useState<string | null>(() => getPendingPasswordResetEmail());
  const [code, setCode] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (!email) {
    return <Navigate to="/forgot-password" replace />;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;

    if (code.length !== 6) {
      toastError("Check your code", "Enter the 6-digit reset code.");
      return;
    }

    setSubmitting(true);
    try {
      await verifyPasswordReset({ email, code });
      setPasswordResetVerified();
      toastSuccess("Code verified", "Choose your new password.");
      void navigate({ to: "/new-password" });
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.message
          : "Could not verify the reset code. Please try again.";
      if (isBlockedError(error)) {
        toastError("Access blocked", message);
        void navigate({ to: "/blocked", replace: true });
      } else {
        toastError("Verification failed", message);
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
          Verify your reset code
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Enter the 6-digit code sent to{" "}
          <span className="font-medium break-all text-foreground">{email}</span>. This code is
          bound to this device.
        </p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium text-foreground">Reset code</span>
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

        <Button
          type="submit"
          size="lg"
          disabled={submitting || code.length !== 6}
          aria-busy={submitting}
          className="h-11 w-full rounded-[8px] text-sm font-semibold"
        >
          {submitting ? (
            <>
              <LoaderCircle size={17} strokeWidth={1.75} className="animate-spin" aria-hidden="true" />
              Verifying…
            </>
          ) : (
            <>
              <ShieldCheck size={16} strokeWidth={1.75} aria-hidden="true" />
              Verify code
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
          className="rounded-sm text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
        >
          Request a new code
        </Link>
      </div>
    </section>
  );
}
