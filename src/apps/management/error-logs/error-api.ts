import { invokeCommand } from "@/lib/tauri-command";

export type ErrorLog = {
  id: string;
  severity: "warning" | "error" | "critical" | string;
  error_type: string;
  exception_class: string;
  message: string;
  status_code: number | null;
  method: string;
  path: string;
  actor: string | null;
  actor_email: string;
  ip_address: string | null;
  device_id: string;
  device_ip: string | null;
  mac_address: string;
  os: string;
  os_version: string;
  app_version: string;
  request_id: string | null;
  traceback: string;
  metadata: Record<string, unknown> | unknown[] | null;
  created_at: string;
};

export type PaginatedErrorLogs = {
  count: number;
  results: ErrorLog[];
};

export type ErrorLogListInput = {
  page?: number;
  page_size?: number;
  search?: string;
  error_type?: string;
  severity?: string;
  actor_email?: string;
  path?: string;
  method?: string;
  status_code?: number;
  request_id?: string;
  user_id?: string;
};

export async function fetchErrorLogs(input: ErrorLogListInput = {}) {
  return invokeCommand<PaginatedErrorLogs>("error_logs_list", { input });
}
