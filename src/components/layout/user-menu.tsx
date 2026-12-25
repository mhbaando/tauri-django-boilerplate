import { PERMISSIONS } from "@/lib/permissions";
import {
  LogOut,
  Monitor,
  Moon,
  Sun,
  UserRound,
} from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { logout } from "@/apps/auth/api";
import { useRealtime } from "@/apps/realtime";
import {
  clearPendingOtp,
  clearPendingPassword,
  clearPendingPasswordResetEmail,
  clearSession,
  getSession,
} from "@/apps/auth/session";
import { fetchUsers, type UserRecord } from "@/apps/users/list/users-api";
import { useConfirm } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ApiError } from "@/lib/api-client";
import {
  applyTheme,
  getStoredTheme,
  setStoredTheme,
  THEME_CHANGE_EVENT,
  type Theme,
} from "@/lib/theme";
import { toastError, toastSuccess } from "@/lib/toast";

function initialsFor(email: string, user?: UserRecord | null): string {
  const name = `${user?.first_name ?? ""} ${user?.last_name ?? ""}`.trim();
  if (name) {
    return name
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase();
  }
  return (user?.email || email || "U").slice(0, 2).toUpperCase();
}

export function UserMenu() {
  const navigate = useNavigate();
  const confirm = useConfirm();
  const { hasPermission, permissionsLoaded } = useRealtime();
  const canViewProfile = permissionsLoaded && hasPermission(PERMISSIONS.users.view);
  const [session] = useState(() => getSession());
  const email = session?.email ?? "";
  const [currentUser, setCurrentUser] = useState<UserRecord | null>(null);
  const [theme, setTheme] = useState<Theme>(() => getStoredTheme());
  const [locking, setLocking] = useState(false);

  useEffect(() => {
    if (!email || !canViewProfile) return;
    let active = true;
    const load = async () => {
      try {
        const response = await fetchUsers({ search: email, page_size: 10 });
        if (!active) return;
        const exact = response.results.find(
          (candidate) => candidate.email.toLowerCase() === email.toLowerCase(),
        );
        setCurrentUser(exact ?? null);
      } catch {
        // Profile lookup is best-effort; fall back to session email initials.
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [email, canViewProfile]);

  useEffect(() => {
    const syncTheme = () => setTheme(getStoredTheme());
    window.addEventListener(THEME_CHANGE_EVENT, syncTheme);
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onSystemChange = () => {
      if (getStoredTheme() === "system") {
        applyTheme("system");
      }
    };
    media.addEventListener("change", onSystemChange);
    return () => {
      window.removeEventListener(THEME_CHANGE_EVENT, syncTheme);
      media.removeEventListener("change", onSystemChange);
    };
  }, []);

  const changeTheme = (next: Theme) => {
    setStoredTheme(next);
    setTheme(next);
  };

  const displayName = currentUser?.full_name || email || "User";
  const initials = initialsFor(email, currentUser);

  const signOut = async () => {
    if (locking) return;
    const confirmed = await confirm({
      title: "Sign out?",
      description: (
        <>
          Sign out of this device and clear your local session? You will need to sign in again to
          access the workspace.
        </>
      ),
      confirmLabel: "Sign out",
      destructive: false,
    });
    if (!confirmed) return;

    setLocking(true);
    try {
      await logout();
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.message
          : "Could not clear the stored session. Please try again.";
      toastError("Sign out failed", message);
      setLocking(false);
      return;
    }

    clearSession();
    clearPendingOtp();
    clearPendingPassword();
    clearPendingPasswordResetEmail();
    toastSuccess("Signed out", "Your local session was cleared.");
    setLocking(false);
    void navigate({ to: "/login", replace: true });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          className="size-9 rounded-full border-0 bg-transparent p-0 shadow-none hover:bg-transparent focus-visible:ring-2 focus-visible:ring-ring/60 aria-expanded:bg-transparent"
          aria-label="Open account menu"
          title="Account menu"
        >
          <span className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted font-mono text-[10px] text-muted-foreground">
            {currentUser?.photo ? (
              <img
                src={currentUser.photo}
                alt=""
                className="size-full object-cover"
              />
            ) : (
              initials
            )}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={8}
        className="w-72 rounded-2xl p-2 shadow-[0_18px_50px_-20px_rgba(16,23,31,0.35)] ring-1 ring-border/70"
      >
        <DropdownMenuLabel className="p-0 font-normal">
          <div className="flex items-center gap-3 rounded-xl border border-border/55 bg-muted/35 p-3">
            <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted font-mono text-xs text-muted-foreground">
              {currentUser?.photo ? (
                <img
                  src={currentUser.photo}
                  alt=""
                  className="size-full object-cover"
                />
              ) : (
                initials
              )}
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold text-foreground">
                {currentUser?.full_name || displayName}
              </div>
              <div
                className="mt-0.5 truncate text-xs text-muted-foreground"
                title={email}
              >
                {email || "—"}
              </div>
            </div>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator className="my-2" />
        {currentUser && canViewProfile && (
          <DropdownMenuItem
            className="h-10 gap-2.5 rounded-[10px] px-3 text-[13px]"
            onSelect={() =>
              void navigate({
                to: "/users/$userId",
                params: { userId: currentUser.id },
              })
            }
          >
            <UserRound size={15} strokeWidth={1.75} aria-hidden="true" />
            My profile
          </DropdownMenuItem>
        )}
        <DropdownMenuSub>
          <DropdownMenuSubTrigger className="h-10 gap-2.5 rounded-[10px] px-3 text-[13px]">
            {theme === "dark" ? (
              <Moon size={15} strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Sun size={15} strokeWidth={1.75} aria-hidden="true" />
            )}
            Appearance
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="w-44 rounded-xl p-1.5">
            <DropdownMenuRadioGroup
              value={theme}
              onValueChange={(value) => changeTheme(value as Theme)}
            >
              <DropdownMenuRadioItem
                value="light"
                className="h-9 gap-2 rounded-[8px] pr-8 pl-3 text-xs"
              >
                <Sun size={14} strokeWidth={1.75} aria-hidden="true" />
                Light
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem
                value="dark"
                className="h-9 gap-2 rounded-[8px] pr-8 pl-3 text-xs"
              >
                <Moon size={14} strokeWidth={1.75} aria-hidden="true" />
                Dark
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem
                value="system"
                className="h-9 gap-2 rounded-[8px] pr-8 pl-3 text-xs"
              >
                <Monitor size={14} strokeWidth={1.75} aria-hidden="true" />
                System
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSeparator className="my-2" />
        <DropdownMenuItem
          className="h-10 gap-2.5 rounded-[10px] px-3 text-[13px]"
          onSelect={() => void signOut()}
          disabled={locking}
        >
          <LogOut size={15} strokeWidth={1.75} aria-hidden="true" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
