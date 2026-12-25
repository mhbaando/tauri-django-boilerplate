import { invokeCommand } from "@/lib/tauri-command";

export type BlockType = "device" | "ip" | "user";

export type BlockEntryDevice = {
  id: string;
  device_id: string;
  device_name: string;
  platform: string;
  os: string;
  os_version: string;
  app_version: string;
  mac_address: string;
  last_ip: string | null;
  last_used_at: string | null;
  user_email: string | null;
};

export type BlockEntry = {
  id: string;
  block_type: BlockType | string;
  value: string;
  user: string | null;
  device: BlockEntryDevice | null;
  block_count: number;
  reason: string;
  batch_id: string | null;
  is_active: boolean;
  expires_at: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
};

export type PaginatedBlockEntries = {
  count: number;
  results: BlockEntry[];
};

export type BlocklistListInput = {
  page?: number;
  page_size?: number;
  block_type?: BlockType | "";
  value?: string;
  search?: string;
  status?: "active" | "inactive";
};

export type BlocklistBlockInput = {
  block_type: BlockType;
  value: string;
  reason?: string;
  expires_at?: string | null;
};

export async function fetchBlocklist(input: BlocklistListInput = {}) {
  return invokeCommand<PaginatedBlockEntries>("blocklist_list", { input });
}

export async function blockEntry(input: BlocklistBlockInput) {
  return invokeCommand<BlockEntry>("blocklist_block", { input });
}

export async function unblockEntry(id: string) {
  return invokeCommand<{ unblocked: boolean }>("blocklist_unblock", { input: { id } });
}

export async function deleteBlockEntry(id: string) {
  return invokeCommand<{ deleted: boolean }>("blocklist_delete", { input: { id } });
}
