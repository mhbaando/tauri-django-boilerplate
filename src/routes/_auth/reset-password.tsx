import { createFileRoute, redirect } from "@tanstack/react-router";

import { getPendingPasswordResetEmail } from "@/apps/auth/session";
import { ResetPasswordPage } from "@/apps/auth/pages/reset-password-page";

export const Route = createFileRoute("/_auth/reset-password")({
  beforeLoad: () => {
    if (!getPendingPasswordResetEmail()) {
      throw redirect({ to: "/forgot-password" });
    }
  },
  component: ResetPasswordPage,
});
