import { PERMISSIONS } from "@/lib/permissions";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowLeft,
  Ban,
  Bug,
  CalendarDays,
  KeyRound,
  Laptop,
  LoaderCircle,
  Mail,
  MoreHorizontal,
  Pencil,
  Phone,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Shield,
  ShieldCheck,
  Trash2,
  Unlock,
  User,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";

import { useConfirm } from "@/components/confirm-dialog";
import { PermissionGate } from "@/components/permission-gate";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { usePageTitle } from "@/hooks/use-page-title";
import { fetchAuditLogs } from "@/apps/management/audit-logs/audit-api";
import { fetchErrorLogs } from "@/apps/management/error-logs/error-api";
import { ApiError } from "@/lib/api-client";
import { toastError, toastSuccess } from "@/lib/toast";
import { cn } from "@/lib/utils";

import {
  blockUser,
  changeUserPassword,
  deleteUser,
  fetchUser,
  fetchUserSessions,
  resetUserPassword,
  unblockUser,
  updateUser,
  type UserRecord,
} from "../list/users-api";
import { ProfileAuditSummary } from "./profile-audit-summary";
import { ProfileErrorSummary } from "./profile-error-summary";
import { ProfileSessions } from "./profile-sessions";

function userInitials(user: Pick<UserRecord, "first_name" | "last_name" | "email">): string {
  const name = `${user.first_name ?? ""} ${user.last_name ?? ""}`.trim();
  if (name) {
    return name
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase();
  }
  return user.email.slice(0, 2).toUpperCase();
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error("Could not read image."));
    reader.readAsDataURL(file);
  });
}

function dataUrlToBase64(dataUrl: string): string {
  const comma = dataUrl.indexOf(",");
  return comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function DetailRow({
  label,
  value,
  icon,
}: {
  label: string;
  value: string | null | undefined;
  icon?: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-border/60 py-2.5 last:border-0">
      <span className="inline-flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
        {icon}
        {label}
      </span>
      <span className="min-w-0 text-right font-mono text-xs break-all text-foreground">
        {value === null || value === undefined || value === "" ? "—" : value}
      </span>
    </div>
  );
}

function StatCard({
  label,
  value,
  hint,
  icon,
  tone = "default",
}: {
  label: string;
  value: number;
  hint: string;
  icon: React.ReactNode;
  tone?: "default" | "danger";
}) {
  return (
    <div className="rounded-[12px] border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] tracking-[0.12em] text-muted-foreground uppercase">
            {label}
          </p>
          <p
            className={cn(
              "mt-1.5 text-2xl leading-none font-semibold tracking-[-0.02em]",
              tone === "danger" && value > 0 ? "text-destructive" : "text-foreground",
            )}
          >
            {value}
          </p>
          <p className="mt-1.5 text-[11px] text-muted-foreground">{hint}</p>
        </div>
        <span
          className={cn(
            "flex size-9 shrink-0 items-center justify-center rounded-[10px] border",
            tone === "danger" && value > 0
              ? "border-destructive/25 bg-destructive/10 text-destructive"
              : "border-border bg-muted text-muted-foreground",
          )}
        >
          {icon}
        </span>
      </div>
    </div>
  );
}

export function UsersProfilePage({ userId }: { userId: string }) {
  usePageTitle("User profile");
  const navigate = useNavigate();
  const confirm = useConfirm();
  const { hasPermission } = useRealtime();
  const canEdit = hasPermission(PERMISSIONS.users.edit);
  const canDelete = hasPermission(PERMISSIONS.users.delete);
  const canChangePassword = hasPermission(PERMISSIONS.users.changePassword);
  const canResetPassword = hasPermission(PERMISSIONS.users.resetPassword);
  const canBlockUser = hasPermission(PERMISSIONS.security.blockUser);
  const canBlockDevice = hasPermission(PERMISSIONS.security.blockDevice);
  const canViewSessions = hasPermission(PERMISSIONS.devices.view);
  const canViewAudit = hasPermission(PERMISSIONS.audit.viewLogs);
  const canViewErrors = hasPermission(PERMISSIONS.audit.viewErrors);
  const hasMoreActions = canChangePassword || canResetPassword || canBlockUser;
  const hasToolbarActions = canEdit || canDelete || hasMoreActions;
  const visibleStatCount =
    (canViewSessions ? 2 : 0) + Number(canViewAudit) + Number(canViewErrors);
  const statGridClass =
    visibleStatCount >= 4
      ? "xl:grid-cols-4"
      : visibleStatCount === 3
        ? "xl:grid-cols-3"
        : visibleStatCount === 2
          ? "xl:grid-cols-2"
          : "xl:grid-cols-1";

  const [user, setUser] = useState<UserRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionId, setActionId] = useState<string | null>(null);

  const [statsKey, setStatsKey] = useState(0);
  const [stats, setStats] = useState({
    activeSessions: 0,
    totalSessions: 0,
    auditCount: 0,
    errorCount: 0,
  });

  const [editOpen, setEditOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const [passwordOpen, setPasswordOpen] = useState(false);
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setLoadError(null);
      try {
        const response = await fetchUser(userId);
        if (active) setUser(response);
      } catch (error) {
        if (!active) return;
        const message =
          error instanceof ApiError ? error.message : "Could not load this user.";
        setLoadError(message);
        toastError("Could not load profile", message);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [userId]);

  useEffect(() => {
    let active = true;
    const loadStats = async () => {
      const [sessionsResult, auditResult, errorsResult] = await Promise.allSettled([
        canViewSessions
          ? fetchUserSessions({ id: userId, page: 1, page_size: 100 })
          : Promise.resolve(null),
        canViewAudit
          ? fetchAuditLogs({ page: 1, page_size: 1, user_id: userId })
          : Promise.resolve(null),
        canViewErrors
          ? fetchErrorLogs({ page: 1, page_size: 1, user_id: userId })
          : Promise.resolve(null),
      ]);
      if (!active) return;
      const sessionsValue =
        sessionsResult.status === "fulfilled" ? sessionsResult.value : null;
      const sessions = canViewSessions && sessionsValue ? sessionsValue.results : [];
      const totalSessions = canViewSessions && sessionsValue ? sessionsValue.count : 0;
      const auditValue =
        auditResult.status === "fulfilled" ? auditResult.value : null;
      const errorValue =
        errorsResult.status === "fulfilled" ? errorsResult.value : null;
      setStats({
        activeSessions: sessions.filter((session) => session.is_active).length,
        totalSessions,
        auditCount: canViewAudit && auditValue ? auditValue.count : 0,
        errorCount: canViewErrors && errorValue ? errorValue.count : 0,
      });
    };
    void loadStats();
    return () => {
      active = false;
    };
  }, [userId, statsKey, canViewSessions, canViewAudit, canViewErrors]);

  const reloadUser = async () => {
    try {
      const response = await fetchUser(userId);
      setUser(response);
    } catch (error) {
      toastError(
        "Could not refresh profile",
        error instanceof ApiError ? error.message : "Please try again.",
      );
    }
  };

  const handleRefresh = async () => {
    await reloadUser();
    setStatsKey((current) => current + 1);
  };

  const openEdit = () => {
    if (!user || !canEdit) return;
    setEmail(user.email);
    setFirstName(user.first_name ?? "");
    setLastName(user.last_name ?? "");
    setPhone(user.phone ?? "");
    setPhotoFile(null);
    setPhotoPreview(user.photo ?? null);
    setEditOpen(true);
  };

  const handlePhotoChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toastError("Invalid photo", "Choose a PNG, JPEG or WebP image.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toastError("Photo too large", "Choose an image smaller than 5 MB.");
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setPhotoFile(file);
      setPhotoPreview(dataUrl);
    } catch {
      toastError("Could not read photo", "Please try another image.");
    }
  };

  const handleSaveEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user || savingEdit) return;
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      toastError("Check your details", "Enter a valid email address.");
      return;
    }

    setSavingEdit(true);
    try {
      const photoPayload = photoFile
        ? {
            photo_base64: dataUrlToBase64(photoPreview ?? (await readFileAsDataUrl(photoFile))),
            photo_name: photoFile.name,
            photo_type: photoFile.type,
          }
        : {};
      const updated = await updateUser({
        id: user.id,
        email: trimmedEmail,
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        phone: phone.trim(),
        ...photoPayload,
      });
      setUser(updated);
      setEditOpen(false);
      toastSuccess("User updated", "Profile details have been saved.");
    } catch (error) {
      toastError(
        "Could not update user",
        error instanceof ApiError ? error.message : "Please try again.",
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleChangePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canChangePassword || !user || savingPassword) return;
    if (!oldPassword) {
      toastError("Check your details", "Enter the current password.");
      return;
    }
    if (!newPassword) {
      toastError("Check your details", "Enter a new password.");
      return;
    }
    if (newPassword !== confirmPassword) {
      toastError("Check your details", "Passwords do not match.");
      return;
    }

    setSavingPassword(true);
    try {
      await changeUserPassword({
        id: user.id,
        old_password: oldPassword,
        new_password: newPassword,
        confirm_password: confirmPassword,
      });
      setOldPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordOpen(false);
      toastSuccess("Password changed", "The user can sign in with the new password.");
    } catch (error) {
      toastError(
        "Could not change password",
        error instanceof ApiError ? error.message : "Please try again.",
      );
    } finally {
      setSavingPassword(false);
    }
  };

  const handleResetPassword = async () => {
    if (!canResetPassword || !user || actionId) return;
    const confirmed = await confirm({
      title: "Reset password?",
      description: (
        <>
          Generate a new random password for{" "}
          <span className="font-medium break-all text-foreground">{user.email}</span> and send it
          via the configured delivery channel? The old password will stop working immediately.
        </>
      ),
      confirmLabel: "Reset password",
      destructive: true,
      confirmationText: "RESET",
    });
    if (!confirmed) return;

    setActionId("reset");
    try {
      const result = await resetUserPassword(user.id);
      const channelLabel = result.channel === "whatsapp" ? "WhatsApp" : "email";
      toastSuccess(
        "Password reset",
        `A new random password was sent to ${user.email} via ${channelLabel}.`,
      );
    } catch (error) {
      toastError(
        "Could not reset password",
        error instanceof ApiError ? error.message : "Please try again.",
      );
    } finally {
      setActionId(null);
    }
  };

  const handleToggleBlock = async () => {
    if (!canBlockUser || !user || actionId) return;
    if (user.is_active) {
      const confirmed = await confirm({
        title: "Block user?",
        description: (
          <>
            Block <span className="font-medium text-foreground">{user.email}</span>? Their account
            is deactivated, devices are blocked, and active sessions are revoked.
          </>
        ),
        confirmLabel: "Block user",
        destructive: true,
        confirmationText: "BLOCK",
      });
      if (!confirmed) return;
    }

    setActionId("block");
    try {
      if (user.is_active) {
        await blockUser(user.id, "manual");
        toastSuccess("User blocked", "The user and their devices are blocked.");
      } else {
        await unblockUser(user.id);
        toastSuccess("User unblocked", "The user can sign in again.");
      }
      await reloadUser();
      setStatsKey((current) => current + 1);
    } catch (error) {
      toastError(
        user.is_active ? "Could not block user" : "Could not unblock user",
        error instanceof ApiError ? error.message : "Please try again.",
      );
    } finally {
      setActionId(null);
    }
  };

  const handleDelete = async () => {
    if (!canDelete || !user || actionId) return;
    const confirmed = await confirm({
      title: "Delete user?",
      description: (
        <>
          Delete the account for{" "}
          <span className="font-medium break-all text-foreground">{user.email}</span>? This
          soft-deletes the user and revokes their access; audit logs remain.
        </>
      ),
      confirmLabel: "Delete user",
      destructive: true,
    });
    if (!confirmed) return;

    setActionId("delete");
    try {
      await deleteUser(user.id);
      toastSuccess("User deleted", "The account has been removed.");
      void navigate({ to: "/users/list", replace: true });
    } catch (error) {
      toastError(
        "Could not delete user",
        error instanceof ApiError ? error.message : "Please try again.",
      );
    } finally {
      setActionId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-20 text-sm text-muted-foreground">
        <LoaderCircle size={16} strokeWidth={1.75} className="animate-spin" aria-hidden="true" />
        Loading profile…
      </div>
    );
  }

  if (!user) {
    return (
      <div className="space-y-4">
        <Link
          to="/users/list"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-primary underline-offset-4 hover:underline"
        >
          <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
          Back to users
        </Link>
        <div className="rounded-[12px] border border-border bg-card p-6 text-sm text-muted-foreground">
          {loadError ?? "User not found."}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/users/list"
          className="inline-flex items-center gap-1.5 rounded-sm text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
        >
          <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
          Back to users
        </Link>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => void handleRefresh()}
          className="h-8 gap-1.5 rounded-[8px] text-xs"
        >
          <RefreshCw size={13} strokeWidth={1.75} aria-hidden="true" />
          Refresh
        </Button>
      </div>

      <div className="overflow-hidden rounded-[16px] border border-border bg-card">
        <div className="relative isolate h-28 overflow-hidden border-b border-border bg-[linear-gradient(115deg,color-mix(in_oklch,var(--primary)_22%,var(--card)),var(--card)_48%,color-mix(in_oklch,var(--accent)_20%,var(--card)))] sm:h-32">
          <div className="pointer-events-none absolute -top-16 -right-10 size-48 rounded-full bg-[#F2B632]/25 blur-3xl" />
          <div className="pointer-events-none absolute top-2 right-28 size-36 rounded-full bg-[#E0672F]/20 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-20 left-1/3 size-56 rounded-full bg-[#3FAE82]/25 blur-3xl" />
          <div className="pointer-events-none absolute right-5 bottom-4 hidden items-end gap-1.5 opacity-70 sm:flex">
            <span className="h-2 w-10 rounded-full bg-[#F2B632]" />
            <span className="h-2 w-10 translate-y-2 rounded-full bg-[#E0672F]" />
            <span className="h-2 w-10 translate-y-4 rounded-full bg-[#3FAE82]" />
          </div>
        </div>

        <div className="relative z-10 px-5 pb-5">
          <div className="-mt-12 flex items-end justify-between gap-3 sm:-mt-14">
            <div className="relative z-20 flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-[22px] border-4 border-card bg-muted font-mono text-xl text-muted-foreground shadow-md ring-1 ring-border/60 sm:size-28">
              {user.photo ? (
                <img src={user.photo} alt="" className="size-full object-cover" />
              ) : (
                userInitials(user)
              )}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-[28px] leading-tight font-semibold tracking-[-0.02em]">
                  {user.full_name || user.email}
                </h1>
                <Badge
                  variant="outline"
                  className={cn(
                    user.is_active
                      ? "border-primary/30 bg-primary/10 text-primary"
                      : "border-destructive/30 bg-destructive/10 text-destructive",
                  )}
                >
                  {user.is_active ? "Active" : "Blocked"}
                </Badge>
                {user.is_staff && (
                  <Badge
                    variant="outline"
                    className="border-border bg-muted text-muted-foreground"
                  >
                    Staff
                  </Badge>
                )}
              </div>
              <p className="mt-0.5 flex items-center gap-1.5 text-sm text-muted-foreground">
                <Mail size={13} strokeWidth={1.75} aria-hidden="true" />
                <span className="truncate">{user.email}</span>
              </p>
            </div>
          </div>

          {hasToolbarActions && (
            <div
              role="toolbar"
              aria-label="User actions"
              className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4"
            >
              {canEdit && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={openEdit}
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
                  onClick={() => void handleDelete()}
                  disabled={Boolean(actionId)}
                  className="h-9 gap-1.5 rounded-[8px] text-xs"
                >
                  {actionId === "delete" ? (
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
              {hasMoreActions && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={Boolean(actionId)}
                      aria-label="More user actions"
                      className="h-9 gap-1.5 rounded-[8px] text-xs"
                    >
                      {actionId === "reset" || actionId === "block" ? (
                        <LoaderCircle
                          size={14}
                          strokeWidth={1.75}
                          className="animate-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <MoreHorizontal
                          size={15}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      )}
                      More
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-52 rounded-xl">
                    <DropdownMenuLabel className="flex items-center gap-1.5">
                      <Shield size={12} strokeWidth={1.75} aria-hidden="true" />
                      Security
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    {canChangePassword && (
                      <DropdownMenuItem
                        onSelect={() => {
                          setOldPassword("");
                          setNewPassword("");
                          setConfirmPassword("");
                          setPasswordOpen(true);
                        }}
                      >
                        <KeyRound size={14} strokeWidth={1.75} aria-hidden="true" />
                        Change password
                      </DropdownMenuItem>
                    )}
                    {canResetPassword && (
                      <DropdownMenuItem onSelect={() => void handleResetPassword()}>
                        <RotateCcw size={14} strokeWidth={1.75} aria-hidden="true" />
                        Reset password
                      </DropdownMenuItem>
                    )}
                    {canBlockUser && (
                      <>
                        {(canChangePassword || canResetPassword) && (
                          <DropdownMenuSeparator />
                        )}
                        <DropdownMenuItem
                          variant={user.is_active ? "destructive" : "default"}
                          onSelect={() => void handleToggleBlock()}
                        >
                          {user.is_active ? (
                            <Ban size={14} strokeWidth={1.75} aria-hidden="true" />
                          ) : (
                            <Unlock size={14} strokeWidth={1.75} aria-hidden="true" />
                          )}
                          {user.is_active ? "Block user" : "Unblock user"}
                        </DropdownMenuItem>
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
          )}
        </div>
      </div>

      {visibleStatCount > 0 && (
        <div className={cn("grid gap-3 sm:grid-cols-2", statGridClass)}>
          {canViewSessions && (
            <>
              <StatCard
                label="Active sessions"
                value={stats.activeSessions}
                hint={`${stats.totalSessions} total session${stats.totalSessions === 1 ? "" : "s"}`}
                icon={<ShieldCheck size={17} strokeWidth={1.75} aria-hidden="true" />}
              />
              <StatCard
                label="Total sessions"
                value={stats.totalSessions}
                hint="Current, active, and previous"
                icon={<Laptop size={17} strokeWidth={1.75} aria-hidden="true" />}
              />
            </>
          )}
        {canViewAudit && (
          <StatCard
            label="Audit events"
            value={stats.auditCount}
            hint="Account activity records"
            icon={<ScrollText size={17} strokeWidth={1.75} aria-hidden="true" />}
          />
        )}
          {canViewErrors && (
            <StatCard
              label="Error logs"
              value={stats.errorCount}
              hint="Errors linked to this user"
              icon={<Bug size={17} strokeWidth={1.75} aria-hidden="true" />}
              tone="danger"
            />
          )}
        </div>
      )}

      <PermissionGate permission={PERMISSIONS.users.view}>
      <div className="rounded-[12px] border border-border bg-card p-4 sm:p-5">
        <div className="mb-2 flex items-center gap-2">
          <span className="flex size-8 items-center justify-center rounded-[8px] border border-border bg-muted text-muted-foreground">
            <User size={15} strokeWidth={1.75} aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-foreground">Profile details</h2>
            <p className="text-[11px] text-muted-foreground">
              Account and contact information.
            </p>
          </div>
        </div>
        <div className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
          <DetailRow
            label="Email"
            value={user.email}
            icon={<Mail size={12} strokeWidth={1.75} aria-hidden="true" />}
          />
          <DetailRow
            label="Phone"
            value={user.phone}
            icon={<Phone size={12} strokeWidth={1.75} aria-hidden="true" />}
          />
          <DetailRow label="Full name" value={user.full_name} />
          <DetailRow label="Status" value={user.is_active ? "Active" : "Blocked"} />
          <DetailRow label="Role" value={user.is_staff ? "Staff" : "Member"} />
          <DetailRow
            label="Created"
            value={formatDateTime(user.created_at)}
            icon={<CalendarDays size={12} strokeWidth={1.75} aria-hidden="true" />}
          />
          <DetailRow label="Updated" value={formatDateTime(user.updated_at)} />
        </div>
      </div>
      </PermissionGate>

      {(canViewAudit || canViewErrors) && (
        <div
          className={cn(
            "grid items-stretch gap-4",
            canViewAudit && canViewErrors && "lg:grid-cols-2",
          )}
        >
          {canViewAudit && <ProfileAuditSummary userId={user.id} refreshKey={statsKey} />}
          {canViewErrors && <ProfileErrorSummary userId={user.id} refreshKey={statsKey} />}
        </div>
      )}

      {canViewSessions && (
      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-[8px] border border-border bg-muted text-muted-foreground">
              <Laptop size={15} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-foreground">Sessions &amp; devices</h2>
              <p className="text-[11px] text-muted-foreground">
                Current, active, blocked, and previous sessions for this user.
              </p>
            </div>
          </div>
        </div>
        <ProfileSessions
          userId={user.id}
          onChanged={() => setStatsKey((current) => current + 1)}
          canManage={canBlockDevice && canEdit}
        />
      </section>
      )}

      <Dialog open={editOpen} onOpenChange={(open) => setEditOpen(open)}>
        <DialogContent className="rounded-2xl border-none p-5 ring-1 ring-border sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-semibold">
              <Pencil size={17} strokeWidth={1.75} aria-hidden="true" />
              Edit user
            </DialogTitle>
            <DialogDescription>Update the account&apos;s profile details.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <div className="space-y-2">
              <label htmlFor="profile-photo" className="text-xs font-medium text-foreground">
                Photo
              </label>
              <div className="flex items-center gap-3">
                <div className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-muted font-mono text-xs text-muted-foreground">
                  {photoPreview ? (
                    <img src={photoPreview} alt="Photo preview" className="size-full object-cover" />
                  ) : (
                    userInitials(user)
                  )}
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={savingEdit}
                      onClick={() => document.getElementById("profile-photo")?.click()}
                      className="h-8 rounded-[8px] text-xs"
                    >
                      Choose photo
                    </Button>
                    {photoFile && (
                      <span
                        className="max-w-[180px] truncate text-[11px] text-muted-foreground"
                        title={photoFile.name}
                      >
                        {photoFile.name}
                      </span>
                    )}
                  </div>
                  <input
                    id="profile-photo"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(event) => void handlePhotoChange(event)}
                    disabled={savingEdit}
                    className="hidden"
                  />
                  <p className="text-[10px] text-muted-foreground">
                    PNG, JPEG or WebP · max 5 MB
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="profile-email" className="text-xs font-medium text-foreground">
                Email
              </label>
              <Input
                id="profile-email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={savingEdit}
                className="h-10 rounded-[8px] bg-background text-sm"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="profile-first-name" className="text-xs font-medium text-foreground">
                  First name
                </label>
                <Input
                  id="profile-first-name"
                  value={firstName}
                  onChange={(event) => setFirstName(event.target.value)}
                  disabled={savingEdit}
                  className="h-10 rounded-[8px] bg-background text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="profile-last-name" className="text-xs font-medium text-foreground">
                  Last name
                </label>
                <Input
                  id="profile-last-name"
                  value={lastName}
                  onChange={(event) => setLastName(event.target.value)}
                  disabled={savingEdit}
                  className="h-10 rounded-[8px] bg-background text-sm"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="profile-phone" className="text-xs font-medium text-foreground">
                Phone
              </label>
              <Input
                id="profile-phone"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                disabled={savingEdit}
                className="h-10 rounded-[8px] bg-background text-sm"
              />
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditOpen(false)}
                disabled={savingEdit}
                className="h-9 rounded-[8px] text-xs"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={savingEdit}
                className="h-9 rounded-[8px] text-xs font-semibold"
              >
                {savingEdit ? (
                  <LoaderCircle
                    size={14}
                    strokeWidth={1.75}
                    className="animate-spin"
                    aria-hidden="true"
                  />
                ) : null}
                Save changes
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={passwordOpen}
        onOpenChange={(open) => {
          setPasswordOpen(open);
          if (!open) {
            setOldPassword("");
            setNewPassword("");
            setConfirmPassword("");
          }
        }}
      >
        <DialogContent className="rounded-2xl border-none p-5 ring-1 ring-border sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-semibold">
              <KeyRound size={17} strokeWidth={1.75} aria-hidden="true" />
              Change password
            </DialogTitle>
            <DialogDescription>
              Enter the current password and set a new password for {user.email}. The new password
              takes effect immediately.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleChangePassword} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="change-old-password" className="text-xs font-medium text-foreground">
                Current password
              </label>
              <Input
                id="change-old-password"
                type="password"
                autoComplete="current-password"
                value={oldPassword}
                onChange={(event) => setOldPassword(event.target.value)}
                disabled={savingPassword}
                className="h-10 rounded-[8px] bg-background text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="change-new-password" className="text-xs font-medium text-foreground">
                New password
              </label>
              <Input
                id="change-new-password"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                disabled={savingPassword}
                className="h-10 rounded-[8px] bg-background text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="change-confirm-password"
                className="text-xs font-medium text-foreground"
              >
                Confirm new password
              </label>
              <Input
                id="change-confirm-password"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                disabled={savingPassword}
                className="h-10 rounded-[8px] bg-background text-sm"
              />
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => setPasswordOpen(false)}
                disabled={savingPassword}
                className="h-9 rounded-[8px] text-xs"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={savingPassword}
                className="h-9 rounded-[8px] text-xs font-semibold"
              >
                {savingPassword ? (
                  <LoaderCircle
                    size={14}
                    strokeWidth={1.75}
                    className="animate-spin"
                    aria-hidden="true"
                  />
                ) : null}
                Update password
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
