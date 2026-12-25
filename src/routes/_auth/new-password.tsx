import { createFileRoute, redirect } from "@tanstack/react-router";

import {
  getPendingPasswordResetEmail,
  isPasswordResetVerified,
} from "@/apps/auth/session";
import { NewPasswordPage } from "@/apps/auth/pages/new-password-page";

export const Route = createFileRoute("/_auth/new-password")({
  beforeLoad: () => {
    if (!getPendingPasswordResetEmail()) {
      throw redirect({ to: "/forgot-password" });
    }
    if (!isPasswordResetVerified()) {
      throw redirect({ to: "/reset-password" });
    }
  },
  component: NewPasswordPage,
});
