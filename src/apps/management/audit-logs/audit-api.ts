import { invokeCommand } from "@/lib/tauri-command";

export type AuditOutcome = "success" | "failure" | "denied";

export type AuditLog = {
  id: string;
  action: string;
  outcome: AuditOutcome | string;
  actor: string | null;
  actor_email: string;
  target_type: string;
  target_id: string;
  method: string;
  path: string;
  status_code: number | null;
  duration_ms: number | null;
  ip_address: string | null;
  device_id: string;
  device_ip: string | null;
  mac_address: string;
  os: string;
  os_version: string;
  app_version: string;
  request_id: string | null;
  message: string;
  changes: Record<string, unknown> | unknown[] | null;
  metadata: Record<string, unknown> | unknown[] | null;
  created_at: string;
};

export type PaginatedAuditLogs = {
  count: number;
  results: AuditLog[];
};

export type AuditLogListInput = {
  page?: number;
  page_size?: number;
  search?: string;
  action?: string;
  outcome?: string;
  actor_email?: string;
  path?: string;
  method?: string;
  status_code?: number;
  request_id?: string;
  target_type?: string;
  target_id?: string;
  user_id?: string;
};

export async function fetchAuditLogs(input: AuditLogListInput = {}) {
  return invokeCommand<PaginatedAuditLogs>("audit_logs_list", { input });
}
