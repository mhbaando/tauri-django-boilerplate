import { useNavigate } from "@tanstack/react-router";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";

import { hasSession } from "@/apps/auth/session";
import { isTauriRuntime } from "@/lib/tauri-command";
import { toastError } from "@/lib/toast";

import {
  fetchPermissionsSnapshot,
  startRealtime,
  type PermissionsUpdatedPayload,
  type RealtimeStatus,
  type RealtimeStatusPayload,
  type SecurityBlockedPayload,
} from "./api";

type RealtimeContextValue = {
  status: RealtimeStatus;
  permissions: string[];
  groups: string[];
  version: number | null;
  permissionsLoaded: boolean;
  refreshPermissions: () => Promise<void>;
  hasPermission: (permission: string) => boolean;
  hasAnyPermission: (required: string[]) => boolean;
  hasAllPermissions: (required: string[]) => boolean;
};

const RealtimeContext = createContext<RealtimeContextValue | null>(null);

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const [status, setStatus] = useState<RealtimeStatus>(
    hasSession() ? "connecting" : "unauthenticated",
  );
  const [permissions, setPermissions] = useState<string[]>([]);
  const [groups, setGroups] = useState<string[]>([]);
  const [version, setVersion] = useState<number | null>(null);
  const [permissionsLoaded, setPermissionsLoaded] = useState(false);

  const refreshPermissions = useCallback(async () => {
    if (!hasSession()) {
      setPermissions([]);
      setGroups([]);
      setVersion(null);
      setPermissionsLoaded(true);
      return;
    }
    if (!isTauriRuntime()) {
      setPermissionsLoaded(true);
      return;
    }
    try {
      const snapshot = await fetchPermissionsSnapshot();
      if (snapshot) {
        setPermissions(snapshot.permissions);
        setGroups(snapshot.groups ?? []);
        setVersion(snapshot.version);
      }
    } catch {
      // Auth failures are handled by the command/session flow; keep last snapshot.
    } finally {
      setPermissionsLoaded(true);
    }
  }, []);

  const hasPermission = useCallback(
    (permission: string) => permissions.includes(permission),
    [permissions],
  );
  const hasAnyPermission = useCallback(
    (required: string[]) => required.some((permission) => permissions.includes(permission)),
    [permissions],
  );
  const hasAllPermissions = useCallback(
    (required: string[]) => required.every((permission) => permissions.includes(permission)),
    [permissions],
  );

  useEffect(() => {
    if (!isTauriRuntime()) return;

    let active = true;
    let unlisteners: UnlistenFn[] = [];

    const setup = async () => {
      const unlistenBlocked = await listen<SecurityBlockedPayload>(
        "security-blocked",
        (event) => {
          if (!active) return;
          setStatus("blocked");
          toastError(
            "Access blocked",
            event.payload.message || "This device is blocked from accessing the workspace.",
          );
          void navigate({ to: "/blocked", replace: true });
        },
      );
      const unlistenPermissions = await listen<PermissionsUpdatedPayload>(
        "permissions-updated",
        (event) => {
          if (!active) return;
          setPermissions(event.payload.permissions ?? []);
          setPermissionsLoaded(true);
          setVersion(typeof event.payload.version === "number" ? event.payload.version : null);
          // Reconcile groups and guard against a missed/stale event payload.
          void refreshPermissions();
        },
      );
      const unlistenStatus = await listen<RealtimeStatusPayload>("realtime-status", (event) => {
        if (!active) return;
        setStatus(event.payload.state);
        if (event.payload.state === "authenticated") {
          void refreshPermissions();
        } else if (event.payload.state === "unauthenticated") {
          setPermissions([]);
          setGroups([]);
          setVersion(null);
          setPermissionsLoaded(true);
        }
      });

      if (!active) {
        unlistenBlocked();
        unlistenPermissions();
        unlistenStatus();
        return;
      }

      unlisteners = [unlistenBlocked, unlistenPermissions, unlistenStatus];
      if (hasSession()) {
        void refreshPermissions();
        await startRealtime();
      }
    };

    void setup();

    return () => {
      active = false;
      for (const unlisten of unlisteners) unlisten();
    };
  }, [navigate, refreshPermissions]);

  useEffect(() => {
    const refreshOnFocus = () => {
      if (document.visibilityState === "visible") {
        void refreshPermissions();
      }
    };
    window.addEventListener("focus", refreshOnFocus);
    document.addEventListener("visibilitychange", refreshOnFocus);
    return () => {
      window.removeEventListener("focus", refreshOnFocus);
      document.removeEventListener("visibilitychange", refreshOnFocus);
    };
  }, [refreshPermissions]);

  return (
    <RealtimeContext.Provider
      value={{
        status,
        permissions,
        groups,
        version,
        permissionsLoaded,
        refreshPermissions,
        hasPermission,
        hasAnyPermission,
        hasAllPermissions,
      }}
    >
      {children}
    </RealtimeContext.Provider>
  );
}

export function useRealtime(): RealtimeContextValue {
  const context = useContext(RealtimeContext);
  if (!context) {
    throw new Error("useRealtime must be used within RealtimeProvider.");
  }
  return context;
}
