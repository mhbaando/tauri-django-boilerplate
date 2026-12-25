import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";

import { hasSession } from "@/features/auth/session";
import { AppLayout } from "@/layouts/app-layout";

export const Route = createFileRoute("/_app")({
  beforeLoad: () => {
    if (!hasSession()) {
      throw redirect({ to: "/login" });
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
