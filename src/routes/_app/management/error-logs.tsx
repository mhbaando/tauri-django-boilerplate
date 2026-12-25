import { createFileRoute } from "@tanstack/react-router";

import { ErrorLogsPage } from "@/apps/management/error-logs-page";

export const Route = createFileRoute("/_app/management/error-logs")({
  component: ErrorLogsPage,
});
