import { PERMISSIONS } from "@/lib/permissions";
import {
  LoaderCircle,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";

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
import { Skeleton } from "@/components/ui/skeleton";
import { usePageTitle } from "@/hooks/use-page-title";
import { ApiError } from "@/lib/api-client";
import { toastError, toastSuccess } from "@/lib/toast";
import { cn } from "@/lib/utils";

import { GroupPermissionsPanel } from "./group-permissions-panel";
import { GroupUsersPanel } from "./group-users-panel";
import {
  createPermissionGroup,
  deletePermissionGroup,
  fetchPermissionCatalog,
  fetchPermissionGroups,
  updatePermissionGroup,
  type PermissionGroup,
  type PermissionItem,
} from "./permissions-api";

export function UsersPermissionsPage() {
  usePageTitle("Permissions");

  const confirm = useConfirm();
  const { hasPermission } = useRealtime();
  const canCreate = hasPermission(PERMISSIONS.permissions.createGroup);
  const canEdit = hasPermission(PERMISSIONS.permissions.editGroup);
  const canDelete = hasPermission(PERMISSIONS.permissions.deleteGroup);
  const canViewCatalog = hasPermission(PERMISSIONS.permissions.viewCatalog);
  const [groups, setGroups] = useState<PermissionGroup[]>([]);
  const [groupsCount, setGroupsCount] = useState(0);
  const [groupsLoading, setGroupsLoading] = useState(true);
  const [groupsRefreshKey, setGroupsRefreshKey] = useState(0);
  const [groupSearch, setGroupSearch] = useState("");
  const [selectedGroupId, setSelectedGroupId] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState("users");
  const [catalog, setCatalog] = useState<PermissionItem[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);

  const [groupFormOpen, setGroupFormOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<PermissionGroup | null>(null);
  const [groupName, setGroupName] = useState("");
  const [savingGroup, setSavingGroup] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  useEffect(() => {
    if (!canViewCatalog) return;
    let active = true;
    const load = async () => {
      setCatalogLoading(true);
      try {
        const response = await fetchPermissionCatalog();
        if (!active) return;
        setCatalog(response);
      } catch (error) {
        if (!active) return;
        toastError(
          "Could not load permission catalog",
          error instanceof ApiError ? error.message : "Please try again.",
        );
        setCatalog([]);
      } finally {
        if (active) setCatalogLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [canViewCatalog]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setGroupsLoading(true);
      try {
        const response = await fetchPermissionGroups({ page: 1, page_size: 100 });
        if (!active) return;
        setGroups(response.results);
        setGroupsCount(response.count);
        setSelectedGroupId((current) => {
          if (current !== null && response.results.some((group) => group.id === current)) {
            return current;
          }
          return null;
        });
      } catch (error) {
        if (!active) return;
        toastError(
          "Could not load groups",
          error instanceof ApiError ? error.message : "Please try again.",
        );
        setGroups([]);
        setGroupsCount(0);
      } finally {
        if (active) setGroupsLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [groupsRefreshKey]);

  const refreshGroups = () => setGroupsRefreshKey((current) => current + 1);

  const normalizedSearch = groupSearch.trim().toLowerCase();
  const visibleGroups = normalizedSearch
    ? groups.filter((group) => group.name.toLowerCase().includes(normalizedSearch))
    : groups;
  const selectedGroup = groups.find((group) => group.id === selectedGroupId) ?? null;
  const effectiveTab =
    canViewCatalog && activeTab === "permissions" ? "permissions" : "users";

  const openCreateGroup = () => {
    if (!canCreate) return;
    setEditingGroup(null);
    setGroupName("");
    setGroupFormOpen(true);
  };

  const openEditGroup = (group: PermissionGroup) => {
    if (!canEdit) return;
    setEditingGroup(group);
    setGroupName(group.name);
    setGroupFormOpen(true);
  };

  const handleSaveGroup = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (savingGroup) return;
    const name = groupName.trim();
    if (!name) {
      toastError("Check your details", "Enter a group name.");
      return;
    }

    setSavingGroup(true);
    try {
      if (editingGroup) {
        const updated = await updatePermissionGroup(editingGroup.id, name);
        setGroups((current) =>
          current.map((group) => (group.id === updated.id ? updated : group)),
        );
        toastSuccess("Group updated", `Renamed to ${updated.name}.`);
      } else {
        const created = await createPermissionGroup(name);
        toastSuccess("Group created", `${created.name} is ready for members and permissions.`);
        setSelectedGroupId(created.id);
        setActiveTab("users");
        refreshGroups();
      }
      setGroupFormOpen(false);
      setEditingGroup(null);
      setGroupName("");
    } catch (error) {
      toastError(
        editingGroup ? "Could not update group" : "Could not create group",
        error instanceof ApiError ? error.message : "Please try again.",
      );
    } finally {
      setSavingGroup(false);
    }
  };

  const handleDeleteGroup = async (group: PermissionGroup) => {
    if (!canDelete || deletingId !== null) return;
    const confirmed = await confirm({
      title: "Delete group?",
      description: (
        <>
          Delete group <span className="font-medium text-foreground">{group.name}</span>? Users in
          this group immediately lose its permissions. This cannot be undone.
        </>
      ),
      confirmLabel: "Delete group",
      destructive: true,
    });
    if (!confirmed) return;

    setDeletingId(group.id);
    try {
      await deletePermissionGroup(group.id);
      toastSuccess("Group deleted", `${group.name} was removed.`);
      if (selectedGroupId === group.id) {
        setSelectedGroupId(null);
      }
      refreshGroups();
    } catch (error) {
      toastError(
        "Could not delete group",
        error instanceof ApiError ? error.message : "Please try again.",
      );
    } finally {
      setDeletingId(null);
    }
  };

  const handleGroupUpdated = (updated: PermissionGroup) => {
    setGroups((current) =>
      current.map((group) => (group.id === updated.id ? updated : group)),
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-[11px] tracking-[0.14em] text-muted-foreground uppercase">
            Workspace
          </p>
          <h1 className="mt-1 text-[32px] leading-tight font-semibold tracking-[-0.02em]">
            Permissions
          </h1>
          <p className="mt-1 max-w-xl text-sm text-muted-foreground">
            Manage permission groups, their members, and the Django permissions they grant.
          </p>
        </div>
        {canCreate && (
          <Button
            type="button"
            size="sm"
            onClick={openCreateGroup}
            className="h-9 gap-1.5 rounded-[8px] text-xs"
          >
            <Plus size={14} strokeWidth={1.75} aria-hidden="true" />
            New group
          </Button>
        )}
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
        <aside className="rounded-[12px] border border-border bg-card lg:sticky lg:top-0">
          <div className="flex items-center justify-between gap-2 border-b border-border px-3.5 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-[8px] border border-border bg-muted text-muted-foreground">
                <ShieldCheck size={16} strokeWidth={1.75} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-foreground">Groups</h2>
                <p className="text-[11px] text-muted-foreground">
                  {groupsCount} group{groupsCount === 1 ? "" : "s"}
                </p>
              </div>
            </div>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              onClick={refreshGroups}
              disabled={groupsLoading}
              aria-label="Refresh groups"
              title="Refresh groups"
              className="size-8 rounded-[8px]"
            >
              <RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />
            </Button>
          </div>

          <div className="border-b border-border p-3">
            <div className="relative">
              <Search
                size={15}
                strokeWidth={1.75}
                className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={groupSearch}
                onChange={(event) => setGroupSearch(event.target.value)}
                placeholder="Search groups…"
                aria-label="Search groups"
                className="h-9 rounded-[8px] bg-background pr-3 pl-8 text-sm"
              />
            </div>
          </div>

          <div className="max-h-[calc(100vh-280px)] min-h-40 space-y-1.5 overflow-y-auto p-2.5">
            {groupsLoading && groups.length === 0 ? (
              Array.from({ length: 4 }).map((_, index) => (
                <div
                  key={index}
                  className="flex items-center gap-2.5 rounded-[10px] border border-border p-2.5"
                >
                  <Skeleton className="size-8 rounded-[8px]" />
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-3 w-2/3" />
                    <Skeleton className="h-2.5 w-1/2" />
                  </div>
                </div>
              ))
            ) : visibleGroups.length === 0 ? (
              <div className="flex flex-col items-center gap-1.5 px-3 py-8 text-center">
                <span className="flex size-9 items-center justify-center rounded-[10px] border border-border bg-muted text-muted-foreground">
                  <Users size={17} strokeWidth={1.75} aria-hidden="true" />
                </span>
                <p className="text-xs font-medium text-foreground">
                  {groups.length === 0 ? "No groups yet" : "No matching groups"}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {groups.length === 0
                    ? "Create a group to start assigning members and permissions."
                    : "Try a different search."}
                </p>
                {groups.length === 0 && canCreate && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={openCreateGroup}
                    className="mt-1 h-8 gap-1.5 rounded-[8px] text-xs"
                  >
                    <Plus size={13} strokeWidth={1.75} aria-hidden="true" />
                    Create group
                  </Button>
                )}
              </div>
            ) : (
              visibleGroups.map((group) => {
                const selected = group.id === selectedGroupId;
                return (
                  <div
                    key={group.id}
                    className={cn(
                      "flex items-center gap-1 rounded-[10px] border p-1.5 transition-colors",
                      selected
                        ? "border-primary/40 bg-primary/5"
                        : "border-border bg-background/40 hover:bg-muted/40",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedGroupId((current) =>
                          current === group.id ? null : group.id,
                        )
                      }
                      aria-pressed={selected}
                      aria-current={selected ? "true" : undefined}
                      title={selected ? "Click again to deselect group" : `Select ${group.name}`}
                      className="flex min-w-0 flex-1 items-center gap-2.5 rounded-[8px] p-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                    >
                      <span
                        className={cn(
                          "flex size-8 shrink-0 items-center justify-center rounded-[8px] border",
                          selected
                            ? "border-primary/30 bg-primary/10 text-primary"
                            : "border-border bg-muted text-muted-foreground",
                        )}
                      >
                        <Users size={15} strokeWidth={1.75} aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div
                          className="truncate text-xs font-medium text-foreground"
                          title={group.name}
                        >
                          {group.name}
                        </div>
                        <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[10px] text-muted-foreground">
                          <span>
                            {group.user_count} user{group.user_count === 1 ? "" : "s"}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {group.permissions.length} permission
                            {group.permissions.length === 1 ? "" : "s"}
                          </span>
                        </div>
                      </div>
                    </button>
                    {(canEdit || canDelete) && (
                    <div className="flex shrink-0 items-center gap-0.5">
                      {canEdit && (
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="ghost"
                        onClick={() => openEditGroup(group)}
                        aria-label={`Edit group ${group.name}`}
                        title="Edit group"
                        className="rounded-[6px]"
                      >
                        <Pencil size={12} strokeWidth={1.75} aria-hidden="true" />
                      </Button>
                      )}
                      {canDelete && (
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="ghost"
                        disabled={deletingId === group.id}
                        onClick={() => void handleDeleteGroup(group)}
                        aria-label={`Delete group ${group.name}`}
                        title="Delete group"
                        className="rounded-[6px] text-destructive hover:text-destructive"
                      >
                        {deletingId === group.id ? (
                          <LoaderCircle
                            size={12}
                            strokeWidth={1.75}
                            className="animate-spin"
                            aria-hidden="true"
                          />
                        ) : (
                          <Trash2 size={12} strokeWidth={1.75} aria-hidden="true" />
                        )}
                      </Button>
                      )}
                    </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {selectedGroup ? (
          <div className="min-w-0 space-y-3">
            <div className="rounded-[12px] border border-border bg-card p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex size-12 shrink-0 items-center justify-center rounded-[14px] border border-primary/20 bg-primary/10 text-primary">
                    <Users size={22} strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate text-xl leading-tight font-semibold tracking-[-0.01em]">
                        {selectedGroup.name}
                      </h2>
                      <Badge variant="outline" className="border-primary/30 bg-primary/10 text-primary">
                        {selectedGroup.user_count} member
                        {selectedGroup.user_count === 1 ? "" : "s"}
                      </Badge>
                      <Badge variant="outline" className="font-mono text-[10px]">
                        {selectedGroup.permissions.length} permission
                        {selectedGroup.permissions.length === 1 ? "" : "s"}
                      </Badge>
                    </div>
                    <p className="mt-1 max-w-xl text-xs text-muted-foreground">
                      Manage the members and permissions for this group. Changes take effect in
                      real time for all group members.
                    </p>
                  </div>
                </div>
                {(canEdit || canDelete) && (
                  <div className="flex flex-wrap items-center gap-2">
                    {canEdit && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => openEditGroup(selectedGroup)}
                        className="h-9 gap-1.5 rounded-[8px] text-xs"
                      >
                        <Pencil size={14} strokeWidth={1.75} aria-hidden="true" />
                        Edit
                      </Button>
                    )}
                    {canDelete && (
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        disabled={deletingId === selectedGroup.id}
                        onClick={() => void handleDeleteGroup(selectedGroup)}
                        className="h-9 gap-1.5 rounded-[8px] text-xs"
                      >
                        {deletingId === selectedGroup.id ? (
                          <LoaderCircle
                            size={14}
                            strokeWidth={1.75}
                            className="animate-spin"
                            aria-hidden="true"
                          />
                        ) : (
                          <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />
                        )}
                        Delete
                      </Button>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-3">
              <div
                role="tablist"
                aria-label="Group sections"
                className={cn("grid w-full gap-1.5 rounded-[12px] border border-border bg-card p-1.5", canViewCatalog ? "grid-cols-2" : "grid-cols-1")}
              >
                <button
                  type="button"
                  role="tab"
                  id="group-tab-users"
                  aria-controls="group-panel-users"
                  aria-selected={effectiveTab === "users"}
                  onClick={() => setActiveTab("users")}
                  className={cn(
                    "group flex min-w-0 flex-1 items-center gap-2.5 rounded-[9px] px-3.5 py-2 text-left transition-all outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                    effectiveTab === "users"
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-8 shrink-0 items-center justify-center rounded-[8px] border transition-colors",
                      effectiveTab === "users"
                        ? "border-primary-foreground/20 bg-primary-foreground/15"
                        : "border-border bg-muted",
                    )}
                  >
                    <Users size={16} strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="text-xs font-semibold">Users</span>
                      <span
                        className={cn(
                          "rounded-full px-1.5 py-0.5 font-mono text-[10px]",
                          effectiveTab === "users"
                            ? "bg-primary-foreground/15 text-primary-foreground"
                            : "bg-background/70 text-muted-foreground",
                        )}
                      >
                        {selectedGroup.user_count}
                      </span>
                    </span>
                    <span
                      className={cn(
                        "mt-0.5 block truncate text-[10px]",
                        effectiveTab === "users"
                          ? "text-primary-foreground/75"
                          : "text-muted-foreground",
                      )}
                    >
                      Members with access via this group
                    </span>
                  </span>
                </button>

                {canViewCatalog && (
                <button
                  type="button"
                  role="tab"
                  id="group-tab-permissions"
                  aria-controls="group-panel-permissions"
                  aria-selected={effectiveTab === "permissions"}
                  onClick={() => setActiveTab("permissions")}
                  className={cn(
                    "group flex min-w-0 flex-1 items-center gap-2.5 rounded-[9px] px-3.5 py-2 text-left transition-all outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                    effectiveTab === "permissions"
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-8 shrink-0 items-center justify-center rounded-[8px] border transition-colors",
                      effectiveTab === "permissions"
                        ? "border-primary-foreground/20 bg-primary-foreground/15"
                        : "border-border bg-muted",
                    )}
                  >
                    <ShieldCheck size={16} strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="text-xs font-semibold">Permissions</span>
                      <span
                        className={cn(
                          "rounded-full px-1.5 py-0.5 font-mono text-[10px]",
                          effectiveTab === "permissions"
                            ? "bg-primary-foreground/15 text-primary-foreground"
                            : "bg-background/70 text-muted-foreground",
                        )}
                      >
                        {selectedGroup.permissions.length}
                      </span>
                    </span>
                    <span
                      className={cn(
                        "mt-0.5 block truncate text-[10px]",
                        effectiveTab === "permissions"
                          ? "text-primary-foreground/75"
                          : "text-muted-foreground",
                      )}
                    >
                      Permissions granted by this group
                    </span>
                  </span>
                </button>
                )}
              </div>

              {effectiveTab === "users" ? (
                <div
                  role="tabpanel"
                  id="group-panel-users"
                  aria-labelledby="group-tab-users"
                >
                  <GroupUsersPanel
                    key={`${selectedGroup.id}-users`}
                    group={selectedGroup}
                    onChanged={refreshGroups}
                    canManage={canEdit}
                    canAddUser={canEdit && hasPermission(PERMISSIONS.users.view)}
                  />
                </div>
              ) : (
                <div
                  role="tabpanel"
                  id="group-panel-permissions"
                  aria-labelledby="group-tab-permissions"
                >
                  <GroupPermissionsPanel
                    key={`${selectedGroup.id}-permissions`}
                    group={selectedGroup}
                    catalog={catalog}
                    catalogLoading={catalogLoading}
                    onSaved={handleGroupUpdated}
                    canManage={canEdit}
                  />
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="relative flex min-h-[480px] flex-col items-center justify-center gap-4 overflow-hidden rounded-[12px] border border-border bg-card p-8 text-center">
            <div className="pointer-events-none absolute -top-20 -right-16 size-56 rounded-full bg-[#F2B632]/15 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-24 -left-12 size-56 rounded-full bg-[#3FAE82]/15 blur-3xl" />
            <div className="pointer-events-none absolute top-1/3 right-1/4 size-36 rounded-full bg-[#E0672F]/10 blur-3xl" />

            <div className="relative">
              <span className="flex size-16 items-center justify-center rounded-[20px] border border-primary/20 bg-primary/10 text-primary shadow-sm">
                <ShieldCheck size={30} strokeWidth={1.5} aria-hidden="true" />
              </span>
              <span className="absolute -right-2 -bottom-2 flex size-7 items-center justify-center rounded-full border-2 border-card bg-background text-muted-foreground shadow-sm">
                <Users size={13} strokeWidth={1.75} aria-hidden="true" />
              </span>
            </div>

            <div>
              <p className="font-mono text-[10px] tracking-[0.14em] text-muted-foreground uppercase">
                Group profile
              </p>
              <h2 className="mt-1 text-lg leading-tight font-semibold tracking-[-0.01em] text-foreground">
                Select a group
              </h2>
              <p className="mx-auto mt-1.5 max-w-sm text-xs leading-relaxed text-muted-foreground">
                {groups.length === 0
                  ? "No groups exist yet. Create your first permission group to start assigning members and permissions."
                  : "Choose a group from the list on the left to manage its members and permissions."}
              </p>
            </div>

            <div className="flex flex-wrap justify-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background/70 px-2.5 py-1 text-[11px] text-muted-foreground">
                <Users size={12} strokeWidth={1.75} aria-hidden="true" />
                Members
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background/70 px-2.5 py-1 text-[11px] text-muted-foreground">
                <ShieldCheck size={12} strokeWidth={1.75} aria-hidden="true" />
                Permissions
              </span>
            </div>

            {canCreate && (
              <Button
                type="button"
                size="sm"
                onClick={openCreateGroup}
                className="h-9 gap-1.5 rounded-[8px] text-xs"
              >
                <Plus size={14} strokeWidth={1.75} aria-hidden="true" />
                New group
              </Button>
            )}
          </div>
        )}
      </div>

      <Dialog
        open={groupFormOpen}
        onOpenChange={(open) => {
          setGroupFormOpen(open);
          if (!open) {
            setEditingGroup(null);
            setGroupName("");
          }
        }}
      >
        <DialogContent className="rounded-2xl border-none p-5 ring-1 ring-border sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-semibold">
              {editingGroup ? (
                <Pencil size={17} strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Plus size={17} strokeWidth={1.75} aria-hidden="true" />
              )}
              {editingGroup ? "Edit group" : "Create group"}
            </DialogTitle>
            <DialogDescription>
              {editingGroup
                ? "Rename this permission group. Members keep their assigned permissions."
                : "Create a permission group, then add members and assign permissions."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveGroup} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="permission-group-name" className="text-xs font-medium text-foreground">
                Group name
              </label>
              <Input
                id="permission-group-name"
                value={groupName}
                onChange={(event) => setGroupName(event.target.value)}
                placeholder="e.g. Content Editors"
                autoFocus
                autoComplete="off"
                disabled={savingGroup}
                className="h-10 rounded-[8px] bg-background text-sm"
              />
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => setGroupFormOpen(false)}
                disabled={savingGroup}
                className="h-9 rounded-[8px] text-xs"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={savingGroup}
                className="h-9 rounded-[8px] text-xs font-semibold"
              >
                {savingGroup ? (
                  <LoaderCircle
                    size={14}
                    strokeWidth={1.75}
                    className="animate-spin"
                    aria-hidden="true"
                  />
                ) : null}
                {editingGroup ? "Save changes" : "Create group"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
