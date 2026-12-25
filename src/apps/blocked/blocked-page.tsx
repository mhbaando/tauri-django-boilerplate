import { useNavigate } from "@tanstack/react-router";
import { LoaderCircle, RefreshCw, ShieldAlert } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { bootstrapSession, type BootStatus } from "@/apps/auth/api";
import { hasSession } from "@/apps/auth/session";
import { Button } from "@/components/ui/button";
import { usePageTitle } from "@/hooks/use-page-title";
import { ApiError } from "@/lib/api-client";
import { toastError } from "@/lib/toast";

const CHECK_COOLDOWN_MS = 3000;
const AUTO_CHECK_INTERVAL_MS = 15000;

function routeForStatus(status: BootStatus): string | null {
  if (status === "blocked") return null;
  if (status === "authenticated") return hasSession() ? "/" : "/login";
  return "/login";
}

export function BlockedPage() {
  usePageTitle("Access blocked");
  const navigate = useNavigate();
  const [checking, setChecking] = useState(false);
  const [cooldown, setCooldown] = useState(false);
  const inFlightRef = useRef(false);
  const lastRequestAtRef = useRef(0);
  const cooldownTimerRef = useRef<number | null>(null);

  const runCheck = useCallback(
    async (manual: boolean) => {
      if (inFlightRef.current) return;
      const now = Date.now();
      if (now - lastRequestAtRef.current < CHECK_COOLDOWN_MS) return;

      inFlightRef.current = true;
      lastRequestAtRef.current = now;
      setCooldown(true);
      if (cooldownTimerRef.current !== null) {
        window.clearTimeout(cooldownTimerRef.current);
      }
      cooldownTimerRef.current = window.setTimeout(() => {
        setCooldown(false);
        cooldownTimerRef.current = null;
      }, CHECK_COOLDOWN_MS);

      if (manual) setChecking(true);

      try {
        const result = await bootstrapSession();
        const target = routeForStatus(result.status);
        if (target) {
          void navigate({ to: target, replace: true });
          return;
        }
        if (manual) {
          toastError("Access still blocked", "This device is still blocked from accessing the server.");
        }
      } catch (error) {
        if (manual) {
          toastError(
            "Check failed",
            error instanceof ApiError ? error.message : "Could not reach the backend.",
          );
        }
      } finally {
        inFlightRef.current = false;
        if (manual) setChecking(false);
      }
    },
    [navigate],
  );

  useEffect(() => {
    const backgroundCheck = () => {
      void runCheck(false);
    };
    const interval = window.setInterval(backgroundCheck, AUTO_CHECK_INTERVAL_MS);
    const onFocus = () => backgroundCheck();
    const onVisibility = () => {
      if (document.visibilityState === "visible") backgroundCheck();
    };

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
      if (cooldownTimerRef.current !== null) {
        window.clearTimeout(cooldownTimerRef.current);
        cooldownTimerRef.current = null;
      }
    };
  }, [runCheck]);

  return (
    <main className="flex h-full items-center justify-center overflow-y-auto bg-background px-5 py-10 text-foreground">
      <div className="w-full max-w-[430px]">
        <div className="flex size-12 items-center justify-center rounded-xl border border-destructive/25 bg-destructive/10 text-destructive">
          <ShieldAlert size={24} strokeWidth={1.75} aria-hidden="true" />
        </div>
        <p className="mt-5 font-mono text-[10px] tracking-[0.16em] text-muted-foreground uppercase">
          Access restricted
        </p>
        <h1 className="mt-2 text-[32px] leading-[1.08] font-bold tracking-[-0.03em]">
          This device is blocked
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          This device or network has been blocked from accessing the workspace. If you believe
          this is a mistake, contact your workspace administrator.
        </p>

        <Button
          type="button"
          onClick={() => void runCheck(true)}
          disabled={checking || cooldown}
          aria-busy={checking}
          className="mt-6 h-11 w-full rounded-[8px] text-sm font-semibold"
        >
          {checking ? (
            <>
              <LoaderCircle size={16} strokeWidth={1.75} className="animate-spin" aria-hidden="true" />
              Checking access…
            </>
          ) : (
            <>
              <RefreshCw size={15} strokeWidth={1.75} aria-hidden="true" />
              Check access again
            </>
          )}
        </Button>
      </div>
    </main>
  );
}
