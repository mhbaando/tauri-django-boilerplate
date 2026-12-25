import { PERMISSIONS } from "@/lib/permissions";
import { createFileRoute } from "@tanstack/react-router";

import { RequirePermission } from "@/components/permission-gate";

import { AuditLogsPage } from "@/apps/management/audit-logs/audit-logs-page";

export const Route = createFileRoute("/_app/management/audit-logs/")({
  component: () => (
    <RequirePermission permission={PERMISSIONS.audit.viewLogs}>
      <AuditLogsPage />
    </RequirePermission>
  ),
});
