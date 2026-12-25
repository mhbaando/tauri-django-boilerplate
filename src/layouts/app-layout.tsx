import { PERMISSIONS } from "@/lib/permissions";
import {
  Ban,
  Bug,
  ChevronDown,
  Home,
  List,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldCheck,
  ScrollText,
  Users,
} from "lucide-react";
import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";

import { useRealtime } from "@/apps/realtime";
import { UserMenu } from "@/components/layout/user-menu";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type NavLinkProps = {
  to: string;
  label: string;
  icon?: ReactNode;
  active: boolean;
  nested?: boolean;
  collapsed: boolean;
};

function NavLink({ to, label, icon, active, nested = false, collapsed }: NavLinkProps) {
  return (
    <Link
      to={to}
      title={collapsed ? label : undefined}
      aria-label={collapsed ? label : undefined}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group relative flex w-full items-center rounded-[10px] text-left text-[13px] font-medium transition-all duration-200 outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring/60",
        collapsed
          ? "h-10 justify-center px-0"
          : nested
            ? "h-9 gap-2.5 px-2"
            : "h-10 gap-2.5 px-2.5",
        active
          ? "bg-primary/10 text-sidebar-primary shadow-[inset_0_0_0_1px_color-mix(in_oklch,var(--sidebar-primary)_16%,transparent)]"
          : "text-sidebar-foreground/70 hover:bg-sidebar-accent/80 hover:text-sidebar-foreground",
      )}
    >
      {active && !collapsed && (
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
            "flex shrink-0 items-center justify-center rounded-[8px] transition-all duration-200 group-hover:scale-[1.04]",
            collapsed ? "size-8" : nested ? "size-6" : "size-7",
            active
              ? "bg-sidebar-primary/15 text-sidebar-primary"
              : "text-muted-foreground/85 group-hover:text-sidebar-foreground",
          )}
        >
          {icon}
        </span>
      )}
      <span
        className={cn(
          "truncate transition-all duration-200 ease-out",
          collapsed ? "w-0 overflow-hidden opacity-0" : "min-w-0 flex-1 opacity-100",
        )}
      >
        {label}
      </span>
    </Link>
  );
}

function NavGroup({
  label,
  icon,
  open,
  onToggle,
  active,
  collapsed,
  children,
}: {
  label: string;
  icon: ReactNode;
  open: boolean;
  onToggle: () => void;
  active: boolean;
  collapsed: boolean;
  children: ReactNode;
}) {
  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        title={collapsed ? label : undefined}
        aria-label={collapsed ? label : undefined}
        className={cn(
          "group flex h-10 w-full items-center rounded-[10px] text-left text-[13px] font-medium transition-all duration-200 outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring/60",
          collapsed ? "justify-center px-0" : "justify-between gap-2 px-2.5",
          active
            ? "bg-sidebar-accent text-sidebar-foreground shadow-[inset_0_0_0_1px_color-mix(in_oklch,var(--sidebar-border)_75%,transparent)]"
            : "text-sidebar-foreground/70 hover:bg-sidebar-accent/80 hover:text-sidebar-foreground",
        )}
      >
        <span className={cn("flex min-w-0 items-center", collapsed ? "justify-center" : "gap-2.5")}>
          <span
            className={cn(
              "flex shrink-0 items-center justify-center rounded-[8px] transition-all duration-200 group-hover:scale-[1.04]",
              collapsed ? "size-8" : "size-7",
              active
                ? "bg-sidebar-primary/15 text-sidebar-primary"
                : "text-muted-foreground/85 group-hover:text-sidebar-foreground",
            )}
          >
            {icon}
          </span>
          <span
            className={cn(
              "truncate transition-all duration-200 ease-out",
              collapsed ? "w-0 overflow-hidden opacity-0" : "opacity-100",
            )}
          >
            {label}
          </span>
        </span>
        {!collapsed && (
          <ChevronDown
            size={15}
            strokeWidth={1.75}
            aria-hidden="true"
            className={cn(
              "shrink-0 text-muted-foreground/75 transition-transform duration-200",
              open && "rotate-180",
            )}
          />
        )}
      </button>
      {open && (
        <div
          className={cn(
            "transition-all duration-200",
            collapsed
              ? "mt-1 space-y-1"
              : "relative ml-[22px] mt-1 space-y-0.5 border-l border-sidebar-border/80 pl-3",
          )}
        >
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
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem("boilerplate-sidebar-collapsed") === "true";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(
        "boilerplate-sidebar-collapsed",
        sidebarCollapsed ? "true" : "false",
      );
    } catch {
      // Ignore storage failures; sidebar collapse still works for this session.
    }
  }, [sidebarCollapsed]);

  const isActive = (to: string) =>
    to === "/" ? pathname === "/" : pathname === to || pathname.startsWith(`${to}/`);

  return (
    <div className="flex h-full min-h-0 overflow-hidden bg-background text-foreground">
      <aside
        className={cn(
          "relative flex shrink-0 flex-col border-r border-sidebar-border/80 bg-[linear-gradient(180deg,var(--sidebar)_0%,color-mix(in_oklch,var(--sidebar)_88%,var(--background))_100%)] text-sidebar-foreground transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
          sidebarCollapsed ? "w-[76px]" : "w-[272px]",
        )}
      >
        <button
          type="button"
          onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
          aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="absolute top-5 -right-3 z-20 flex size-6 items-center justify-center rounded-full border border-sidebar-border/90 bg-background text-muted-foreground shadow-sm transition-all duration-200 hover:scale-105 hover:border-primary/50 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring/60"
        >
          {sidebarCollapsed ? (
            <PanelLeftOpen size={13} strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <PanelLeftClose size={13} strokeWidth={1.75} aria-hidden="true" />
          )}
        </button>

        <nav
          aria-label="Main navigation"
          className={cn(
            "flex-1 overflow-y-auto py-4 transition-[padding] duration-300",
            sidebarCollapsed ? "px-2.5" : "px-3",
          )}
        >
          {sidebarCollapsed ? (
            <div
              aria-hidden="true"
              className="mx-auto mb-2 h-px w-6 bg-sidebar-border/80"
            />
          ) : (
            <div className="mb-2 flex items-center gap-2 px-2">
              <span className="font-mono text-[10px] font-semibold tracking-[0.16em] text-muted-foreground/80 uppercase">
                Workspace
              </span>
              <span
                aria-hidden="true"
                className="h-px flex-1 bg-gradient-to-r from-sidebar-border to-transparent"
              />
            </div>
          )}

          <div className="space-y-1">
            <NavLink
              to="/"
              label="Home"
              icon={<Home size={17} strokeWidth={1.75} aria-hidden="true" />}
              active={isActive("/")}
              collapsed={sidebarCollapsed}
            />

            {showUsersGroup && (
              <NavGroup
                label="Users"
                icon={<Users size={17} strokeWidth={1.75} aria-hidden="true" />}
                open={usersOpen}
                onToggle={() => setUsersOpen((open) => !open)}
                active={pathname.startsWith("/users")}
                collapsed={sidebarCollapsed}
              >
                {canViewUsers && (
                  <NavLink
                    to="/users/list"
                    label="List"
                    icon={<List size={15} strokeWidth={1.75} aria-hidden="true" />}
                    active={isActive("/users/list")}
                    nested
                    collapsed={sidebarCollapsed}
                  />
                )}
                {canViewPermissions && (
                  <NavLink
                    to="/users/permissions"
                    label="Permissions"
                    icon={<ShieldCheck size={15} strokeWidth={1.75} aria-hidden="true" />}
                    active={isActive("/users/permissions")}
                    nested
                    collapsed={sidebarCollapsed}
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
                collapsed={sidebarCollapsed}
              >
                {canViewBlocked && (
                  <NavLink
                    to="/management/blocked-devices"
                    label="Blocked Devices"
                    icon={<Ban size={15} strokeWidth={1.75} aria-hidden="true" />}
                    active={isActive("/management/blocked-devices")}
                    nested
                    collapsed={sidebarCollapsed}
                  />
                )}
                {canViewAuditLogs && (
                  <NavLink
                    to="/management/audit-logs"
                    label="Audit Logs"
                    icon={<ScrollText size={15} strokeWidth={1.75} aria-hidden="true" />}
                    active={isActive("/management/audit-logs")}
                    nested
                    collapsed={sidebarCollapsed}
                  />
                )}
                {canViewErrorLogs && (
                  <NavLink
                    to="/management/error-logs"
                    label="Error Logs"
                    icon={<Bug size={15} strokeWidth={1.75} aria-hidden="true" />}
                    active={isActive("/management/error-logs")}
                    nested
                    collapsed={sidebarCollapsed}
                  />
                )}
              </NavGroup>
            )}
          </div>
        </nav>

        <div className={cn("pt-2", sidebarCollapsed ? "px-2.5 pb-3" : "p-3")}>
          {sidebarCollapsed ? (
            <div
              title={realtimeStatus === "authenticated" ? "Live connection" : "Offline"}
              className="flex justify-center rounded-[12px] border border-sidebar-border/75 bg-background/55 p-2.5 shadow-sm backdrop-blur-sm"
            >
              <span className="relative flex size-2">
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
              <span className="sr-only">
                {realtimeStatus === "authenticated" ? "Live connection" : "Offline"}
              </span>
            </div>
          ) : (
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
          )}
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
