import { PERMISSIONS } from "@/lib/permissions";
import { createFileRoute } from "@tanstack/react-router";

import { RequirePermission } from "@/components/permission-gate";
import { UsersProfilePage } from "@/apps/users/profile/users-profile-page";

export const Route = createFileRoute("/_app/users/$userId/")({
  component: UserProfileRoute,
});

function UserProfileRoute() {
  const { userId } = Route.useParams();
  return (
    <RequirePermission permission={PERMISSIONS.users.view}>
      <UsersProfilePage userId={userId} />
    </RequirePermission>
  );
}
