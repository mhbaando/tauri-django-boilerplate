import { createFileRoute } from "@tanstack/react-router";

import { UsersListPage } from "@/apps/users/list/users-list-page";

export const Route = createFileRoute("/_app/users/list/")({
  component: UsersListPage,
});
