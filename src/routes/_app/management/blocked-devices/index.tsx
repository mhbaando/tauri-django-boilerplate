import { PERMISSIONS } from "@/lib/permissions";
import { createFileRoute } from "@tanstack/react-router";

import { RequirePermission } from "@/components/permission-gate";

import { BlockedDevicesPage } from "@/apps/management/blocked-devices/blocked-devices-page";

export const Route = createFileRoute("/_app/management/blocked-devices/")({
  component: () => (
    <RequirePermission permission={PERMISSIONS.security.viewBlocklist}>
      <BlockedDevicesPage />
    </RequirePermission>
  ),
});
