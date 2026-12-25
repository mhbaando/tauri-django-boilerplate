import { ChevronRight, RefreshCw, ScrollText } from "lucide-react";
import { useEffect, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DateTimeCell } from "@/components/date-time-cell";
import {
  fetchAuditLogs,
  type AuditLog,
} from "@/apps/management/audit-logs/audit-api";
import { ApiError } from "@/lib/api-client";
import { toastError } from "@/lib/toast";

import { AuditLogDetailDialog } from "./profile-log-detail-dialogs";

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

export function ProfileAuditSummary({
  userId,
  refreshKey = 0,
}: {
  userId: string;
  refreshKey?: number;
}) {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedLog, setSelectedLog] = useState<AuditLog | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const response = await fetchAuditLogs({
          page: 1,
          page_size: 10,
          user_id: userId,
        });
        if (!active) return;
        setLogs(response.results);
        setCount(response.count);
      } catch (error) {
        if (!active) return;
        toastError(
          "Could not load user audit logs",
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
  }, [userId, refreshKey, reloadKey]);

  const reload = () => setReloadKey((current) => current + 1);

  return (
    <>
      <div className="flex h-full flex-col overflow-hidden rounded-[12px] border border-border bg-card">
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-[8px] border border-border bg-muted text-muted-foreground">
              <ScrollText size={15} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-foreground">Audit Logs</h2>
              <p className="truncate text-[11px] text-muted-foreground">
                Latest account activity
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Badge variant="outline" className="font-mono text-[10px]">
              {count} total
            </Badge>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              onClick={reload}
              disabled={loading}
              aria-label="Refresh audit logs"
              title="Refresh audit logs"
              className="size-8 rounded-[8px]"
            >
              <RefreshCw size={13} strokeWidth={1.75} aria-hidden="true" />
            </Button>
          </div>
        </div>

        <div className="flex-1 divide-y divide-border">
          {loading ? (
            Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Skeleton className="h-3.5 w-2/3" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
                <Skeleton className="h-3 w-14" />
              </div>
            ))
          ) : logs.length === 0 ? (
            <div className="flex h-full min-h-48 flex-col items-center justify-center gap-1.5 px-4 py-8 text-center">
              <span className="flex size-9 items-center justify-center rounded-[10px] border border-border bg-muted text-muted-foreground">
                <ScrollText size={17} strokeWidth={1.75} aria-hidden="true" />
              </span>
              <p className="text-xs font-medium text-foreground">No audit records</p>
              <p className="max-w-xs text-[11px] text-muted-foreground">
                This user&apos;s authentication, security, and data-change activity will appear
                here.
              </p>
            </div>
          ) : (
            logs.map((log) => (
              <button
                key={log.id}
                type="button"
                onClick={() => setSelectedLog(log)}
                className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-muted/40 focus-visible:bg-muted/50 focus-visible:outline-none"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <span
                      className="truncate font-mono text-xs text-foreground"
                      title={log.action}
                    >
                      {log.action}
                    </span>
                    <Badge
                      variant="outline"
                      className={`shrink-0 text-[9px] ${outcomeBadgeClass(log.outcome)}`}
                    >
                      {log.outcome}
                    </Badge>
                  </div>
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    {log.method && (
                      <Badge variant="outline" className="font-mono text-[9px]">
                        {log.method}
                      </Badge>
                    )}
                    {log.status_code !== null && (
                      <Badge
                        variant="outline"
                        className={`font-mono text-[9px] ${statusBadgeClass(log.status_code)}`}
                      >
                        {log.status_code}
                      </Badge>
                    )}
                    <span
                      className="min-w-0 flex-1 truncate font-mono text-[10px] text-muted-foreground"
                      title={log.path}
                    >
                      {log.path || "—"}
                    </span>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <DateTimeCell value={log.created_at} />
                  <ChevronRight
                    size={14}
                    strokeWidth={1.75}
                    className="text-muted-foreground"
                    aria-hidden="true"
                  />
                </div>
              </button>
            ))
          )}
        </div>

        {!loading && count > logs.length && (
          <div className="border-t border-border px-4 py-2 text-[10px] text-muted-foreground">
            Showing latest {logs.length} of {count} audit records
          </div>
        )}
      </div>

      <AuditLogDetailDialog
        log={selectedLog}
        onOpenChange={(open) => {
          if (!open) setSelectedLog(null);
        }}
      />
    </>
  );
}
