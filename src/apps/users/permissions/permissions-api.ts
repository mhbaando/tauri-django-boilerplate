import { invokeCommand } from "@/lib/tauri-command";
import type { PaginatedUsers } from "../list/users-api";

export type PermissionGroup = {
  id: number;
  name: string;
  permissions: string[];
  user_count: number;
};

export type PaginatedPermissionGroups = {
  count: number;
  results: PermissionGroup[];
};

export type PermissionItem = {
  id: number;
  name: string;
  codename: string;
  app_label: string;
  model: string;
};

export type PaginatedPermissions = {
  count: number;
  results: PermissionItem[];
};

export type PermissionGroupsListInput = {
  search?: string;
  page?: number;
  page_size?: number;
};

export type PermissionGroupMembersInput = {
  id: number;
  search?: string;
  page?: number;
  page_size?: number;
};

export type PermissionCatalogListInput = {
  page?: number;
  page_size?: number;
  app_label?: string;
  search?: string;
};

export async function fetchPermissionGroups(input: PermissionGroupsListInput = {}) {
  return invokeCommand<PaginatedPermissionGroups>("permission_groups_list", { input });
}

export async function createPermissionGroup(name: string) {
  return invokeCommand<PermissionGroup>("permission_group_create", {
    input: { name },
  });
}

export async function updatePermissionGroup(id: number, name: string) {
  return invokeCommand<PermissionGroup>("permission_group_update", {
    input: { id, name },
  });
}

export async function deletePermissionGroup(id: number) {
  return invokeCommand<{ deleted: boolean }>("permission_group_delete", {
    input: { id },
  });
}

export async function setPermissionGroupPermissions(id: number, permissions: string[]) {
  return invokeCommand<PermissionGroup>("permission_group_set_permissions", {
    input: { id, permissions },
  });
}

export async function fetchPermissionGroupMembers(input: PermissionGroupMembersInput) {
  return invokeCommand<PaginatedUsers>("permission_group_members", { input });
}

export async function addUserToPermissionGroup(id: number, userId: string) {
  return invokeCommand<PermissionGroup>("permission_group_add_user", {
    input: { id, user_id: userId },
  });
}

export async function removeUserFromPermissionGroup(id: number, userId: string) {
  return invokeCommand<PermissionGroup>("permission_group_remove_user", {
    input: { id, user_id: userId },
  });
}

export async function fetchPermissionCatalogPage(input: PermissionCatalogListInput = {}) {
  return invokeCommand<PaginatedPermissions>("permission_catalog_list", { input });
}

export async function fetchPermissionCatalog(): Promise<PermissionItem[]> {
  const all: PermissionItem[] = [];
  let page = 1;
  let total = 1;
  while (all.length < total && page <= 20) {
    const response = await fetchPermissionCatalogPage({ page, page_size: 100 });
    all.push(...response.results);
    total = response.count;
    if (response.results.length === 0) break;
    page += 1;
  }
  return all;
}
