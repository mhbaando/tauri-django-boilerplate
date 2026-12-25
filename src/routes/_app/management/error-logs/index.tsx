import { PERMISSIONS } from "@/lib/permissions";
import { createFileRoute } from "@tanstack/react-router";

import { RequirePermission } from "@/components/permission-gate";

import { ErrorLogsPage } from "@/apps/management/error-logs/error-logs-page";

export const Route = createFileRoute("/_app/management/error-logs/")({
  component: () => (
    <RequirePermission permission={PERMISSIONS.audit.viewErrors}>
      <ErrorLogsPage />
    </RequirePermission>
  ),
});
