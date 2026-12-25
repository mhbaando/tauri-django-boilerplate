import { createFileRoute } from "@tanstack/react-router";

import { AuditLogsPage } from "@/apps/management/audit-logs/audit-logs-page";

export const Route = createFileRoute("/_app/management/audit-logs/")({
  component: AuditLogsPage,
});
