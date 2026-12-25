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

type NavLinkProps = {
  to: string;
  label: string;
  icon?: ReactNode;
  active: boolean;
  nested?: boolean;
};

function navLinkClass(active: boolean, nested = false) {
  return [
    "flex h-9 w-full items-center gap-2.5 rounded-md text-left text-sm font-medium transition-colors",
    nested ? "pl-7 pr-2.5" : "px-2.5",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring/60",
    active
      ? "bg-sidebar-accent text-sidebar-accent-foreground"
      : "text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
  ].join(" ");
}

function NavLink({ to, label, icon, active, nested = false }: NavLinkProps) {
  return (
    <Link
      to={to}
      aria-current={active ? "page" : undefined}
      className={navLinkClass(active, nested)}
    >
      {icon}
      <span>{label}</span>
    </Link>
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
      <aside className="flex w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground">
        <div className="p-3">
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

        <nav aria-label="Main navigation" className="flex-1 overflow-y-auto px-3 py-2">
          <div>
            <p className="mb-1.5 px-2.5 font-mono text-[10px] font-medium tracking-[0.14em] text-muted-foreground uppercase">
              Workspace
            </p>
            <div className="space-y-0.5">
              <NavLink
                to="/"
                label="Home"
                icon={<Home size={19} strokeWidth={1.75} aria-hidden="true" />}
                active={isActive("/")}
              />

              {showUsersGroup && (
              <div>
                <button
                  type="button"
                  onClick={() => setUsersOpen((open) => !open)}
                  aria-expanded={usersOpen}
                  className={[
                    "flex h-9 w-full items-center justify-between gap-2 rounded-md px-2.5 text-left text-sm font-medium transition-colors",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring/60",
                    pathname.startsWith("/users")
                      ? "text-sidebar-accent-foreground"
                      : "text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                  ].join(" ")}
                >
                  <span className="flex items-center gap-2.5">
                    <Users size={19} strokeWidth={1.75} aria-hidden="true" />
                    Users
                  </span>
                  <ChevronDown
                    size={15}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className={`transition-transform ${usersOpen ? "rotate-180" : ""}`}
                  />
                </button>
                {usersOpen && (
                  <div className="mt-0.5 space-y-0.5">
                    {canViewUsers && (
                    <NavLink
                      to="/users/list"
                      label="List"
                      icon={<List size={17} strokeWidth={1.75} aria-hidden="true" />}
                      active={isActive("/users/list")}
                      nested
                    />
                    )}
                    {canViewPermissions && (
                    <NavLink
                      to="/users/permissions"
                      label="Permissions"
                      icon={<ShieldCheck size={17} strokeWidth={1.75} aria-hidden="true" />}
                      active={isActive("/users/permissions")}
                      nested
                    />
                    )}
                  </div>
                )}
              </div>
              )}

              {showManagementGroup && (
              <div>
                <button
                  type="button"
                  onClick={() => setManagementOpen((open) => !open)}
                  aria-expanded={managementOpen}
                  className={[
                    "flex h-9 w-full items-center justify-between gap-2 rounded-md px-2.5 text-left text-sm font-medium transition-colors",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring/60",
                    isActive("/management")
                      ? "text-sidebar-accent-foreground"
                      : "text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                  ].join(" ")}
                >
                  <span className="flex items-center gap-2.5">
                    <Settings size={19} strokeWidth={1.75} aria-hidden="true" />
                    Management
                  </span>
                  <ChevronDown
                    size={15}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className={`transition-transform ${managementOpen ? "rotate-180" : ""}`}
                  />
                </button>
                {managementOpen && (
                  <div className="mt-0.5 space-y-0.5">
                    {canViewBlocked && (
                    <NavLink
                      to="/management/blocked-devices"
                      label="Blocked Devices"
                      icon={<Ban size={17} strokeWidth={1.75} aria-hidden="true" />}
                      active={isActive("/management/blocked-devices")}
                      nested
                    />
                    )}
                    {canViewAuditLogs && (
                    <NavLink
                      to="/management/audit-logs"
                      label="Audit Logs"
                      icon={<ScrollText size={17} strokeWidth={1.75} aria-hidden="true" />}
                      active={isActive("/management/audit-logs")}
                      nested
                    />
                    )}
                    {canViewErrorLogs && (
                    <NavLink
                      to="/management/error-logs"
                      label="Error Logs"
                      icon={<Bug size={17} strokeWidth={1.75} aria-hidden="true" />}
                      active={isActive("/management/error-logs")}
                      nested
                    />
                    )}
                  </div>
                )}
              </div>
              )}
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
