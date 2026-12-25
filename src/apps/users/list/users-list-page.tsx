import {
  Ban,
  Eye,
  LoaderCircle,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Trash2,
  Unlock,
  User,
  UserPlus,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";

import { useConfirm } from "@/components/confirm-dialog";
import { DataTable, type DataTableColumn } from "@/components/data-table";
import { DateTimeCell } from "@/components/date-time-cell";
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
import { usePageTitle } from "@/hooks/use-page-title";
import { ApiError } from "@/lib/api-client";
import { toastError, toastSuccess } from "@/lib/toast";

import {
  blockUser,
  createUser,
  deleteUser,
  fetchUser,
  fetchUsers,
  unblockUser,
  updateUser,
  type UserRecord,
} from "./users-api";

const PAGE_SIZE = 10;

const selectClass =
  "h-9 rounded-[8px] border border-input bg-background px-2.5 text-sm text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-50";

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

function DetailRow({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-border/60 py-2 last:border-0">
      <span className="shrink-0 text-xs text-muted-foreground">{label}</span>
      <span className="min-w-0 text-right font-mono text-xs break-all text-foreground">
        {value === null || value === undefined || value === "" ? "—" : value}
      </span>
    </div>
  );
}

export function UsersListPage() {
  usePageTitle("Users");
  const confirm = useConfirm();

  const [users, setUsers] = useState<UserRecord[]>([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"" | "active" | "blocked">("");
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const [actionId, setActionId] = useState<string | null>(null);

  const [profileUser, setProfileUser] = useState<UserRecord | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserRecord | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const response = await fetchUsers({
          page,
          page_size: PAGE_SIZE,
          search: searchQuery || undefined,
          is_active:
            statusFilter === "active" ? "true" : statusFilter === "blocked" ? "false" : undefined,
        });
        if (!active) return;
        setUsers(response.results);
        setCount(response.count);
      } catch (error) {
        if (!active) return;
        toastError(
          "Could not load users",
          error instanceof ApiError ? error.message : "Please try again.",
        );
        setUsers([]);
        setCount(0);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [page, searchQuery, statusFilter, refreshKey]);

  const reload = () => setRefreshKey((current) => current + 1);

  const resetForm = () => {
    setEmail("");
    setPassword("");
    setFirstName("");
    setLastName("");
    setPhone("");
    setPhotoFile(null);
    setPhotoPreview(null);
    setEditingUser(null);
  };

  const openCreateForm = () => {
    resetForm();
    setFormOpen(true);
  };

  const openEditForm = (user: UserRecord) => {
    setEditingUser(user);
    setEmail(user.email);
    setPassword("");
    setFirstName(user.first_name ?? "");
    setLastName(user.last_name ?? "");
    setPhone(user.phone ?? "");
    setPhotoFile(null);
    setPhotoPreview(user.photo ?? null);
    setFormOpen(true);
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

  const openProfile = async (user: UserRecord) => {
    setProfileUser(user);
    try {
      const detail = await fetchUser(user.id);
      setProfileUser(detail);
    } catch (error) {
      toastError(
        "Could not refresh profile",
        error instanceof ApiError ? error.message : "Showing cached user data.",
      );
    }
  };

  const handleSubmitForm = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      toastError("Check your details", "Enter a valid email address.");
      return;
    }
    if (!editingUser && !password) {
      toastError("Check your details", "Enter a password for the new user.");
      return;
    }

    setSubmitting(true);
    try {
      if (editingUser) {
        const photoPayload = photoFile
          ? {
              photo_base64: dataUrlToBase64(photoPreview ?? (await readFileAsDataUrl(photoFile))),
              photo_name: photoFile.name,
              photo_type: photoFile.type,
            }
          : {};
        await updateUser({
          id: editingUser.id,
          email: trimmedEmail,
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          phone: phone.trim(),
          ...photoPayload,
        });
        toastSuccess("User updated", "Profile details have been saved.");
      } else {
        await createUser({
          email: trimmedEmail,
          password,
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          phone: phone.trim(),
        });
        toastSuccess("User created", "The new account is ready.");
      }
      setFormOpen(false);
      resetForm();
      if (page !== 1 && !editingUser) {
        setPage(1);
      } else {
        reload();
      }
    } catch (error) {
      toastError(
        editingUser ? "Could not update user" : "Could not create user",
        error instanceof ApiError ? error.message : "Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleBlock = async (user: UserRecord) => {
    if (actionId) return;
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
        destructive: false,
      });
      if (!confirmed) return;
    }

    setActionId(user.id);
    try {
      if (user.is_active) {
        await blockUser(user.id, "manual");
        toastSuccess("User blocked", "The user and their devices are blocked.");
      } else {
        await unblockUser(user.id);
        toastSuccess("User unblocked", "The user can sign in again.");
      }
      reload();
    } catch (error) {
      toastError(
        user.is_active ? "Could not block user" : "Could not unblock user",
        error instanceof ApiError ? error.message : "Please try again.",
      );
    } finally {
      setActionId(null);
    }
  };

  const handleDelete = async (user: UserRecord) => {
    if (actionId) return;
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

    setActionId(user.id);
    try {
      await deleteUser(user.id);
      toastSuccess("User deleted", "The account has been removed.");
      if (users.length === 1 && page > 1) {
        setPage((current) => current - 1);
      } else {
        reload();
      }
    } catch (error) {
      toastError(
        "Could not delete user",
        error instanceof ApiError ? error.message : "Please try again.",
      );
    } finally {
      setActionId(null);
    }
  };

  const columns: DataTableColumn<UserRecord>[] = [
    {
      id: "user",
      header: "User",
      cell: (user) => (
        <div className="min-w-0 space-y-0.5 whitespace-normal">
          <div className="flex items-center gap-2">
            <span className="flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-muted font-mono text-[10px] text-muted-foreground">
              {user.photo ? (
                <img src={user.photo} alt="" className="size-full object-cover" />
              ) : (
                userInitials(user)
              )}
            </span>
            <span className="truncate text-xs font-medium text-foreground" title={user.email}>
              {user.email}
            </span>
          </div>
          <div className="flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
            <span className="inline-flex min-w-0 items-center gap-1">
              <User size={11} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
              <span className="truncate" title={user.full_name || undefined}>
                {user.full_name || "—"}
              </span>
            </span>
            <span aria-hidden="true" className="text-muted-foreground/40">
              |
            </span>
            <span className="inline-flex min-w-0 items-center gap-1">
              <Phone size={11} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
              <span className="truncate font-mono text-[10px]" title={user.phone || undefined}>
                {user.phone || "—"}
              </span>
            </span>
          </div>
        </div>
      ),
    },
    {
      id: "status",
      header: "Status",
      headerClassName: "w-[96px]",
      cell: (user) => (
        <Badge
          variant="outline"
          className={
            user.is_active
              ? "border-primary/30 bg-primary/10 text-primary"
              : "border-destructive/30 bg-destructive/10 text-destructive"
          }
        >
          {user.is_active ? "Active" : "Blocked"}
        </Badge>
      ),
    },
    {
      id: "created_at",
      header: "Created",
      headerClassName: "w-[96px]",
      cell: (user) => <DateTimeCell value={user.created_at} />,
    },
    {
      id: "actions",
      header: "Actions",
      headerClassName: "w-[156px] text-right",
      className: "w-[156px] text-right",
      cell: (user) => {
        const busy = actionId === user.id;
        const actionLabel = user.is_active ? "Block" : "Unblock";
        return (
          <div className="flex items-center justify-end gap-1">
            <Button
              type="button"
              size="icon-sm"
              variant="outline"
              disabled={Boolean(actionId)}
              onClick={() => void openProfile(user)}
              aria-label={`View profile ${user.email}`}
              title="View profile"
              className="size-8 rounded-[8px]"
            >
              <Eye size={14} strokeWidth={1.75} aria-hidden="true" />
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="outline"
              disabled={Boolean(actionId)}
              onClick={() => openEditForm(user)}
              aria-label={`Edit ${user.email}`}
              title="Edit user"
              className="size-8 rounded-[8px]"
            >
              <Pencil size={14} strokeWidth={1.75} aria-hidden="true" />
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="outline"
              disabled={Boolean(actionId)}
              onClick={() => void handleToggleBlock(user)}
              aria-label={`${actionLabel} ${user.email}`}
              title={`${actionLabel} user`}
              className={
                user.is_active
                  ? "size-8 rounded-[8px] text-destructive hover:text-destructive"
                  : "size-8 rounded-[8px] text-primary hover:text-primary"
              }
            >
              {busy ? (
                <LoaderCircle size={14} strokeWidth={1.75} className="animate-spin" aria-hidden="true" />
              ) : user.is_active ? (
                <Ban size={14} strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Unlock size={14} strokeWidth={1.75} aria-hidden="true" />
              )}
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="destructive"
              disabled={Boolean(actionId)}
              onClick={() => void handleDelete(user)}
              aria-label={`Delete ${user.email}`}
              title="Delete user"
              className="size-8 rounded-[8px]"
            >
              <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />
            </Button>
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-4">
      <div>
        <p className="font-mono text-[11px] tracking-[0.14em] text-muted-foreground uppercase">
          Workspace
        </p>
        <h1 className="mt-1 text-[32px] leading-tight font-semibold tracking-[-0.02em]">Users</h1>
        <p className="mt-1 max-w-xl text-sm text-muted-foreground">
          User accounts and workspace membership.
        </p>
      </div>

      <DataTable
        caption="Users"
        fixedLayout
        columns={columns}
        rows={users}
        getRowId={(user) => user.id}
        loading={loading}
        loadingRows={5}
        emptyTitle="No users found"
        emptyDescription="Try a different search or create a new user."
        emptyIcon={<UserPlus size={20} strokeWidth={1.75} aria-hidden="true" />}
        search={{
          fields: ["email", "first_name", "last_name", "phone"],
          placeholder: "Search users…",
          value: searchQuery,
          onValueChange: (next) => {
            setSearchQuery(next);
            setPage(1);
          },
        }}
        pagination={{
          page,
          pageSize: PAGE_SIZE,
          totalItems: count,
          onPageChange: setPage,
        }}
        toolbar={
          <>
            <select
              aria-label="Filter by user status"
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value as "" | "active" | "blocked");
                setPage(1);
              }}
              className={selectClass}
            >
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="blocked">Blocked</option>
            </select>
            <div className="ml-auto flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={reload}
                disabled={loading}
                className="h-9 gap-1.5 rounded-[8px]"
              >
                <RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />
                Refresh
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={openCreateForm}
                className="h-9 gap-1.5 rounded-[8px]"
              >
                <Plus size={14} strokeWidth={1.75} aria-hidden="true" />
                Add user
              </Button>
            </div>
          </>
        }
      />

      <Dialog
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open);
          if (!open) resetForm();
        }}
      >
        <DialogContent className="rounded-2xl border-none p-5 ring-1 ring-border sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-semibold">
              {editingUser ? (
                <Pencil size={17} strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <UserPlus size={17} strokeWidth={1.75} aria-hidden="true" />
              )}
              {editingUser ? "Edit user" : "Create user"}
            </DialogTitle>
            <DialogDescription>
              {editingUser
                ? "Update the account's profile details."
                : "Create a workspace account with a strong initial password."}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitForm} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="user-email" className="text-xs font-medium text-foreground">
                Email
              </label>
              <Input
                id="user-email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="user@example.com"
                autoComplete="off"
                disabled={submitting}
                className="h-10 rounded-[8px] bg-background text-sm"
              />
            </div>

            {!editingUser && (
              <div className="space-y-1.5">
                <label htmlFor="user-password" className="text-xs font-medium text-foreground">
                  Initial password
                </label>
                <Input
                  id="user-password"
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Strong password"
                  autoComplete="new-password"
                  disabled={submitting}
                  className="h-10 rounded-[8px] bg-background text-sm"
                />
              </div>
            )}

            {editingUser && (
              <div className="space-y-2">
                <label htmlFor="user-photo" className="text-xs font-medium text-foreground">
                  Photo
                </label>
                <div className="flex items-center gap-3">
                  <div className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-muted font-mono text-xs text-muted-foreground">
                    {photoPreview ? (
                      <img src={photoPreview} alt="Photo preview" className="size-full object-cover" />
                    ) : (
                      userInitials(editingUser)
                    )}
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={submitting}
                        onClick={() => document.getElementById("user-photo")?.click()}
                        className="h-8 rounded-[8px] text-xs"
                      >
                        Choose photo
                      </Button>
                      {photoFile && (
                        <span className="max-w-[180px] truncate text-[11px] text-muted-foreground" title={photoFile.name}>
                          {photoFile.name}
                        </span>
                      )}
                    </div>
                    <input
                      id="user-photo"
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(event) => void handlePhotoChange(event)}
                      disabled={submitting}
                      className="hidden"
                    />
                    <p className="text-[10px] text-muted-foreground">
                      PNG, JPEG or WebP · max 5 MB
                    </p>
                  </div>
                </div>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="user-first-name" className="text-xs font-medium text-foreground">
                  First name
                </label>
                <Input
                  id="user-first-name"
                  value={firstName}
                  onChange={(event) => setFirstName(event.target.value)}
                  placeholder="First name"
                  disabled={submitting}
                  className="h-10 rounded-[8px] bg-background text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="user-last-name" className="text-xs font-medium text-foreground">
                  Last name
                </label>
                <Input
                  id="user-last-name"
                  value={lastName}
                  onChange={(event) => setLastName(event.target.value)}
                  placeholder="Last name"
                  disabled={submitting}
                  className="h-10 rounded-[8px] bg-background text-sm"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="user-phone" className="text-xs font-medium text-foreground">
                Phone
              </label>
              <Input
                id="user-phone"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                placeholder="+1 555 0100"
                disabled={submitting}
                className="h-10 rounded-[8px] bg-background text-sm"
              />
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => setFormOpen(false)}
                disabled={submitting}
                className="h-9 rounded-[8px] text-xs"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submitting}
                className="h-9 rounded-[8px] text-xs font-semibold"
              >
                {submitting ? (
                  <LoaderCircle size={14} strokeWidth={1.75} className="animate-spin" aria-hidden="true" />
                ) : null}
                {editingUser ? "Save changes" : "Create user"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={profileUser !== null}
        onOpenChange={(open) => {
          if (!open) setProfileUser(null);
        }}
      >
        <DialogContent className="rounded-2xl border-none p-5 ring-1 ring-border sm:max-w-lg">
          {profileUser && (
            <>
              <DialogHeader>
                <div className="flex items-center gap-3">
                  <div className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-muted font-mono text-xs text-muted-foreground">
                    {profileUser.photo ? (
                      <img
                        src={profileUser.photo}
                        alt=""
                        className="size-full object-cover"
                      />
                    ) : (
                      userInitials(profileUser)
                    )}
                  </div>
                  <div className="min-w-0">
                    <DialogTitle className="truncate text-base font-semibold">
                      {profileUser.full_name || profileUser.email}
                    </DialogTitle>
                    <DialogDescription className="truncate">
                      {profileUser.email}
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>

              <div className="space-y-0">
                <DetailRow label="User ID" value={profileUser.id} />
                <DetailRow label="Email" value={profileUser.email} />
                <DetailRow label="Full name" value={profileUser.full_name} />
                <DetailRow label="Phone" value={profileUser.phone} />
                <DetailRow label="Role" value={profileUser.is_staff ? "Staff" : "Member"} />
                <DetailRow label="Status" value={profileUser.is_active ? "Active" : "Blocked"} />
                <DetailRow label="Created" value={profileUser.created_at} />
                <DetailRow label="Updated" value={profileUser.updated_at} />
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
