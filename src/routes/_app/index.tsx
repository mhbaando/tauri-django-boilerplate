import { createFileRoute } from "@tanstack/react-router";

import { DashboardPage } from "@/apps/dashboard/dashboard-page";

export const Route = createFileRoute("/_app/")({
  component: DashboardPage,
});
