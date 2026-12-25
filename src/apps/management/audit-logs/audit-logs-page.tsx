import { Eye, RefreshCw, ScrollText } from "lucide-react";
import { useEffect, useState } from "react";

import { DataTable, type DataTableColumn } from "@/components/data-table";
import { DateTimeCell } from "@/components/date-time-cell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { usePageTitle } from "@/hooks/use-page-title";
import { ApiError } from "@/lib/api-client";
import { toastError } from "@/lib/toast";

import { fetchAuditLogs, type AuditLog } from "./audit-api";

const PAGE_SIZE = 10;

const selectClass =
  "h-9 rounded-[8px] border border-input bg-background px-2.5 text-sm text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-50";

function formatDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function outcomeBadgeClass(outcome: string): string {
  if (outcome === "success") return "border-primary/30 bg-primary/10 text-primary";
  if (outcome === "denied") return "border-accent/50 bg-accent/15 text-foreground";
  return "border-destructive/30 bg-destructive/10 text-destructive";
}

function statusBadgeClass(statusCode: number | null): string {
  if (statusCode === null) return "border-border bg-muted text-muted-foreground";
  if (statusCode < 300) return "border-primary/30 bg-primary/10 text-primary";
  if (statusCode < 500) return "border-accent/50 bg-accent/15 text-foreground";
  return "border-destructive/30 bg-destructive/10 text-destructive";
}

function DetailRow({ label, value }: { label: string; value: string | number | null | undefined }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-border/60 py-2 last:border-0">
      <span className="shrink-0 text-xs text-muted-foreground">{label}</span>
      <span className="min-w-0 text-right font-mono text-xs break-all text-foreground">
        {value === null || value === undefined || value === "" ? "—" : value}
      </span>
    </div>
  );
}

function prettyJson(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "object" && Object.keys(value as object).length === 0) return "";
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export function AuditLogsPage() {
  usePageTitle("Audit Logs");

  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState("");
  const [outcomeFilter, setOutcomeFilter] = useState("");
  const [methodFilter, setMethodFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const [selectedLog, setSelectedLog] = useState<AuditLog | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const response = await fetchAuditLogs({
          page,
          page_size: PAGE_SIZE,
          search: searchQuery || undefined,
          outcome: outcomeFilter || undefined,
          method: methodFilter || undefined,
        });
        if (!active) return;
        setLogs(response.results);
        setCount(response.count);
      } catch (error) {
        if (!active) return;
        toastError(
          "Could not load audit logs",
          error instanceof ApiError ? error.message : "Please try again.",
        );
        setLogs([]);
        setCount(0);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [page, searchQuery, outcomeFilter, methodFilter, refreshKey]);

  const reload = () => setRefreshKey((current) => current + 1);

  const columns: DataTableColumn<AuditLog>[] = [
    {
      id: "action",
      header: "Action / Outcome",
      headerClassName: "w-[16%]",
      cell: (log) => (
        <div className="min-w-[170px] space-y-1 whitespace-normal">
          <div
            className="max-w-[220px] truncate font-mono text-xs text-foreground"
            title={log.action}
          >
            {log.action}
          </div>
          <Badge variant="outline" className={`text-[10px] ${outcomeBadgeClass(log.outcome)}`}>
            {log.outcome}
          </Badge>
        </div>
      ),
    },
    {
      id: "actor",
      header: "Actor / Device",
      headerClassName: "w-[15%]",
      cell: (log) => (
        <div className="min-w-[180px] space-y-0.5 whitespace-normal">
          <div className="text-xs text-foreground">{log.actor_email || "Anonymous"}</div>
          {log.device_id ? (
            <div
              className="max-w-[220px] truncate font-mono text-[10px] text-muted-foreground"
              title={log.device_id}
            >
              {log.device_id}
            </div>
          ) : (
            <div className="text-[10px] text-muted-foreground">No device id</div>
          )}
        </div>
      ),
    },
    {
      id: "request",
      header: "Request",
      headerClassName: "w-[18%]",
      cell: (log) => (
        <div className="min-w-[220px] space-y-0.5 whitespace-normal">
          <div className="flex flex-wrap items-center gap-1.5">
            {log.method && (
              <Badge variant="outline" className="font-mono text-[10px]">
                {log.method}
              </Badge>
            )}
            {log.status_code !== null && (
              <Badge
                variant="outline"
                className={`font-mono text-[10px] ${statusBadgeClass(log.status_code)}`}
              >
                {log.status_code}
              </Badge>
            )}
            {log.duration_ms !== null && (
              <span className="font-mono text-[10px] text-muted-foreground">
                {log.duration_ms} ms
              </span>
            )}
          </div>
          <div
            className="max-w-[260px] truncate font-mono text-[10px] text-muted-foreground"
            title={log.path}
          >
            {log.path || "—"}
          </div>
        </div>
      ),
    },
    {
      id: "device",
      header: "Device / Network",
      headerClassName: "w-[16%]",
      cell: (log) => (
        <div className="min-w-[170px] space-y-0.5 whitespace-normal">
          <div className="font-mono text-xs text-foreground">
            {log.device_ip || log.ip_address || "—"}
          </div>
          <div className="max-w-[200px] truncate font-mono text-[10px] text-muted-foreground">
            {[log.os, log.os_version].filter(Boolean).join(" · ") || "—"}
          </div>
          <div className="font-mono text-[10px] text-muted-foreground">
            {log.mac_address || "—"}
          </div>
        </div>
      ),
    },
    {
      id: "created_at",
      header: "Created",
      headerClassName: "w-[92px]",
      cell: (log) => <DateTimeCell value={log.created_at} />,
    },
    {
      id: "actions",
      header: "Actions",
      headerClassName: "w-[52px] text-right",
      className: "w-[52px] text-right",
      cell: (log) => (
        <Button
          type="button"
          size="icon-sm"
          variant="outline"
          onClick={() => setSelectedLog(log)}
          aria-label={`View audit log ${log.action}`}
          title="View details"
          className="size-8 rounded-[8px]"
        >
          <Eye size={14} strokeWidth={1.75} aria-hidden="true" />
        </Button>
      ),
    },
  ];

  const changesJson = selectedLog ? prettyJson(selectedLog.changes) : "";
  const metadataJson = selectedLog ? prettyJson(selectedLog.metadata) : "";

  return (
    <div className="space-y-4">
      <div>
        <p className="font-mono text-[11px] tracking-[0.14em] text-muted-foreground uppercase">
          Management
        </p>
        <h1 className="mt-1 text-[32px] leading-tight font-semibold tracking-[-0.02em]">
          Audit Logs
        </h1>
        <p className="mt-1 max-w-xl text-sm text-muted-foreground">
          Append-only audit trail for security and data-changing actions.
        </p>
      </div>

      <DataTable
        caption="Audit logs"
        fixedLayout
        columns={columns}
        rows={logs}
        getRowId={(log) => log.id}
        loading={loading}
        loadingRows={5}
        emptyTitle="No audit records"
        emptyDescription="Request, auth, permission, and data-change activity will appear here."
        emptyIcon={<ScrollText size={20} strokeWidth={1.75} aria-hidden="true" />}
        search={{
          fields: ["action", "actor_email", "path", "device_id", "message", "target_id"],
          placeholder: "Search audit logs…",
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
              aria-label="Filter by outcome"
              value={outcomeFilter}
              onChange={(event) => {
                setOutcomeFilter(event.target.value);
                setPage(1);
              }}
              className={selectClass}
            >
              <option value="">All outcomes</option>
              <option value="success">Success</option>
              <option value="failure">Failure</option>
              <option value="denied">Denied</option>
            </select>
            <select
              aria-label="Filter by HTTP method"
              value={methodFilter}
              onChange={(event) => {
                setMethodFilter(event.target.value);
                setPage(1);
              }}
              className={selectClass}
            >
              <option value="">All methods</option>
              <option value="GET">GET</option>
              <option value="POST">POST</option>
              <option value="PUT">PUT</option>
              <option value="PATCH">PATCH</option>
              <option value="DELETE">DELETE</option>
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

      <Dialog
        open={selectedLog !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedLog(null);
        }}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto rounded-2xl border-none p-5 ring-1 ring-border sm:max-w-2xl">
          {selectedLog && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 font-mono text-sm font-semibold break-all">
                  <ScrollText size={17} strokeWidth={1.75} aria-hidden="true" />
                  {selectedLog.action}
                </DialogTitle>
                <DialogDescription>
                  {formatDate(selectedLog.created_at)}
                  {selectedLog.request_id ? ` · request ${selectedLog.request_id}` : ""}
                </DialogDescription>
              </DialogHeader>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <p className="mb-1 font-mono text-[10px] tracking-[0.12em] text-muted-foreground uppercase">
                    Actor
                  </p>
                  <DetailRow label="Email" value={selectedLog.actor_email || "Anonymous"} />
                  <DetailRow label="User ID" value={selectedLog.actor} />
                  <DetailRow label="Target type" value={selectedLog.target_type} />
                  <DetailRow label="Target ID" value={selectedLog.target_id} />
                  <DetailRow label="Outcome" value={selectedLog.outcome} />
                </div>
                <div>
                  <p className="mb-1 font-mono text-[10px] tracking-[0.12em] text-muted-foreground uppercase">
                    Request
                  </p>
                  <DetailRow label="Method" value={selectedLog.method} />
                  <DetailRow label="Path" value={selectedLog.path} />
                  <DetailRow label="Status" value={selectedLog.status_code} />
                  <DetailRow label="Duration" value={selectedLog.duration_ms !== null ? `${selectedLog.duration_ms} ms` : null} />
                  <DetailRow label="Request ID" value={selectedLog.request_id} />
                </div>
                <div>
                  <p className="mb-1 font-mono text-[10px] tracking-[0.12em] text-muted-foreground uppercase">
                    Device
                  </p>
                  <DetailRow label="Device ID" value={selectedLog.device_id} />
                  <DetailRow label="Device IP" value={selectedLog.device_ip} />
                  <DetailRow label="Request IP" value={selectedLog.ip_address} />
                  <DetailRow label="MAC" value={selectedLog.mac_address} />
                  <DetailRow
                    label="OS"
                    value={[selectedLog.os, selectedLog.os_version].filter(Boolean).join(" · ")}
                  />
                  <DetailRow label="App version" value={selectedLog.app_version} />
                </div>
                <div>
                  <p className="mb-1 font-mono text-[10px] tracking-[0.12em] text-muted-foreground uppercase">
                    Message
                  </p>
                  <p className="rounded-[8px] border border-border bg-background/60 p-3 text-xs leading-relaxed break-words text-foreground">
                    {selectedLog.message || "—"}
                  </p>
                </div>
              </div>

              {changesJson && (
                <div>
                  <p className="mb-1 font-mono text-[10px] tracking-[0.12em] text-muted-foreground uppercase">
                    Changes
                  </p>
                  <pre className="max-h-48 overflow-auto rounded-[8px] border border-border bg-background/60 p-3 font-mono text-[11px] text-foreground">
                    {changesJson}
                  </pre>
                </div>
              )}
              {metadataJson && (
                <div>
                  <p className="mb-1 font-mono text-[10px] tracking-[0.12em] text-muted-foreground uppercase">
                    Metadata
                  </p>
                  <pre className="max-h-48 overflow-auto rounded-[8px] border border-border bg-background/60 p-3 font-mono text-[11px] text-foreground">
                    {metadataJson}
                  </pre>
                </div>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
