import { Link } from "@tanstack/react-router";
import { ArrowLeft, LoaderCircle, MailCheck } from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";

import { FormMessage } from "../components/form-message";
import { requestPasswordReset } from "../api";
import { clearPendingPasswordResetEmail, savePendingPasswordResetEmail } from "../session";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { usePageTitle } from "@/hooks/use-page-title";
import { ApiError } from "@/lib/api-client";
import { toastError, toastSuccess } from "@/lib/toast";

function validateEmail(email: string): string | undefined {
  const trimmed = email.trim();
  if (!trimmed) return "Enter your email address.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return "Enter a valid email address.";
  return undefined;
}

export function ForgotPasswordPage() {
  usePageTitle("Forgot password");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    const nextError = validateEmail(email);
    setError(nextError ?? null);
    if (nextError) return;

    const normalizedEmail = email.trim().toLowerCase();
    setSubmitting(true);

    try {
      await requestPasswordReset({ email: normalizedEmail });
      savePendingPasswordResetEmail(normalizedEmail);
      setSubmitted(true);
      toastSuccess("Request received", "If an account exists, a reset code is on its way.");
    } catch (requestError) {
      const message =
        requestError instanceof ApiError
          ? requestError.message
          : "Could not request a password reset. Please try again.";
      setError(message);
      toastError("Request failed", message);
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <section className="w-full">
        <div className="flex size-12 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
          <MailCheck size={24} strokeWidth={1.75} aria-hidden="true" />
        </div>
        <p className="mt-5 font-mono text-[10px] tracking-[0.16em] text-muted-foreground uppercase">
          Request received
        </p>
        <h1 className="mt-2 text-[30px] leading-[1.1] font-bold tracking-[-0.03em]">
          Check your inbox
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          If an account exists for{" "}
          <span className="font-medium break-all text-foreground">{email.trim().toLowerCase()}</span>
          , we&apos;ve sent a 6-digit code to reset your password.
        </p>

        <FormMessage tone="info">
          For security, we don&apos;t confirm whether an email address is registered. Check your
          spam folder if the message doesn&apos;t arrive shortly.
        </FormMessage>

        <div className="mt-6 space-y-3">
          <Button asChild size="lg" className="h-11 w-full rounded-[8px] text-sm font-semibold">
            <Link to="/reset-password">Enter reset code</Link>
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="h-10 w-full rounded-[8px] text-sm"
            onClick={() => {
              clearPendingPasswordResetEmail();
              setSubmitted(false);
              setEmail("");
            }}
          >
            Use a different email
          </Button>
        </div>

        <div className="mt-5">
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 rounded-sm text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
          >
            <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
            Back to sign in
          </Link>
        </div>
      </section>
    );
  }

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
          Forgot password?
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Enter the email assigned to your workspace. If an account exists, we&apos;ll send a
          6-digit code to reset your password.
        </p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {error && <FormMessage tone="error">{error}</FormMessage>}

        <div className="space-y-1.5">
          <label htmlFor="forgot-email" className="text-sm font-medium text-foreground">
            Email
          </label>
          <Input
            id="forgot-email"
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
              if (error) setError(null);
            }}
            disabled={submitting}
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={error ? "forgot-email-error" : undefined}
            className="h-11 rounded-[8px] bg-background px-3 text-sm"
          />
          {error && (
            <p id="forgot-email-error" className="text-xs text-destructive">
              {error}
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
              Sending…
            </>
          ) : (
            "Send reset code"
          )}
        </Button>
      </form>

      <div className="mt-6 border-t border-border pt-4">
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
        >
          <ArrowLeft size={15} strokeWidth={1.75} aria-hidden="true" />
          Back to sign in
        </Link>
      </div>
    </section>
  );
}
