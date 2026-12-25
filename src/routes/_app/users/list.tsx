import { createFileRoute } from "@tanstack/react-router";

import { UsersPage } from "@/apps/users/users-page";

export const Route = createFileRoute("/_app/users/list")({
  component: UsersPage,
});
