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
