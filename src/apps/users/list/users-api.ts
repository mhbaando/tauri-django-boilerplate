import { invokeCommand } from "@/lib/tauri-command";

export type UserRecord = {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  full_name: string;
  phone: string;
  photo: string | null;
  is_active: boolean;
  is_staff: boolean;
  created_at: string;
  updated_at: string;
};

export type PaginatedUsers = {
  count: number;
  results: UserRecord[];
};

export type UsersListInput = {
  page?: number;
  page_size?: number;
  search?: string;
  is_active?: "true" | "false";
  is_staff?: "true" | "false";
};

export type UserCreateInput = {
  email: string;
  password: string;
  first_name: string;
  last_name: string;
  phone: string;
};

export type UserUpdateInput = {
  id: string;
  email?: string;
  first_name?: string;
  last_name?: string;
  phone?: string;
  photo_base64?: string;
  photo_name?: string;
  photo_type?: string;
};

export async function fetchUsers(input: UsersListInput = {}) {
  return invokeCommand<PaginatedUsers>("users_list", { input });
}

export async function fetchUser(id: string) {
  return invokeCommand<UserRecord>("user_get", { input: { id } });
}

export async function createUser(input: UserCreateInput) {
  return invokeCommand<UserRecord>("user_create", { input });
}

export async function updateUser(input: UserUpdateInput) {
  return invokeCommand<UserRecord>("user_update", { input });
}

export async function blockUser(id: string, reason = "manual") {
  return invokeCommand<{ blocked: boolean }>("user_block", { input: { id, reason } });
}

export async function unblockUser(id: string) {
  return invokeCommand<{ unblocked: boolean }>("user_unblock", { input: { id } });
}

export async function deleteUser(id: string) {
  return invokeCommand<{ deleted: boolean }>("user_delete", { input: { id } });
}


export async function changeUserPassword(input: {
  id: string;
  old_password: string;
  new_password: string;
  confirm_password: string;
}) {
  return invokeCommand<{ changed: boolean }>("user_change_password", { input });
}

export async function resetUserPassword(id: string) {
  return invokeCommand<{ reset: boolean; channel: string }>("user_reset_password", {
    input: { id },
  });
}


export type UserSession = {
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
  created_at: string;
  updated_at: string;
  is_current: boolean;
  is_blocked: boolean;
  is_active: boolean;
  is_deleted: boolean;
  status: "active" | "blocked" | "inactive" | string;
  block_id: string | null;
  block_reason: string;
  block_expires_at: string | null;
};

export type PaginatedUserSessions = {
  count: number;
  results: UserSession[];
};

export type UserSessionsListInput = {
  id: string;
  page?: number;
  page_size?: number;
  status?: "active" | "inactive" | "current" | "";
  search?: string;
};

export async function fetchUserSessions(input: UserSessionsListInput) {
  return invokeCommand<PaginatedUserSessions>("user_sessions_list", { input });
}

export async function blockUserSession(userId: string, sessionId: string) {
  return invokeCommand<{ blocked: boolean }>("user_session_block", {
    input: { user_id: userId, session_id: sessionId },
  });
}

export async function unblockUserSession(userId: string, sessionId: string) {
  return invokeCommand<{ unblocked: boolean }>("user_session_unblock", {
    input: { user_id: userId, session_id: sessionId },
  });
}
