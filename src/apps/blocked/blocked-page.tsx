import { useNavigate } from "@tanstack/react-router";
import { LoaderCircle, RefreshCw, ShieldAlert } from "lucide-react";
import { useEffect, useState } from "react";

import { bootstrapSession, type BootStatus } from "@/apps/auth/api";
import { hasSession } from "@/apps/auth/session";
import { Button } from "@/components/ui/button";
import { usePageTitle } from "@/hooks/use-page-title";
import { ApiError } from "@/lib/api-client";
import { toastError } from "@/lib/toast";

function routeForStatus(status: BootStatus): string | null {
  if (status === "blocked") return null;
  if (status === "authenticated") return hasSession() ? "/" : "/login";
  return "/login";
}

export function BlockedPage() {
  usePageTitle("Access blocked");
  const navigate = useNavigate();
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    let active = true;

    const backgroundCheck = async () => {
      try {
        const result = await bootstrapSession();
        if (!active) return;
        const target = routeForStatus(result.status);
        if (target) void navigate({ to: target, replace: true });
      } catch {
        // Stay on the blocked screen while the server is unreachable.
      }
    };

    const interval = window.setInterval(() => {
      void backgroundCheck();
    }, 15000);
    const onFocus = () => {
      void backgroundCheck();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") void backgroundCheck();
    };

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [navigate]);

  const handleRetry = async () => {
    if (checking) return;
    setChecking(true);
    try {
      const result = await bootstrapSession();
      const target = routeForStatus(result.status);
      if (target) {
        void navigate({ to: target, replace: true });
        return;
      }
      toastError("Access still blocked", "This device is still blocked from accessing the server.");
    } catch (error) {
      toastError(
        "Check failed",
        error instanceof ApiError ? error.message : "Could not reach the backend.",
      );
    } finally {
      setChecking(false);
    }
  };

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

        <div className="mt-6 rounded-[12px] border border-border bg-card p-4">
          <p className="text-xs leading-relaxed text-muted-foreground">
            Access is checked automatically every 15 seconds and whenever the app regains
            focus. You will be taken to sign in or your dashboard as soon as access is restored.
          </p>
          <Button
            type="button"
            onClick={() => void handleRetry()}
            disabled={checking}
            aria-busy={checking}
            className="mt-4 h-10 w-full rounded-[8px] text-sm font-semibold"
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
      </div>
    </main>
  );
}
