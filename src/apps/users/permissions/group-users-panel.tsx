import {
  LoaderCircle,
  Phone,
  Plus,
  RefreshCw,
  Search,
  UserMinus,
  UserPlus,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";

import { useConfirm } from "@/components/confirm-dialog";
import { DataTable, type DataTableColumn } from "@/components/data-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api-client";
import { toastError, toastSuccess } from "@/lib/toast";

import {
  fetchUsers,
  type UserRecord,
} from "../list/users-api";
import {
  addUserToPermissionGroup,
  fetchPermissionGroupMembers,
  removeUserFromPermissionGroup,
  type PermissionGroup,
} from "./permissions-api";

const PAGE_SIZE = 8;

function userInitials(user: Pick<UserRecord, "first_name" | "last_name" | "email">): string {
  const name = `${user.first_name ?? ""} ${user.last_name ?? ""}`.trim();
  if (name) {
    return name
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase();
  }
  return user.email.slice(0, 2).toUpperCase();
}

export function GroupUsersPanel({
  group,
  onChanged,
  canManage = true,
  canAddUser = true,
}: {
  group: PermissionGroup;
  onChanged: () => void | Promise<void>;
  canManage?: boolean;
  canAddUser?: boolean;
}) {
  const confirm = useConfirm();
  const [members, setMembers] = useState<UserRecord[]>([]);
  const [count, setCount] = useState(group.user_count);
  const [page, setPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [userSearch, setUserSearch] = useState("");
  const [candidates, setCandidates] = useState<UserRecord[]>([]);
  const [candidatesLoading, setCandidatesLoading] = useState(false);
  const [addingId, setAddingId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const response = await fetchPermissionGroupMembers({
          id: group.id,
          page,
          page_size: PAGE_SIZE,
          search: searchQuery || undefined,
        });
        if (!active) return;
        setMembers(response.results);
        setCount(response.count);
      } catch (error) {
        if (!active) return;
        toastError(
          "Could not load group members",
          error instanceof ApiError ? error.message : "Please try again.",
        );
        setMembers([]);
        setCount(0);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [group.id, page, searchQuery, refreshKey]);

  useEffect(() => {
    if (!addOpen) return;
    let active = true;
    const timer = window.setTimeout(() => {
      const load = async () => {
        setCandidatesLoading(true);
        try {
          const [usersResponse, membersResponse] = await Promise.all([
            fetchUsers({
              page: 1,
              page_size: 50,
              search: userSearch || undefined,
              is_active: "true",
            }),
            fetchPermissionGroupMembers({ id: group.id, page: 1, page_size: 100 }),
          ]);
          if (!active) return;
          const existing = new Set(membersResponse.results.map((member) => member.id));
          setCandidates(
            usersResponse.results.filter((candidate) => !existing.has(candidate.id)),
          );
        } catch (error) {
          if (!active) return;
          toastError(
            "Could not load users",
            error instanceof ApiError ? error.message : "Please try again.",
          );
          setCandidates([]);
        } finally {
          if (active) setCandidatesLoading(false);
        }
      };
      void load();
    }, 200);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [addOpen, group.id, userSearch]);

  const reload = () => setRefreshKey((current) => current + 1);

  const handleRemove = async (member: UserRecord) => {
    if (!canManage || removingId) return;
    const confirmed = await confirm({
      title: "Remove user from group?",
      description: (
        <>
          Remove{" "}
          <span className="font-medium break-all text-foreground">{member.email}</span> from{" "}
          <span className="font-medium text-foreground">{group.name}</span>? They lose this
          group&apos;s permissions immediately.
        </>
      ),
      confirmLabel: "Remove user",
      destructive: true,
    });
    if (!confirmed) return;

    setRemovingId(member.id);
    try {
      await removeUserFromPermissionGroup(group.id, member.id);
      toastSuccess("User removed", `${member.email} was removed from ${group.name}.`);
      if (members.length === 1 && page > 1) {
        setPage((current) => current - 1);
      } else {
        reload();
      }
      await onChanged();
    } catch (error) {
      toastError(
        "Could not remove user",
        error instanceof ApiError ? error.message : "Please try again.",
      );
    } finally {
      setRemovingId(null);
    }
  };

  const handleAdd = async (candidate: UserRecord) => {
    if (!canAddUser || addingId) return;
    setAddingId(candidate.id);
    try {
      await addUserToPermissionGroup(group.id, candidate.id);
      toastSuccess("User added", `${candidate.email} joined ${group.name}.`);
      setAddOpen(false);
      setUserSearch("");
      setCandidates([]);
      reload();
      await onChanged();
    } catch (error) {
      toastError(
        "Could not add user",
        error instanceof ApiError ? error.message : "Please try again.",
      );
    } finally {
      setAddingId(null);
    }
  };

  const allColumns: DataTableColumn<UserRecord>[] = [
    {
      id: "user",
      header: "Member",
      headerClassName: "w-[64%]",
      cell: (member) => (
        <div className="flex min-w-0 items-center gap-2 whitespace-normal">
          <span className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-muted font-mono text-[10px] text-muted-foreground">
            {member.photo ? (
              <img src={member.photo} alt="" className="size-full object-cover" />
            ) : (
              userInitials(member)
            )}
          </span>
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="truncate text-xs font-medium text-foreground" title={member.email}>
              {member.email}
            </div>
            <div className="flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
              <span className="truncate" title={member.full_name || undefined}>
                {member.full_name || "—"}
              </span>
              <span aria-hidden="true" className="text-muted-foreground/40">
                |
              </span>
              <span className="inline-flex min-w-0 items-center gap-1">
                <Phone size={11} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
                <span className="truncate font-mono text-[10px]">
                  {member.phone || "—"}
                </span>
              </span>
            </div>
          </div>
        </div>
      ),
    },
    {
      id: "status",
      header: "Status",
      headerClassName: "w-[96px]",
      cell: (member) => (
        <Badge
          variant="outline"
          className={
            member.is_active
              ? "border-primary/30 bg-primary/10 text-primary"
              : "border-destructive/30 bg-destructive/10 text-destructive"
          }
        >
          {member.is_active ? "Active" : "Blocked"}
        </Badge>
      ),
    },
    {
      id: "actions",
      header: "Actions",
      headerClassName: "w-[72px] text-right",
      className: "w-[72px] text-right",
      cell: (member) => (
        <div className="flex justify-end">
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            disabled={Boolean(removingId)}
            onClick={() => void handleRemove(member)}
            aria-label={`Remove ${member.email} from group`}
            title="Remove from group"
            className="size-8 rounded-[8px] text-destructive hover:text-destructive"
          >
            {removingId === member.id ? (
              <LoaderCircle
                size={14}
                strokeWidth={1.75}
                className="animate-spin"
                aria-hidden="true"
              />
            ) : (
              <UserMinus size={14} strokeWidth={1.75} aria-hidden="true" />
            )}
          </Button>
        </div>
      ),
    },
  ];

  const columns = canManage
    ? allColumns
    : allColumns.filter((column) => column.id !== "actions");

  return (
    <>
      <DataTable
        caption={`Members of ${group.name}`}
        fixedLayout
        columns={columns}
        rows={members}
        getRowId={(member) => member.id}
        loading={loading}
        loadingRows={4}
        emptyTitle="No members yet"
        emptyDescription={`Add users to ${group.name} so they inherit its permissions.`}
        emptyIcon={<Users size={20} strokeWidth={1.75} aria-hidden="true" />}
        search={{
          fields: ["email", "first_name", "last_name", "phone"],
          placeholder: "Search members…",
          value: searchQuery,
          onValueChange: (next) => {
            setSearchQuery(next);
            setPage(1);
          },
        }}
        pagination={{
          page,
          pageSize: PAGE_SIZE,
          totalItems: count,
          onPageChange: setPage,
        }}
        toolbar={
          <div className="ml-auto flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={reload}
              disabled={loading}
              className="h-9 gap-1.5 rounded-[8px]"
            >
              <RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />
              Refresh
            </Button>
            {canAddUser && (
              <Button
                type="button"
                size="sm"
                onClick={() => setAddOpen(true)}
                className="h-9 gap-1.5 rounded-[8px]"
              >
                <UserPlus size={14} strokeWidth={1.75} aria-hidden="true" />
                Add user
              </Button>
            )}
          </div>
        }
      />

      {canAddUser && (
      <Dialog
        open={addOpen}
        onOpenChange={(open) => {
          setAddOpen(open);
          if (!open) {
            setUserSearch("");
            setCandidates([]);
          }
        }}
      >
        <DialogContent className="rounded-2xl border-none p-5 ring-1 ring-border sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-semibold">
              <UserPlus size={17} strokeWidth={1.75} aria-hidden="true" />
              Add user to group
            </DialogTitle>
            <DialogDescription>
              Add an active user to <span className="font-medium text-foreground">{group.name}</span>.
              They inherit the group&apos;s permissions immediately.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="relative">
              <Search
                size={15}
                strokeWidth={1.75}
                className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={userSearch}
                onChange={(event) => setUserSearch(event.target.value)}
                placeholder="Search users by email, name, or phone…"
                aria-label="Search users to add"
                className="h-9 rounded-[8px] bg-background pr-3 pl-8 text-sm"
              />
            </div>

            <div className="max-h-72 space-y-1 overflow-y-auto rounded-[10px] border border-border bg-background/40 p-1.5">
              {candidatesLoading ? (
                Array.from({ length: 3 }).map((_, index) => (
                  <div key={index} className="flex items-center gap-2.5 p-2">
                    <Skeleton className="size-8 rounded-full" />
                    <div className="flex-1 space-y-1.5">
                      <Skeleton className="h-3 w-1/2" />
                      <Skeleton className="h-2.5 w-1/3" />
                    </div>
                    <Skeleton className="h-7 w-14 rounded-[8px]" />
                  </div>
                ))
              ) : candidates.length === 0 ? (
                <div className="flex flex-col items-center gap-1 px-4 py-8 text-center">
                  <span className="flex size-9 items-center justify-center rounded-[10px] border border-border bg-muted text-muted-foreground">
                    <Users size={17} strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <p className="text-xs font-medium text-foreground">No users to add</p>
                  <p className="text-[11px] text-muted-foreground">
                    All matching active users are already members or none match your search.
                  </p>
                </div>
              ) : (
                candidates.map((candidate) => (
                  <div
                    key={candidate.id}
                    className="flex items-center gap-2.5 rounded-[8px] px-2 py-1.5 transition-colors hover:bg-muted/50"
                  >
                    <span className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-muted font-mono text-[10px] text-muted-foreground">
                      {candidate.photo ? (
                        <img
                          src={candidate.photo}
                          alt=""
                          className="size-full object-cover"
                        />
                      ) : (
                        userInitials(candidate)
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-medium text-foreground">
                        {candidate.email}
                      </div>
                      <div className="truncate text-[11px] text-muted-foreground">
                        {candidate.full_name || "—"}
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={Boolean(addingId)}
                      onClick={() => void handleAdd(candidate)}
                      className="h-7 shrink-0 gap-1 rounded-[8px] px-2 text-[11px]"
                    >
                      {addingId === candidate.id ? (
                        <LoaderCircle
                          size={12}
                          strokeWidth={1.75}
                          className="animate-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <Plus size={12} strokeWidth={1.75} aria-hidden="true" />
                      )}
                      Add
                    </Button>
                  </div>
                ))
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
      )}
    </>
  );
}
