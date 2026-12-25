import { createFileRoute } from "@tanstack/react-router";

import { UsersPermissionsPage } from "@/apps/users/permissions/users-permissions-page";

export const Route = createFileRoute("/_app/users/permissions/")({
  component: UsersPermissionsPage,
});
