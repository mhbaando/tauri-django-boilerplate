import { UserPlus, Users } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { usePageTitle } from "@/hooks/use-page-title";

export function UsersPage() {
  usePageTitle("Users");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-[11px] tracking-[0.14em] text-muted-foreground uppercase">
            Workspace
          </p>
          <h1 className="mt-1 text-[32px] leading-tight font-semibold tracking-[-0.02em]">
            Users
          </h1>
          <p className="mt-1 max-w-xl text-sm text-muted-foreground">
            User accounts and workspace membership.
          </p>
        </div>
        <Button type="button" size="sm" className="h-9 rounded-[8px] gap-1.5">
          <UserPlus size={15} strokeWidth={1.75} aria-hidden="true" />
          Add user
        </Button>
      </div>

      <Card className="rounded-[8px]">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base font-semibold">
            <Users size={17} strokeWidth={1.75} aria-hidden="true" />
            User list
          </CardTitle>
          <CardDescription>
            User list view is ready to connect to the users API.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="rounded-lg border border-dashed border-border bg-background/50 px-4 py-10 text-center">
            <p className="text-sm font-medium text-foreground">No user list wired yet</p>
            <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">
              This route is in place under the sidebar menu. Connect it to the paginated users
              endpoint next.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
