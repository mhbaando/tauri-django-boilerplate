import { Bug, ScrollText } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { AuditLog } from "@/apps/management/audit-logs/audit-api";
import type { ErrorLog } from "@/apps/management/error-logs/error-api";

function formatDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function DetailRow({
  label,
  value,
}: {
  label: string;
  value: string | number | null | undefined;
}) {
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

export function AuditLogDetailDialog({
  log,
  onOpenChange,
}: {
  log: AuditLog | null;
  onOpenChange: (open: boolean) => void;
}) {
  const changesJson = log ? prettyJson(log.changes) : "";
  const metadataJson = log ? prettyJson(log.metadata) : "";
  return (
    <Dialog open={log !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto rounded-2xl border-none p-5 ring-1 ring-border sm:max-w-2xl">
        {log && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 font-mono text-sm font-semibold break-all">
                <ScrollText size={17} strokeWidth={1.75} aria-hidden="true" />
                {log.action}
              </DialogTitle>
              <DialogDescription>
                {formatDate(log.created_at)}
                {log.request_id ? ` · request ${log.request_id}` : ""}
              </DialogDescription>
            </DialogHeader>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="mb-1 font-mono text-[10px] tracking-[0.12em] text-muted-foreground uppercase">
                  Actor
                </p>
                <DetailRow label="Email" value={log.actor_email || "Anonymous"} />
                <DetailRow label="User ID" value={log.actor} />
                <DetailRow label="Target type" value={log.target_type} />
                <DetailRow label="Target ID" value={log.target_id} />
                <DetailRow label="Outcome" value={log.outcome} />
              </div>
              <div>
                <p className="mb-1 font-mono text-[10px] tracking-[0.12em] text-muted-foreground uppercase">
                  Request
                </p>
                <DetailRow label="Method" value={log.method} />
                <DetailRow label="Path" value={log.path} />
                <DetailRow label="Status" value={log.status_code} />
                <DetailRow
                  label="Duration"
                  value={log.duration_ms !== null ? `${log.duration_ms} ms` : null}
                />
                <DetailRow label="Request ID" value={log.request_id} />
              </div>
              <div>
                <p className="mb-1 font-mono text-[10px] tracking-[0.12em] text-muted-foreground uppercase">
                  Device
                </p>
                <DetailRow label="Device ID" value={log.device_id} />
                <DetailRow label="Device IP" value={log.device_ip} />
                <DetailRow label="Request IP" value={log.ip_address} />
                <DetailRow label="MAC" value={log.mac_address} />
                <DetailRow
                  label="OS"
                  value={[log.os, log.os_version].filter(Boolean).join(" · ")}
                />
                <DetailRow label="App version" value={log.app_version} />
              </div>
              <div>
                <p className="mb-1 font-mono text-[10px] tracking-[0.12em] text-muted-foreground uppercase">
                  Message
                </p>
                <p className="rounded-[8px] border border-border bg-background/60 p-3 text-xs leading-relaxed break-words text-foreground">
                  {log.message || "—"}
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
  );
}

export function ErrorLogDetailDialog({
  log,
  onOpenChange,
}: {
  log: ErrorLog | null;
  onOpenChange: (open: boolean) => void;
}) {
  const metadataJson = log ? prettyJson(log.metadata) : "";
  return (
    <Dialog open={log !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto rounded-2xl border-none p-5 ring-1 ring-border sm:max-w-2xl">
        {log && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 font-mono text-sm font-semibold break-all">
                <Bug size={17} strokeWidth={1.75} aria-hidden="true" />
                {log.error_type}
              </DialogTitle>
              <DialogDescription>
                {formatDate(log.created_at)}
                {log.request_id ? ` · request ${log.request_id}` : ""}
              </DialogDescription>
            </DialogHeader>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="mb-1 font-mono text-[10px] tracking-[0.12em] text-muted-foreground uppercase">
                  Error
                </p>
                <DetailRow label="Severity" value={log.severity} />
                <DetailRow label="Error type" value={log.error_type} />
                <DetailRow label="Exception" value={log.exception_class} />
                <DetailRow label="Message" value={log.message} />
              </div>
              <div>
                <p className="mb-1 font-mono text-[10px] tracking-[0.12em] text-muted-foreground uppercase">
                  Request
                </p>
                <DetailRow label="Method" value={log.method} />
                <DetailRow label="Path" value={log.path} />
                <DetailRow label="Status" value={log.status_code} />
                <DetailRow label="Request ID" value={log.request_id} />
              </div>
              <div>
                <p className="mb-1 font-mono text-[10px] tracking-[0.12em] text-muted-foreground uppercase">
                  Actor / Device
                </p>
                <DetailRow label="Email" value={log.actor_email || "Anonymous"} />
                <DetailRow label="User ID" value={log.actor} />
                <DetailRow label="Device ID" value={log.device_id} />
                <DetailRow label="Device IP" value={log.device_ip} />
                <DetailRow label="Request IP" value={log.ip_address} />
                <DetailRow label="MAC" value={log.mac_address} />
                <DetailRow
                  label="OS"
                  value={[log.os, log.os_version].filter(Boolean).join(" · ")}
                />
                <DetailRow label="App version" value={log.app_version} />
              </div>
              <div>
                <p className="mb-1 font-mono text-[10px] tracking-[0.12em] text-muted-foreground uppercase">
                  Traceback
                </p>
                <pre className="max-h-64 overflow-auto rounded-[8px] border border-border bg-background/60 p-3 font-mono text-[11px] text-foreground">
                  {log.traceback || "No traceback recorded."}
                </pre>
              </div>
            </div>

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
  );
}
