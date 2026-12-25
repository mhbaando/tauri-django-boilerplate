import { createFileRoute, redirect } from "@tanstack/react-router";

import { getPendingOtp } from "@/features/auth/session";
import { VerifyOtpPage } from "@/pages/verify-otp-page";

export const Route = createFileRoute("/_auth/verify-otp")({
  beforeLoad: () => {
    if (!getPendingOtp()) {
      throw redirect({ to: "/login" });
    }
  },
  component: VerifyOtpPage,
});
