import { Outlet, createFileRoute } from "@tanstack/react-router";

import { AuthLayout } from "@/apps/auth/components/auth-layout";

export const Route = createFileRoute("/_auth")({
  component: AuthLayoutRoute,
});

function AuthLayoutRoute() {
  return (
    <AuthLayout>
      <Outlet />
    </AuthLayout>
  );
}
