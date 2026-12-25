import { createFileRoute } from "@tanstack/react-router";

import { PermissionsPage } from "@/apps/permissions/permissions-page";

export const Route = createFileRoute("/_app/permissions/")({
  component: PermissionsPage,
});
