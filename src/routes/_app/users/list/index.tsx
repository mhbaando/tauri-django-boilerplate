import { PERMISSIONS } from "@/lib/permissions";
import { createFileRoute } from "@tanstack/react-router";

import { RequirePermission } from "@/components/permission-gate";

import { UsersListPage } from "@/apps/users/list/users-list-page";

export const Route = createFileRoute("/_app/users/list/")({
  component: () => (
    <RequirePermission permission={PERMISSIONS.users.view}>
      <UsersListPage />
    </RequirePermission>
  ),
});
