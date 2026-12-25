import { LoaderCircle, ShieldAlert } from "lucide-react";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { useRealtime } from "@/apps/realtime";
import { Button } from "@/components/ui/button";

function requirementMet(
  permission: string,
  hasPermission: (value: string) => boolean,
): boolean {
  return hasPermission(permission);
}

export function PermissionGate({
  permission,
  permissions,
  requireAll = false,
  fallback = null,
  loadingFallback = null,
  children,
}: {
  permission?: string;
  permissions?: string[];
  requireAll?: boolean;
  fallback?: ReactNode;
  loadingFallback?: ReactNode;
  children: ReactNode;
}) {
  const { permissionsLoaded, hasPermission } = useRealtime();
  if (!permissionsLoaded) return <>{loadingFallback}</>;

  const required = permissions ?? (permission ? [permission] : []);
  if (required.length === 0) return <>{children}</>;
  const allowed = requireAll
    ? required.every((value) => requirementMet(value, hasPermission))
    : required.some((value) => requirementMet(value, hasPermission));
  return <>{allowed ? children : fallback}</>;
}

function AccessDenied({ permission }: { permission?: string }) {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center gap-3 rounded-[12px] border border-border bg-card px-6 py-12 text-center shadow-sm">
      <span className="flex size-12 items-center justify-center rounded-[14px] border border-destructive/25 bg-destructive/10 text-destructive">
        <ShieldAlert size={22} strokeWidth={1.75} aria-hidden="true" />
      </span>
      <div>
        <p className="font-mono text-[10px] tracking-[0.14em] text-muted-foreground uppercase">
          Permission required
        </p>
        <h1 className="mt-1 text-lg font-semibold tracking-[-0.01em] text-foreground">
          Access denied
        </h1>
        <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">
          You don&apos;t have permission to view this area. Ask an administrator to grant the
          required permission.
        </p>
        {permission && (
          <p className="mt-2 inline-flex rounded-[6px] border border-border bg-muted px-2 py-1 font-mono text-[10px] text-muted-foreground">
            {permission}
          </p>
        )}
      </div>
      <Button asChild size="sm" variant="outline" className="h-9 rounded-[8px] text-xs">
        <Link to="/">Back to Home</Link>
      </Button>
    </div>
  );
}

export function RequirePermission({
  permission,
  children,
}: {
  permission: string;
  children: ReactNode;
}) {
  const { permissionsLoaded, hasPermission } = useRealtime();
  if (!permissionsLoaded) {
    return (
      <div className="flex items-center justify-center gap-2 py-20 text-sm text-muted-foreground">
        <LoaderCircle
          size={16}
          strokeWidth={1.75}
          className="animate-spin"
          aria-hidden="true"
        />
        Checking permissions…
      </div>
    );
  }
  if (!hasPermission(permission)) {
    return <AccessDenied permission={permission} />;
  }
  return <>{children}</>;
}
