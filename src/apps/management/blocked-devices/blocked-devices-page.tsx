import { PERMISSIONS } from "@/lib/permissions";
import {
  Ban,
  LoaderCircle,
  Plus,
  RefreshCw,
  Trash2,
  Unlock,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";

import { DataTable, type DataTableColumn } from "@/components/data-table";
import { DateTimeCell } from "@/components/date-time-cell";
import { useConfirm } from "@/components/confirm-dialog";
import { useRealtime } from "@/apps/realtime";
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
import { usePageTitle } from "@/hooks/use-page-title";
import { ApiError } from "@/lib/api-client";
import { toastError, toastSuccess } from "@/lib/toast";

import {
  blockEntry,
  deleteBlockEntry,
  fetchBlocklist,
  unblockEntry,
  type BlockEntry,
  type BlockType,
} from "./blocklist-api";

const PAGE_SIZE = 10;

const blockTypeLabels: Record<string, string> = {
  device: "Device",
  ip: "IP address",
  user: "User",
};

const blockTypeHints: Record<BlockType, string> = {
  device: "Device UUID from the device record",
  ip: "IPv4 or IPv6 address, e.g. 192.168.1.42",
  user: "User UUID",
};

const selectClass =
  "h-9 rounded-[8px] border border-input bg-background px-2.5 text-sm text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-50";

export function BlockedDevicesPage() {
  usePageTitle("Blocked Devices");
  const confirm = useConfirm();
  const { hasPermission } = useRealtime();
  const canBlockUser = hasPermission(PERMISSIONS.security.blockUser);
  const canBlockDevice = hasPermission(PERMISSIONS.security.blockDevice);
  const canBlockIp = hasPermission(PERMISSIONS.security.blockIp);
  const canDelete = hasPermission(PERMISSIONS.security.deleteBlocklist);
  const canBlockType = (type: BlockType) =>
    type === "user" ? canBlockUser : type === "device" ? canBlockDevice : canBlockIp;
  const allowedBlockTypes: BlockType[] = (
    ["device", "ip", "user"] as BlockType[]
  ).filter(canBlockType);
  const canBlockAny = allowedBlockTypes.length > 0;

  const [entries, setEntries] = useState<BlockEntry[]>([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  const [blockTypeFilter, setBlockTypeFilter] = useState<BlockType | "">("");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"active" | "inactive" | "">("");
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);

  const [showBlockForm, setShowBlockForm] = useState(false);
  const [blockType, setBlockType] = useState<BlockType>("device");
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("manual");
  const [submitting, setSubmitting] = useState(false);
  const [actionId, setActionId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const response = await fetchBlocklist({
          page,
          page_size: PAGE_SIZE,
          block_type: blockTypeFilter || undefined,
          search: searchQuery || undefined,
          status: statusFilter || undefined,
        });
        if (!active) return;
        setEntries(response.results);
        setCount(response.count);
      } catch (error) {
        if (!active) return;
        toastError(
          "Could not load blocklist",
          error instanceof ApiError ? error.message : "Please try again.",
        );
        setEntries([]);
        setCount(0);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [page, blockTypeFilter, searchQuery, statusFilter, refreshKey]);

  const reload = () => setRefreshKey((current) => current + 1);

  const handleBlock = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting || !canBlockType(blockType)) return;
    const trimmedValue = value.trim();
    if (!trimmedValue) {
      toastError("Value required", "Enter a device ID, IP address, or user ID.");
      return;
    }

    setSubmitting(true);
    try {
      await blockEntry({
        block_type: blockType,
        value: trimmedValue,
        reason: reason.trim() || "manual",
      });
      toastSuccess("Block created", `${blockTypeLabels[blockType] ?? blockType} blocked.`);
      setValue("");
      setReason("manual");
      setShowBlockForm(false);
      if (page !== 1) {
        setPage(1);
      } else {
        reload();
      }
    } catch (error) {
      toastError(
        "Could not create block",
        error instanceof ApiError ? error.message : "Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleBlock = async (entry: BlockEntry) => {
    if (!canBlockType(entry.block_type as BlockType) || actionId) return;
    setActionId(entry.id);
    try {
      if (entry.is_active) {
        await unblockEntry(entry.id);
        toastSuccess("Entry unblocked", "Access has been restored for this entry.");
      } else {
        await blockEntry({
          block_type: entry.block_type as BlockType,
          value: entry.value,
          reason: entry.reason || "manual",
        });
        toastSuccess("Entry blocked", "This entry is blocked from the workspace again.");
      }
      reload();
    } catch (error) {
      toastError(
        entry.is_active ? "Could not unblock entry" : "Could not block entry",
        error instanceof ApiError ? error.message : "Please try again.",
      );
    } finally {
      setActionId(null);
    }
  };

  const handleDelete = async (entry: BlockEntry) => {
    if (!canDelete || actionId) return;
    const confirmed = await confirm({
      title: "Delete block record?",
      description: (
        <>
          Delete all block records for{" "}
          <span className="font-mono text-xs break-all text-foreground">{entry.value}</span>?
          This removes it and its block history from the blocklist; audit logs remain.
        </>
      ),
      confirmLabel: "Delete record",
      destructive: true,
    });
    if (!confirmed) return;

    setActionId(entry.id);
    try {
      await deleteBlockEntry(entry.id);
      toastSuccess("Block record deleted", "The entry was removed from the blocklist.");
      if (entries.length === 1 && page > 1) {
        setPage((current) => current - 1);
      } else {
        reload();
      }
    } catch (error) {
      toastError(
        "Could not delete block record",
        error instanceof ApiError ? error.message : "Please try again.",
      );
    } finally {
      setActionId(null);
    }
  };

  const allColumns: DataTableColumn<BlockEntry>[] = [
    {
      id: "block_type",
      header: "Type",
      cell: (entry) => (
        <Badge variant="outline" className="font-mono text-[10px] uppercase">
          {blockTypeLabels[entry.block_type] ?? entry.block_type}
        </Badge>
      ),
    },
    {
      id: "value",
      header: "Device / Value",
      cell: (entry) => (
        <div className="min-w-[220px] space-y-0.5 whitespace-normal">
          <div
            className="max-w-[220px] truncate font-mono text-xs text-foreground"
            title={entry.value}
          >
            {entry.value}
          </div>
          {entry.device ? (
            <>
              {entry.device.device_name && (
                <div
                  className="max-w-[220px] truncate text-xs font-medium text-foreground"
                  title={entry.device.device_name}
                >
                  {entry.device.device_name}
                </div>
              )}
              {entry.device.user_email && (
                <div className="text-[11px] text-muted-foreground">
                  {entry.device.user_email}
                </div>
              )}
            </>
          ) : (
            entry.block_type === "device" && (
              <div className="text-[11px] text-muted-foreground">No device record found</div>
            )
          )}
        </div>
      ),
    },
    {
      id: "os",
      header: "OS / Version",
      cell: (entry) =>
        entry.device ? (
          <div className="space-y-0.5 whitespace-normal">
            <div className="text-xs text-foreground">
              {[entry.device.os || entry.device.platform, entry.device.os_version]
                .filter(Boolean)
                .join(" · ") || "—"}
            </div>
            <div className="font-mono text-[10px] text-muted-foreground">
              app {entry.device.app_version || "—"}
            </div>
          </div>
        ) : (
          "—"
        ),
    },
    {
      id: "network",
      header: "IP / MAC",
      cell: (entry) =>
        entry.device ? (
          <div className="space-y-0.5 whitespace-normal">
            <div className="font-mono text-xs text-foreground">
              {entry.device.last_ip || "—"}
            </div>
            <div className="font-mono text-[10px] text-muted-foreground">
              {entry.device.mac_address || "—"}
            </div>
          </div>
        ) : (
          "—"
        ),
    },
    {
      id: "reason",
      header: "Reason",
      truncate: true,
      cell: (entry) => (
        <span title={entry.reason || undefined}>{entry.reason || "—"}</span>
      ),
    },
    {
      id: "expires_at",
      header: "Expires",
      headerClassName: "w-[90px]",
      cell: (entry) => <DateTimeCell value={entry.expires_at} placeholder="Permanent" />,
    },
    {
      id: "created_at",
      header: "Created",
      headerClassName: "w-[92px]",
      cell: (entry) => <DateTimeCell value={entry.created_at} />,
    },
    {
      id: "status",
      header: "Status",
      cell: (entry) => (
        <div className="flex flex-col items-start gap-1">
          <Badge
            variant="outline"
            className={
              entry.is_active
                ? "border-destructive/30 bg-destructive/10 text-destructive"
                : "border-primary/30 bg-primary/10 text-primary"
            }
          >
            {entry.is_active ? "Blocked" : "Unblocked"}
          </Badge>
          <span className="font-mono text-[10px] text-muted-foreground">
            {entry.block_count}× blocked
          </span>
        </div>
      ),
    },
    {
      id: "actions",
      header: "Actions",
      headerClassName: "w-[104px] text-right",
      className: "w-[104px] text-right",
      cell: (entry) => {
        const busy = actionId === entry.id;
        const actionLabel = entry.is_active ? "Unblock" : "Block";
        const canToggle = canBlockType(entry.block_type as BlockType);
        return (
          <div className="flex items-center justify-end gap-1.5">
            {canToggle && (
            <Button
              type="button"
              size="icon-sm"
              variant="outline"
              disabled={Boolean(actionId)}
              onClick={() => void handleToggleBlock(entry)}
              aria-label={`${actionLabel} ${entry.value}`}
              title={`${actionLabel} ${entry.value}`}
              className="size-8 rounded-[8px]"
            >
              {busy ? (
                <LoaderCircle size={14} strokeWidth={1.75} className="animate-spin" aria-hidden="true" />
              ) : entry.is_active ? (
                <Unlock size={14} strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Ban size={14} strokeWidth={1.75} aria-hidden="true" />
              )}
            </Button>
            )}
            {canDelete && (
            <Button
              type="button"
              size="icon-sm"
              variant="destructive"
              disabled={Boolean(actionId)}
              onClick={() => void handleDelete(entry)}
              aria-label={`Delete ${entry.value}`}
              title={`Delete ${entry.value}`}
              className="size-8 rounded-[8px]"
            >
              <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />
            </Button>
            )}
          </div>
        );
      },
    },
  ];

  const columns = allColumns.filter((column) => {
    if (column.id === "actions") return canBlockAny || canDelete;
    return true;
  });

  return (
    <div className="space-y-4">
      <div>
        <p className="font-mono text-[11px] tracking-[0.14em] text-muted-foreground uppercase">
          Management
        </p>
        <h1 className="mt-1 text-[32px] leading-tight font-semibold tracking-[-0.02em]">
          Blocked Devices
        </h1>
        <p className="mt-1 max-w-xl text-sm text-muted-foreground">
          Devices, users, and IP addresses blocked from accessing the workspace.
        </p>
      </div>

      <Dialog open={showBlockForm && canBlockType(blockType)} onOpenChange={setShowBlockForm}>
        <DialogContent className="rounded-2xl border-none p-5 ring-1 ring-border sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-semibold">
              <Ban size={17} strokeWidth={1.75} aria-hidden="true" />
              Block entry
            </DialogTitle>
            <DialogDescription>
              Block a device, IP address, or user from accessing the workspace. Device/IP blocks
              take effect immediately.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleBlock} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="block-type" className="text-xs font-medium text-foreground">
                Type
              </label>
              <select
                id="block-type"
                value={blockType}
                onChange={(event) => setBlockType(event.target.value as BlockType)}
                disabled={submitting}
                className={`${selectClass} w-full`}
              >
                {allowedBlockTypes.map((type) => (
                  <option key={type} value={type}>
                    {blockTypeLabels[type]}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="block-value" className="text-xs font-medium text-foreground">
                Value
              </label>
              <Input
                id="block-value"
                value={value}
                onChange={(event) => setValue(event.target.value)}
                placeholder={blockType === "ip" ? "192.168.1.42" : "UUID"}
                disabled={submitting}
                autoFocus
                className="h-10 rounded-[8px] bg-background text-sm"
              />
              <p className="text-[11px] text-muted-foreground">{blockTypeHints[blockType]}</p>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="block-reason" className="text-xs font-medium text-foreground">
                Reason
              </label>
              <Input
                id="block-reason"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="manual"
                disabled={submitting}
                className="h-10 rounded-[8px] bg-background text-sm"
              />
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowBlockForm(false)}
                disabled={submitting}
                className="h-9 rounded-[8px] text-xs"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submitting}
                className="h-9 rounded-[8px] text-xs font-semibold"
              >
                {submitting ? (
                  <LoaderCircle size={14} strokeWidth={1.75} className="animate-spin" aria-hidden="true" />
                ) : null}
                Block entry
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <DataTable
        caption="Blocked devices and entries"
        columns={columns}
        rows={entries}
        getRowId={(entry) => entry.id}
        loading={loading}
        loadingRows={5}
        emptyTitle="No block records"
        emptyDescription="Devices, IPs, and users blocked from access will appear here."
        emptyIcon={<Ban size={20} strokeWidth={1.75} aria-hidden="true" />}
        search={{
          fields: ["value", "reason", "block_type"],
          placeholder: "Search blocked entries…",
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
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value as "active" | "inactive" | "");
                setPage(1);
              }}
              className={selectClass}
            >
              <option value="">All statuses</option>
              <option value="active">Blocked</option>
              <option value="inactive">Unblocked</option>
            </select>
            <select
              aria-label="Filter by block type"
              value={blockTypeFilter}
              onChange={(event) => {
                setBlockTypeFilter(event.target.value as BlockType | "");
                setPage(1);
              }}
              className={selectClass}
            >
              <option value="">All types</option>
              <option value="device">Devices</option>
              <option value="ip">IP addresses</option>
              <option value="user">Users</option>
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
              {canBlockAny && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    if (!canBlockAny) return;
                    if (!canBlockType(blockType)) {
                      setBlockType(allowedBlockTypes[0]);
                    }
                    setShowBlockForm(true);
                  }}
                  className="h-9 gap-1.5 rounded-[8px]"
                >
                  <Plus size={14} strokeWidth={1.75} aria-hidden="true" />
                  Block entry
                </Button>
              )}
            </div>
          </>
        }
      />
    </div>
  );
}
