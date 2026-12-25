import { createFileRoute, redirect } from "@tanstack/react-router";

import { getPendingOtp } from "@/apps/auth/session";
import { VerifyOtpPage } from "@/apps/auth/pages/verify-otp-page";

export const Route = createFileRoute("/_auth/verify-otp")({
  beforeLoad: () => {
    if (!getPendingOtp()) {
      throw redirect({ to: "/login" });
    }
  },
  component: VerifyOtpPage,
});
