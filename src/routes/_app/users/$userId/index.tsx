import { createFileRoute } from "@tanstack/react-router";

import { UsersProfilePage } from "@/apps/users/profile/users-profile-page";

export const Route = createFileRoute("/_app/users/$userId/")({
  component: UserProfileRoute,
});

function UserProfileRoute() {
  const { userId } = Route.useParams();
  return <UsersProfilePage userId={userId} />;
}
