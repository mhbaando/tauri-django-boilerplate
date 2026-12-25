import { UserPlus } from "lucide-react";

import { DataTable, type DataTableColumn } from "@/components/data-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { usePageTitle } from "@/hooks/use-page-title";

type UserRow = {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  phone: string;
  is_active: boolean;
};

const userColumns: DataTableColumn<UserRow>[] = [
  {
    id: "email",
    header: "Email",
    cell: (user) => <span className="font-medium text-foreground">{user.email}</span>,
  },
  {
    id: "name",
    header: "Name",
    cell: (user) => [user.first_name, user.last_name].filter(Boolean).join(" ") || "—",
  },
  {
    id: "phone",
    header: "Phone",
    cell: (user) => <span className="font-mono text-xs">{user.phone || "—"}</span>,
  },
  {
    id: "status",
    header: "Status",
    cell: (user) => (
      <Badge variant={user.is_active ? "default" : "outline"}>
        {user.is_active ? "Active" : "Inactive"}
      </Badge>
    ),
  },
];

export function UsersListPage() {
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
        <Button type="button" size="sm" className="h-9 gap-1.5 rounded-[8px]">
          <UserPlus size={15} strokeWidth={1.75} aria-hidden="true" />
          Add user
        </Button>
      </div>

      <DataTable
        caption="Users"
        columns={userColumns}
        rows={[]}
        getRowId={(user) => user.id}
        emptyTitle="User list is ready to connect"
        emptyDescription="This table will render the paginated users endpoint."
      />
    </div>
  );
}
