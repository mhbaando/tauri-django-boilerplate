import {
  Ban,
  Laptop,
  LoaderCircle,
  RefreshCw,
  Smartphone,
  Tablet,
  Unlock,
} from "lucide-react";
import { useEffect, useState } from "react";

import { useConfirm } from "@/components/confirm-dialog";
import { DataTable, type DataTableColumn } from "@/components/data-table";
import { DateTimeCell } from "@/components/date-time-cell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api-client";
import { toastError, toastSuccess } from "@/lib/toast";

import {
  blockUserSession,
  fetchUserSessions,
  unblockUserSession,
  type UserSession,
} from "../list/users-api";

const PAGE_SIZE = 6;

const selectClass =
  "h-9 rounded-[8px] border border-input bg-background px-2.5 text-sm text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-50";

function DeviceIcon({ session }: { session: UserSession }) {
  const fingerprint = `${session.platform} ${session.os} ${session.device_name}`.toLowerCase();
  if (fingerprint.includes("tablet") || fingerprint.includes("ipad")) {
    return <Tablet size={16} strokeWidth={1.75} aria-hidden="true" />;
  }
  if (
    fingerprint.includes("phone") ||
    fingerprint.includes("android") ||
    fingerprint.includes("ios") ||
    fingerprint.includes("iphone")
  ) {
    return <Smartphone size={16} strokeWidth={1.75} aria-hidden="true" />;
  }
  return <Laptop size={16} strokeWidth={1.75} aria-hidden="true" />;
}

function sessionStatusBadge(session: UserSession) {
  if (session.status === "active") {
    return (
      <Badge
        variant="outline"
        className="border-primary/30 bg-primary/10 text-primary"
      >
        Active
      </Badge>
    );
  }
  if (session.status === "blocked") {
    return (
      <Badge
        variant="outline"
        className="border-destructive/30 bg-destructive/10 text-destructive"
      >
        Blocked
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="border-border bg-muted text-muted-foreground">
      Inactive
    </Badge>
  );
}

export function ProfileSessions({
  userId,
  onChanged,
  canManage = true,
}: {
  userId: string;
  onChanged?: () => void;
  canManage?: boolean;
}) {
  const confirm = useConfirm();
  const [sessions, setSessions] = useState<UserSession[]>([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"" | "active" | "inactive" | "current">("");
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const [actionId, setActionId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const response = await fetchUserSessions({
          id: userId,
          page,
          page_size: PAGE_SIZE,
          search: searchQuery || undefined,
          status: statusFilter || undefined,
        });
        if (!active) return;
        setSessions(response.results);
        setCount(response.count);
      } catch (error) {
        if (!active) return;
        toastError(
          "Could not load sessions",
          error instanceof ApiError ? error.message : "Please try again.",
        );
        setSessions([]);
        setCount(0);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [userId, page, searchQuery, statusFilter, refreshKey]);

  const reload = () => setRefreshKey((current) => current + 1);

  const handleBlock = async (session: UserSession) => {
    if (actionId) return;
    const confirmed = await confirm({
      title: "Block session?",
      description: (
        <>
          Block{" "}
          <span className="font-medium break-all text-foreground">
            {session.device_name || session.device_id}
          </span>
          ? Access from this device is denied immediately and live connections are
          disconnected.
        </>
      ),
      confirmLabel: "Block session",
      destructive: true,
      confirmationText: "BLOCK",
    });
    if (!confirmed) return;
    setActionId(session.id);
    try {
      await blockUserSession(userId, session.id);
      toastSuccess(
        "Session blocked",
        "The device can no longer access this account until it is unblocked.",
      );
      reload();
      onChanged?.();
    } catch (error) {
      toastError(
        "Could not block session",
        error instanceof ApiError ? error.message : "Please try again.",
      );
    } finally {
      setActionId(null);
    }
  };

  const handleUnblock = async (session: UserSession) => {
    if (actionId) return;
    setActionId(session.id);
    try {
      await unblockUserSession(userId, session.id);
      toastSuccess("Session unblocked", "The device can access this account again.");
      reload();
      onChanged?.();
    } catch (error) {
      toastError(
        "Could not unblock session",
        error instanceof ApiError ? error.message : "Please try again.",
      );
    } finally {
      setActionId(null);
    }
  };

  const allColumns: DataTableColumn<UserSession>[] = [
    {
      id: "session",
      header: "Session / Device",
      headerClassName: "w-[32%]",
      cell: (session) => (
        <div className="flex min-w-0 items-center gap-2.5 whitespace-normal">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-[8px] border border-border bg-muted text-muted-foreground">
            <DeviceIcon session={session} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-1.5">
              <span
                className="truncate text-xs font-medium text-foreground"
                title={session.device_name || session.device_id}
              >
                {session.device_name || "Unnamed device"}
              </span>
              {session.is_current && (
                <Badge
                  variant="outline"
                  className="shrink-0 border-accent/60 bg-accent/15 px-1.5 text-[9px] text-foreground"
                >
                  Current
                </Badge>
              )}
            </div>
            <div
              className="truncate font-mono text-[10px] text-muted-foreground"
              title={session.device_id}
            >
              {session.device_id}
            </div>
          </div>
        </div>
      ),
    },
    {
      id: "status",
      header: "Status",
      headerClassName: "w-[12%]",
      cell: (session) => (
        <div className="flex min-w-0 flex-col items-start gap-1 whitespace-normal">
          {sessionStatusBadge(session)}
          {session.status === "blocked" && (
            <span
              className="max-w-full truncate text-[10px] text-muted-foreground"
              title={session.block_reason || "Blocked"}
            >
              {session.block_reason || "Blocked"}
            </span>
          )}
          {session.is_deleted && (
            <span className="text-[10px] text-muted-foreground">Revoked</span>
          )}
        </div>
      ),
    },
    {
      id: "system",
      header: "OS / App",
      headerClassName: "w-[18%]",
      cell: (session) => (
        <div className="min-w-0 space-y-0.5 whitespace-normal">
          <div
            className="truncate text-xs text-foreground"
            title={[session.os, session.os_version].filter(Boolean).join(" · ")}
          >
            {session.os || session.platform || "Unknown OS"}
            {session.os_version ? ` · ${session.os_version}` : ""}
          </div>
          <div className="truncate font-mono text-[10px] text-muted-foreground">
            App {session.app_version || "—"}
          </div>
        </div>
      ),
    },
    {
      id: "network",
      header: "Network",
      headerClassName: "w-[18%]",
      cell: (session) => (
        <div className="min-w-0 space-y-0.5 whitespace-normal">
          <div className="truncate font-mono text-xs text-foreground">
            {session.last_ip || "—"}
          </div>
          <div
            className="truncate font-mono text-[10px] text-muted-foreground"
            title={session.mac_address || undefined}
          >
            {session.mac_address || "No MAC"}
          </div>
        </div>
      ),
    },
    {
      id: "last_used",
      header: "Last used",
      headerClassName: "w-[96px]",
      cell: (session) => <DateTimeCell value={session.last_used_at} />,
    },
    {
      id: "actions",
      header: "Actions",
      headerClassName: "w-[72px] text-right",
      className: "w-[72px] text-right",
      cell: (session) => {
        const busy = actionId === session.id;
        return (
          <div className="flex justify-end">
            {session.is_blocked ? (
              <Button
                type="button"
                size="icon-sm"
                variant="outline"
                disabled={Boolean(actionId)}
                onClick={() => void handleUnblock(session)}
                aria-label={`Unblock session ${session.device_name || session.device_id}`}
                title="Unblock session"
                className="size-8 rounded-[8px] text-primary hover:text-primary"
              >
                {busy ? (
                  <LoaderCircle
                    size={14}
                    strokeWidth={1.75}
                    className="animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Unlock size={14} strokeWidth={1.75} aria-hidden="true" />
                )}
              </Button>
            ) : (
              <Button
                type="button"
                size="icon-sm"
                variant="outline"
                disabled={Boolean(actionId) || session.is_deleted}
                onClick={() => void handleBlock(session)}
                aria-label={`Block session ${session.device_name || session.device_id}`}
                title="Block session"
                className="size-8 rounded-[8px] text-destructive hover:text-destructive"
              >
                {busy ? (
                  <LoaderCircle
                    size={14}
                    strokeWidth={1.75}
                    className="animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Ban size={14} strokeWidth={1.75} aria-hidden="true" />
                )}
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  const columns = canManage
    ? allColumns
    : allColumns.filter((column) => column.id !== "actions");

  return (
    <DataTable
      caption="User sessions and devices"
      fixedLayout
      columns={columns}
      rows={sessions}
      getRowId={(session) => session.id}
      loading={loading}
      loadingRows={4}
      emptyTitle="No sessions found"
      emptyDescription="Trusted devices and previous sessions will appear here after the user signs in."
      emptyIcon={<Laptop size={20} strokeWidth={1.75} aria-hidden="true" />}
      search={{
        fields: ["device_name", "device_id", "os", "mac_address", "last_ip"],
        placeholder: "Search sessions…",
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
        <>
          <select
            aria-label="Filter sessions by status"
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(
                event.target.value as "" | "active" | "inactive" | "current",
              );
              setPage(1);
            }}
            className={selectClass}
          >
            <option value="">All sessions</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive / blocked</option>
            <option value="current">Current session</option>
          </select>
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
          </div>
        </>
      }
    />
  );
}
