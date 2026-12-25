import { PERMISSIONS } from "@/lib/permissions";
import {
  Ban,
  Bug,
  ChevronDown,
  Home,
  List,
  Search,
  Settings,
  ShieldCheck,
  ScrollText,
  Users,
} from "lucide-react";
import { Link, useRouterState } from "@tanstack/react-router";
import { useState } from "react";
import type { ReactNode } from "react";

import { useRealtime } from "@/apps/realtime";
import { UserMenu } from "@/components/layout/user-menu";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type NavLinkProps = {
  to: string;
  label: string;
  icon?: ReactNode;
  active: boolean;
  nested?: boolean;
};

function NavLink({ to, label, icon, active, nested = false }: NavLinkProps) {
  return (
    <Link
      to={to}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group relative flex w-full items-center gap-2.5 rounded-[10px] text-left text-[13px] font-medium transition-all duration-150 outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring/60",
        nested ? "h-9 px-2" : "h-10 px-2.5",
        active
          ? "bg-primary/10 text-sidebar-primary shadow-[inset_0_0_0_1px_color-mix(in_oklch,var(--sidebar-primary)_16%,transparent)]"
          : "text-sidebar-foreground/70 hover:bg-sidebar-accent/80 hover:text-sidebar-foreground",
      )}
    >
      {active && (
        <span
          aria-hidden="true"
          className={cn(
            "absolute top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-full bg-sidebar-primary",
            nested ? "-left-[13px]" : "left-0",
          )}
        />
      )}
      {icon && (
        <span
          className={cn(
            "flex shrink-0 items-center justify-center rounded-[8px] transition-colors",
            nested ? "size-6" : "size-7",
            active
              ? "bg-sidebar-primary/15 text-sidebar-primary"
              : "text-muted-foreground/85 group-hover:text-sidebar-foreground",
          )}
        >
          {icon}
        </span>
      )}
      <span className="truncate">{label}</span>
    </Link>
  );
}

function NavGroup({
  label,
  icon,
  open,
  onToggle,
  active,
  children,
}: {
  label: string;
  icon: ReactNode;
  open: boolean;
  onToggle: () => void;
  active: boolean;
  children: ReactNode;
}) {
  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className={cn(
          "group flex h-10 w-full items-center justify-between gap-2 rounded-[10px] px-2.5 text-left text-[13px] font-medium transition-all duration-150 outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring/60",
          active
            ? "bg-sidebar-accent text-sidebar-foreground shadow-[inset_0_0_0_1px_color-mix(in_oklch,var(--sidebar-border)_75%,transparent)]"
            : "text-sidebar-foreground/70 hover:bg-sidebar-accent/80 hover:text-sidebar-foreground",
        )}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <span
            className={cn(
              "flex size-7 shrink-0 items-center justify-center rounded-[8px] transition-colors",
              active
                ? "bg-sidebar-primary/15 text-sidebar-primary"
                : "text-muted-foreground/85 group-hover:text-sidebar-foreground",
            )}
          >
            {icon}
          </span>
          <span className="truncate">{label}</span>
        </span>
        <ChevronDown
          size={15}
          strokeWidth={1.75}
          aria-hidden="true"
          className={cn(
            "shrink-0 text-muted-foreground/75 transition-transform duration-200",
            open && "rotate-180",
          )}
        />
      </button>
      {open && (
        <div className="relative ml-[22px] mt-1 space-y-0.5 border-l border-sidebar-border/80 pl-3">
          {children}
        </div>
      )}
    </div>
  );
}

export function AppLayout({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { status: realtimeStatus, hasPermission } = useRealtime();
  const canViewUsers = hasPermission(PERMISSIONS.users.view);
  const canViewPermissions = hasPermission(PERMISSIONS.permissions.viewGroup);
  const showUsersGroup = canViewUsers || canViewPermissions;
  const canViewBlocked = hasPermission(PERMISSIONS.security.viewBlocklist);
  const canViewAuditLogs = hasPermission(PERMISSIONS.audit.viewLogs);
  const canViewErrorLogs = hasPermission(PERMISSIONS.audit.viewErrors);
  const showManagementGroup = canViewBlocked || canViewAuditLogs || canViewErrorLogs;
  const [usersOpen, setUsersOpen] = useState(true);
  const [managementOpen, setManagementOpen] = useState(true);

  const isActive = (to: string) =>
    to === "/" ? pathname === "/" : pathname === to || pathname.startsWith(`${to}/`);

  return (
    <div className="flex h-full min-h-0 overflow-hidden bg-background text-foreground">
      <aside className="relative flex w-[272px] shrink-0 flex-col border-r border-sidebar-border/80 bg-[linear-gradient(180deg,var(--sidebar)_0%,color-mix(in_oklch,var(--sidebar)_88%,var(--background))_100%)] text-sidebar-foreground">
        <div className="px-4 pt-4 pb-2">
          <div className="relative">
            <Search
              size={15}
              strokeWidth={1.75}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground/80"
              aria-hidden="true"
            />
            <Input
              type="search"
              placeholder="Search workspace…"
              aria-label="Search"
              className="h-10 rounded-[10px] border-sidebar-border/75 bg-background/65 pr-3 pl-9 text-xs shadow-none placeholder:text-muted-foreground/70 focus-visible:bg-background"
            />
          </div>
        </div>

        <nav aria-label="Main navigation" className="flex-1 overflow-y-auto px-3 py-3">
          <div className="mb-2 flex items-center gap-2 px-2">
            <span className="font-mono text-[10px] font-semibold tracking-[0.16em] text-muted-foreground/80 uppercase">
              Workspace
            </span>
            <span
              aria-hidden="true"
              className="h-px flex-1 bg-gradient-to-r from-sidebar-border to-transparent"
            />
          </div>

          <div className="space-y-1">
            <NavLink
              to="/"
              label="Home"
              icon={<Home size={17} strokeWidth={1.75} aria-hidden="true" />}
              active={isActive("/")}
            />

            {showUsersGroup && (
              <NavGroup
                label="Users"
                icon={<Users size={17} strokeWidth={1.75} aria-hidden="true" />}
                open={usersOpen}
                onToggle={() => setUsersOpen((open) => !open)}
                active={pathname.startsWith("/users")}
              >
                {canViewUsers && (
                  <NavLink
                    to="/users/list"
                    label="List"
                    icon={<List size={15} strokeWidth={1.75} aria-hidden="true" />}
                    active={isActive("/users/list")}
                    nested
                  />
                )}
                {canViewPermissions && (
                  <NavLink
                    to="/users/permissions"
                    label="Permissions"
                    icon={<ShieldCheck size={15} strokeWidth={1.75} aria-hidden="true" />}
                    active={isActive("/users/permissions")}
                    nested
                  />
                )}
              </NavGroup>
            )}

            {showManagementGroup && (
              <NavGroup
                label="Management"
                icon={<Settings size={17} strokeWidth={1.75} aria-hidden="true" />}
                open={managementOpen}
                onToggle={() => setManagementOpen((open) => !open)}
                active={isActive("/management")}
              >
                {canViewBlocked && (
                  <NavLink
                    to="/management/blocked-devices"
                    label="Blocked Devices"
                    icon={<Ban size={15} strokeWidth={1.75} aria-hidden="true" />}
                    active={isActive("/management/blocked-devices")}
                    nested
                  />
                )}
                {canViewAuditLogs && (
                  <NavLink
                    to="/management/audit-logs"
                    label="Audit Logs"
                    icon={<ScrollText size={15} strokeWidth={1.75} aria-hidden="true" />}
                    active={isActive("/management/audit-logs")}
                    nested
                  />
                )}
                {canViewErrorLogs && (
                  <NavLink
                    to="/management/error-logs"
                    label="Error Logs"
                    icon={<Bug size={15} strokeWidth={1.75} aria-hidden="true" />}
                    active={isActive("/management/error-logs")}
                    nested
                  />
                )}
              </NavGroup>
            )}
          </div>
        </nav>

        <div className="p-3 pt-2">
          <div className="rounded-[12px] border border-sidebar-border/75 bg-background/55 p-3 shadow-sm backdrop-blur-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex min-w-0 items-center gap-2">
                <span className="relative flex size-2 shrink-0">
                  {realtimeStatus === "authenticated" && (
                    <span
                      aria-hidden="true"
                      className="absolute inline-flex size-full animate-ping rounded-full bg-primary opacity-40"
                    />
                  )}
                  <span
                    aria-hidden="true"
                    className={cn(
                      "relative inline-flex size-2 rounded-full",
                      realtimeStatus === "authenticated"
                        ? "bg-primary"
                        : realtimeStatus === "blocked"
                          ? "bg-destructive"
                          : "bg-muted-foreground",
                    )}
                  />
                </span>
                <span className="flex min-w-0 flex-col leading-tight">
                  <span className="truncate text-[11px] font-semibold text-foreground">
                    {realtimeStatus === "authenticated" ? "Live connection" : "Offline"}
                  </span>
                  <span className="truncate font-mono text-[9px] tracking-[0.08em] text-muted-foreground uppercase">
                    Realtime security
                  </span>
                </span>
              </span>
              <Badge
                variant="outline"
                className="shrink-0 border-sidebar-border/80 bg-background/60 px-1.5 font-mono text-[9px] text-muted-foreground"
              >
                v0.1.0
              </Badge>
            </div>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-border px-6">
          <div className="flex items-center gap-2 font-mono text-xs tracking-[0.08em] text-muted-foreground uppercase">
            <span>Workspace</span>
            <span aria-hidden="true">/</span>
            <span className="text-foreground">
              {pathname === "/"
                ? "Home"
                : pathname.startsWith("/users/permissions")
                  ? "Users / Permissions"
                  : pathname.startsWith("/users/list")
                    ? "Users / List"
                    : pathname.startsWith("/users/")
                      ? "Users / Profile"
                      : pathname === "/management/blocked-devices"
                      ? "Management / Blocked Devices"
                      : pathname === "/management/audit-logs"
                        ? "Management / Audit Logs"
                        : pathname === "/management/error-logs"
                          ? "Management / Error Logs"
                          : "Home"}
            </span>
          </div>
          <UserMenu />
        </header>

        <main className="min-h-0 flex-1 overflow-y-auto px-4 py-5">
          <div className="w-full">{children}</div>
        </main>
      </div>
    </div>
  );
}
