import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";

import { getSessionStatus } from "@/apps/auth/api";
import { clearSession, hasSession } from "@/apps/auth/session";
import { AppLayout } from "@/layouts/app-layout";
import { ApiError } from "@/lib/api-client";
import { isTauriRuntime } from "@/lib/tauri-command";

export const Route = createFileRoute("/_app")({
  beforeLoad: async () => {
    if (!hasSession()) {
      throw redirect({ to: "/login" });
    }

    if (!isTauriRuntime()) return;

    try {
      const status = await getSessionStatus();
      if (!status.authenticated) {
        clearSession();
        throw redirect({ to: "/login" });
      }
    } catch (error) {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        clearSession();
        throw redirect({ to: "/login" });
      }
      // Network/storage failures keep the local UI session; private requests will
      // surface their own errors instead of silently logging the user out.
    }
  },
  component: AppLayoutRoute,
});

function AppLayoutRoute() {
  return (
    <AppLayout>
      <Outlet />
    </AppLayout>
  );
}
