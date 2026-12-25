import {
  Database,
  Folder,
  Home,
  LockKeyhole,
  Search,
  Server,
  Settings,
  Terminal,
  User,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { BrandLockup } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { logout } from "@/apps/auth/api";
import { useRealtime } from "@/apps/realtime";
import {
  clearPendingOtp,
  clearPendingPassword,
  clearPendingPasswordResetEmail,
  clearSession,
} from "@/apps/auth/session";
import { ApiError } from "@/lib/api-client";
import { toastError, toastSuccess } from "@/lib/toast";

type NavItem = {
  label: string;
  icon: LucideIcon;
  active?: boolean;
};

const workspaceItems: NavItem[] = [
  { label: "Home", icon: Home, active: true },
  { label: "Projects", icon: Folder },
  { label: "Database", icon: Database },
  { label: "Server", icon: Server },
];

const toolItems: NavItem[] = [
  { label: "Terminal", icon: Terminal },
  { label: "Users", icon: User },
  { label: "Settings", icon: Settings },
];

function NavButton({ label, icon: Icon, active = false }: NavItem) {
  return (
    <button
      type="button"
      aria-current={active ? "page" : undefined}
      className={[
        "flex h-9 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-sm font-medium transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring/60",
        active
          ? "bg-sidebar-accent text-sidebar-accent-foreground"
          : "text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
      ].join(" ")}
    >
      <Icon size={19} strokeWidth={1.75} aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}

export function AppLayout({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const { status: realtimeStatus } = useRealtime();

  const lockWorkspace = async () => {
    try {
      await logout();
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.message
          : "Could not clear the stored session. Please try again.";
      toastError("Lock failed", message);
      return;
    }

    clearSession();
    clearPendingOtp();
    clearPendingPassword();
    clearPendingPasswordResetEmail();
    toastSuccess("Workspace locked", "Your local session was cleared.");
    void navigate({ to: "/login", replace: true });
  };

  return (
    <div className="flex h-full min-h-0 overflow-hidden bg-background text-foreground">
      <aside className="flex w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground">
        <div className="flex h-16 items-center px-4">
          <BrandLockup />
        </div>

        <div className="px-3 pb-3">
          <div className="relative">
            <Search
              size={16}
              strokeWidth={1.75}
              className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              placeholder="Search"
              aria-label="Search"
              className="h-9 bg-background pl-8 text-sm"
            />
          </div>
        </div>

        <nav aria-label="Main navigation" className="flex-1 space-y-5 overflow-y-auto px-3 py-2">
          <div>
            <p className="mb-1.5 px-2.5 font-mono text-[10px] font-medium tracking-[0.14em] text-muted-foreground uppercase">
              Workspace
            </p>
            <div className="space-y-0.5">
              {workspaceItems.map((item) => (
                <NavButton key={item.label} {...item} />
              ))}
            </div>
          </div>

          <div>
            <p className="mb-1.5 px-2.5 font-mono text-[10px] font-medium tracking-[0.14em] text-muted-foreground uppercase">
              Tools
            </p>
            <div className="space-y-0.5">
              {toolItems.map((item) => (
                <NavButton key={item.label} {...item} />
              ))}
            </div>
          </div>
        </nav>

        <div className="border-t border-sidebar-border p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <span
                aria-hidden="true"
                className={`size-1.5 rounded-full ${
                  realtimeStatus === "authenticated"
                    ? "bg-primary"
                    : realtimeStatus === "blocked"
                      ? "bg-destructive"
                      : "bg-muted-foreground"
                }`}
              />
              {realtimeStatus === "authenticated" ? "Live" : "Offline"}
            </span>
            <Badge variant="outline" className="font-mono text-[10px]">
              v0.1.0
            </Badge>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-border px-6">
          <div className="flex items-center gap-2 font-mono text-xs tracking-[0.08em] text-muted-foreground uppercase">
            <span>Workspace</span>
            <span aria-hidden="true">/</span>
            <span className="text-foreground">Home</span>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="hidden font-mono text-[10px] sm:inline-flex">
              Tauri v2
            </Badge>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => void lockWorkspace()}
              aria-label="Lock workspace"
              title="Lock workspace"
            >
              <LockKeyhole size={17} strokeWidth={1.75} />
            </Button>
            <ThemeToggle />
          </div>
        </header>

        <main className="min-h-0 flex-1 overflow-y-auto p-6">
          <div className="mx-auto w-full max-w-6xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
