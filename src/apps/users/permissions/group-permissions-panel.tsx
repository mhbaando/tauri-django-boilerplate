import {
  Activity,
  Ban,
  Check,
  Database,
  Eye,
  KeyRound,
  LoaderCircle,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ScrollText,
  Trash2,
  Users,
} from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api-client";
import { toastError, toastSuccess } from "@/lib/toast";
import { cn } from "@/lib/utils";

import {
  setPermissionGroupPermissions,
  type PermissionGroup,
  type PermissionItem,
} from "./permissions-api";

const selectClass =
  "h-9 rounded-[8px] border border-input bg-background px-2.5 text-sm text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-50";

const MODEL_LABELS: Record<string, string> = {
  blockentry: "Block entry",
  loginattempt: "Login attempt",
  auditlog: "Audit log",
  errorlog: "Error log",
  group: "Group",
  permission: "Permission",
  user: "User",
  device: "Device",
  otpchallenge: "OTP challenge",
  passwordresetchallenge: "Password reset challenge",
  contenttype: "Content type",
  logentry: "Log entry",
  session: "Session",
  blacklistedtoken: "Blacklisted token",
  outstandingtoken: "Outstanding token",
};

function appInfo(appLabel: string): { label: string; icon: ReactNode } {
  switch (appLabel) {
    case "users":
      return { label: "Users", icon: <Users size={15} strokeWidth={1.75} aria-hidden="true" /> };
    case "auth":
      return {
        label: "Access Control",
        icon: <ShieldCheck size={15} strokeWidth={1.75} aria-hidden="true" />,
      };
    case "security":
      return {
        label: "Security",
        icon: <ShieldAlert size={15} strokeWidth={1.75} aria-hidden="true" />,
      };
    case "audit":
      return {
        label: "Audit",
        icon: <ScrollText size={15} strokeWidth={1.75} aria-hidden="true" />,
      };
    case "app_auth":
      return {
        label: "Authentication",
        icon: <KeyRound size={15} strokeWidth={1.75} aria-hidden="true" />,
      };
    case "admin":
      return {
        label: "Administration",
        icon: <Settings size={15} strokeWidth={1.75} aria-hidden="true" />,
      };
    case "contenttypes":
      return {
        label: "Content Types",
        icon: <Database size={15} strokeWidth={1.75} aria-hidden="true" />,
      };
    case "sessions":
      return {
        label: "Sessions",
        icon: <Activity size={15} strokeWidth={1.75} aria-hidden="true" />,
      };
    case "token_blacklist":
      return {
        label: "Token Blacklist",
        icon: <ShieldCheck size={15} strokeWidth={1.75} aria-hidden="true" />,
      };
    default:
      return {
        label: appLabel
          .replaceAll("_", " ")
          .replace(/\b\w/g, (letter) => letter.toUpperCase()),
        icon: <KeyRound size={15} strokeWidth={1.75} aria-hidden="true" />,
      };
  }
}

type ActionKey = "view" | "create" | "edit" | "delete" | "block" | "password" | "other";

function actionInfo(codename: string): {
  key: ActionKey;
  label: string;
  icon: ReactNode;
  className: string;
  resource?: string;
} {
  if (codename === "block_user" || codename === "block_device" || codename === "block_ip") {
    return {
      key: "block",
      label: "Block",
      icon: <Ban size={11} strokeWidth={1.75} aria-hidden="true" />,
      className: "border-destructive/30 bg-destructive/10 text-destructive",
      resource:
        codename === "block_user" ? "User" : codename === "block_device" ? "Device" : "IP address",
    };
  }
  if (codename === "change_user_password") {
    return {
      key: "password",
      label: "Password",
      icon: <KeyRound size={11} strokeWidth={1.75} aria-hidden="true" />,
      className: "border-primary/30 bg-primary/10 text-primary",
      resource: "Change user password",
    };
  }
  if (codename === "reset_user_password") {
    return {
      key: "password",
      label: "Reset",
      icon: <RotateCcw size={11} strokeWidth={1.75} aria-hidden="true" />,
      className: "border-[#E0672F]/40 bg-[#E0672F]/10 text-foreground",
      resource: "Reset user password",
    };
  }
  if (codename.startsWith("view_")) {
    return {
      key: "view",
      label: "View",
      icon: <Eye size={11} strokeWidth={1.75} aria-hidden="true" />,
      className: "border-primary/30 bg-primary/10 text-primary",
    };
  }
  if (codename.startsWith("add_")) {
    return {
      key: "create",
      label: "Create",
      icon: <Plus size={11} strokeWidth={1.75} aria-hidden="true" />,
      className: "border-[#F2B632]/60 bg-[#F2B632]/15 text-foreground",
    };
  }
  if (codename.startsWith("change_")) {
    return {
      key: "edit",
      label: "Edit",
      icon: <Pencil size={11} strokeWidth={1.75} aria-hidden="true" />,
      className: "border-[#E0672F]/40 bg-[#E0672F]/10 text-foreground",
    };
  }
  if (codename.startsWith("delete_")) {
    return {
      key: "delete",
      label: "Delete",
      icon: <Trash2 size={11} strokeWidth={1.75} aria-hidden="true" />,
      className: "border-destructive/30 bg-destructive/10 text-destructive",
    };
  }
  return {
    key: "other",
    label: "Manage",
    icon: <KeyRound size={11} strokeWidth={1.75} aria-hidden="true" />,
    className: "border-border bg-muted text-muted-foreground",
  };
}

function resourceLabel(model: string): string {
  return (
    MODEL_LABELS[model] ??
    model
      .replaceAll("_", " ")
      .replace(/\b\w/g, (letter) => letter.toUpperCase())
  );
}

function setsEqual(left: Set<string>, right: Set<string>): boolean {
  if (left.size !== right.size) return false;
  for (const value of left) {
    if (!right.has(value)) return false;
  }
  return true;
}

export function GroupPermissionsPanel({
  group,
  catalog,
  catalogLoading,
  onSaved,
  canManage = true,
}: {
  group: PermissionGroup;
  catalog: PermissionItem[];
  catalogLoading: boolean;
  onSaved: (group: PermissionGroup) => void;
  canManage?: boolean;
}) {
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(group.permissions),
  );
  const [saved, setSaved] = useState<Set<string>>(
    () => new Set(group.permissions),
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [appFilter, setAppFilter] = useState("");
  const [saving, setSaving] = useState(false);

  const dirty = !setsEqual(selected, saved);

  const appLabels = Array.from(new Set(catalog.map((permission) => permission.app_label)))
    .map((label) => ({
      label,
      name: appInfo(label).label,
      count: catalog.filter((permission) => permission.app_label === label).length,
    }))
    .sort((left, right) => left.name.localeCompare(right.name));

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filtered = catalog.filter((permission) => {
    if (appFilter && permission.app_label !== appFilter) return false;
    if (!normalizedQuery) return true;
    const app = appInfo(permission.app_label);
    const action = actionInfo(permission.codename);
    const haystack = [
      permission.name,
      permission.codename,
      permission.model,
      permission.app_label,
      app.label,
      action.label,
      action.resource ?? resourceLabel(permission.model),
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(normalizedQuery);
  });

  const grouped = new Map<string, PermissionItem[]>();
  for (const permission of filtered) {
    const existing = grouped.get(permission.app_label) ?? [];
    existing.push(permission);
    grouped.set(permission.app_label, existing);
  }
  const groupedEntries = Array.from(grouped.entries()).sort((left, right) =>
    appInfo(left[0]).label.localeCompare(appInfo(right[0]).label),
  );

  const togglePermission = (name: string) => {
    if (!canManage) return;
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(name)) {
        next.delete(name);
      } else {
        next.add(name);
      }
      return next;
    });
  };

  const appPermissionNames = (appLabel: string) =>
    catalog
      .filter((permission) => permission.app_label === appLabel)
      .map((permission) => `${permission.app_label}.${permission.codename}`);

  const toggleApp = (appLabel: string) => {
    if (!canManage) return;
    const names = appPermissionNames(appLabel);
    const allSelected = names.every((name) => selected.has(name));
    setSelected((current) => {
      const next = new Set(current);
      for (const name of names) {
        if (allSelected) {
          next.delete(name);
        } else {
          next.add(name);
        }
      }
      return next;
    });
  };

  const handleDiscard = () => {
    setSelected(new Set(saved));
  };

  const handleSave = async () => {
    if (!canManage || saving || !dirty) return;
    setSaving(true);
    try {
      const updated = await setPermissionGroupPermissions(
        group.id,
        Array.from(selected).sort(),
      );
      setSaved(new Set(updated.permissions));
      setSelected(new Set(updated.permissions));
      onSaved(updated);
      toastSuccess("Permissions updated", `Saved permissions for ${group.name}.`);
    } catch (error) {
      toastError(
        "Could not save permissions",
        error instanceof ApiError ? error.message : "Please try again.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="rounded-[12px] border border-border bg-card p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search
              size={15}
              strokeWidth={1.75}
              className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search permissions by name, action, or model…"
              aria-label="Search permissions"
              className="h-9 rounded-[8px] bg-background pr-3 pl-8 text-sm"
            />
          </div>
          <select
            aria-label="Filter permissions by app"
            value={appFilter}
            onChange={(event) => setAppFilter(event.target.value)}
            className={selectClass}
          >
            <option value="">All apps</option>
            {appLabels.map((app) => (
              <option key={app.label} value={app.label}>
                {app.name} ({app.count})
              </option>
            ))}
          </select>
          <Badge variant="outline" className="h-8 font-mono text-[10px]">
            {selected.size} selected
          </Badge>
        </div>
      </div>

      {catalogLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <div
              key={index}
              className="rounded-[12px] border border-border bg-card p-4"
            >
              <Skeleton className="h-4 w-36" />
              <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {Array.from({ length: 6 }).map((__, itemIndex) => (
                  <Skeleton key={itemIndex} className="h-14 rounded-[8px]" />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : groupedEntries.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-[12px] border border-dashed border-border bg-card px-4 py-12 text-center">
          <span className="flex size-10 items-center justify-center rounded-xl border border-border bg-muted text-muted-foreground">
            <Search size={18} strokeWidth={1.75} aria-hidden="true" />
          </span>
          <p className="text-sm font-medium text-foreground">No permissions match</p>
          <p className="max-w-sm text-xs text-muted-foreground">
            Try a different search term or choose another app filter.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {groupedEntries.map(([appLabel, permissions]) => {
            const app = appInfo(appLabel);
            const names = appPermissionNames(appLabel);
            const selectedInApp = names.filter((name) => selected.has(name)).length;
            const allSelected = names.length > 0 && selectedInApp === names.length;
            return (
              <div
                key={appLabel}
                className="overflow-hidden rounded-[12px] border border-border bg-card"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/35 px-4 py-2.5">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-[7px] border border-border bg-background text-muted-foreground">
                      {app.icon}
                    </span>
                    <div className="min-w-0">
                      <h3 className="truncate text-xs font-semibold text-foreground">
                        {app.label}
                      </h3>
                      <p className="truncate font-mono text-[10px] text-muted-foreground">
                        {appLabel} · {permissions.length} permission
                        {permissions.length === 1 ? "" : "s"}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {selectedInApp}/{names.length} selected
                    </span>
                    {canManage && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => toggleApp(appLabel)}
                        className="h-7 rounded-[7px] px-2 text-[11px]"
                      >
                        {allSelected ? "Clear" : "Select all"}
                      </Button>
                    )}
                  </div>
                </div>

                <div className="grid gap-2 p-3 sm:grid-cols-2 xl:grid-cols-3">
                  {permissions.map((permission) => {
                    const fullName = `${permission.app_label}.${permission.codename}`;
                    const checked = selected.has(fullName);
                    const action = actionInfo(permission.codename);
                    return (
                      <label
                        key={fullName}
                        className={cn(
                          "flex cursor-pointer items-start gap-2.5 rounded-[8px] border p-2.5 transition-colors",
                          checked
                            ? "border-primary/45 bg-primary/5"
                            : "border-border bg-background/40 hover:bg-muted/40",
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!canManage}
                          onChange={() => togglePermission(fullName)}
                          className="mt-0.5 size-4 shrink-0 cursor-pointer accent-primary disabled:cursor-not-allowed disabled:opacity-60"
                          aria-label={`${action.label} ${resourceLabel(permission.model)}`}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                            <Badge
                              variant="outline"
                              className={cn(
                                "gap-1 px-1.5 text-[10px]",
                                action.className,
                              )}
                            >
                              {action.icon}
                              {action.label}
                            </Badge>
                            <span className="truncate text-xs font-medium text-foreground">
                              {action.resource ?? resourceLabel(permission.model)}
                            </span>
                          </div>
                          <div
                            className="mt-1 truncate font-mono text-[10px] text-muted-foreground"
                            title={fullName}
                          >
                            {fullName}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-border bg-card/95 px-4 py-3 shadow-sm backdrop-blur">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {dirty ? (
            <span className="inline-flex items-center gap-1.5 text-destructive">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-destructive" />
              Unsaved changes
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
              <Check size={13} strokeWidth={1.75} aria-hidden="true" />
              All changes saved
            </span>
          )}
          <span className="text-muted-foreground">
            · {selected.size} of {catalog.length} permissions selected
          </span>
        </div>
        {canManage ? (
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!dirty || saving}
              onClick={handleDiscard}
              className="h-9 gap-1.5 rounded-[8px] text-xs"
            >
              <RotateCcw size={14} strokeWidth={1.75} aria-hidden="true" />
              Discard
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!dirty || saving}
              onClick={() => void handleSave()}
              className="h-9 gap-1.5 rounded-[8px] text-xs font-semibold"
            >
              {saving ? (
                <LoaderCircle
                  size={14}
                  strokeWidth={1.75}
                  className="animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <Save size={14} strokeWidth={1.75} aria-hidden="true" />
              )}
              Save changes
            </Button>
          </div>
        ) : (
          <Badge variant="outline" className="text-[10px] text-muted-foreground">
            Read-only · requires change_group
          </Badge>
        )}
      </div>
    </div>
  );
}
