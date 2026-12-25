import { PERMISSIONS } from "@/lib/permissions";
import { createFileRoute } from "@tanstack/react-router";

import { RequirePermission } from "@/components/permission-gate";

import { UsersPermissionsPage } from "@/apps/users/permissions/users-permissions-page";

export const Route = createFileRoute("/_app/users/permissions/")({
  component: () => (
    <RequirePermission permission={PERMISSIONS.permissions.viewGroup}>
      <UsersPermissionsPage />
    </RequirePermission>
  ),
});
