import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useRouterState } from "@tanstack/react-router";
import { Copy, Fingerprint, Minus, Network, Square, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";

import { getSession } from "@/apps/auth/session";
import { BrandMark } from "@/components/brand/logo";
import { TitleBarThemeSwitch } from "@/components/layout/theme-switch";
import { UserMenu } from "@/components/layout/user-menu";
import { APP_NAME, APP_VERSION } from "@/lib/app-meta";
import { getDeviceInfo, type DeviceInfo } from "@/lib/device-info";
import { detectDesktopPlatform, type DesktopPlatform } from "@/lib/platform";
import { cn } from "@/lib/utils";

type ControlKind = "minimize" | "maximize" | "close";

function windowControl(action: (window: ReturnType<typeof getCurrentWindow>) => Promise<void>) {
  if (!isTauri()) return;
  void action(getCurrentWindow()).catch(() => {
    // Window controls are unavailable outside the Tauri runtime.
  });
}

function ControlIcon({ kind, maximized }: { kind: ControlKind | "restore"; maximized: boolean }) {
  if (kind === "minimize") return <Minus size={14} strokeWidth={1.75} aria-hidden="true" />;
  if (kind === "maximize") {
    return maximized ? (
      <Copy size={12} strokeWidth={1.75} aria-hidden="true" />
    ) : (
      <Square size={11} strokeWidth={1.75} aria-hidden="true" />
    );
  }
  if (kind === "restore") return <Copy size={12} strokeWidth={1.75} aria-hidden="true" />;
  return <X size={15} strokeWidth={1.75} aria-hidden="true" />;
}

function MacControl({
  label,
  colorClassName,
  onClick,
  children,
}: {
  label: string;
  colorClassName: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="group flex size-5 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
    >
      <span
        className={cn(
          "flex size-3 items-center justify-center rounded-full border border-black/10 shadow-[inset_0_0_0_0.5px_rgba(0,0,0,0.12)] transition-transform duration-100 group-active:scale-90",
          colorClassName,
        )}
      >
        <span className="text-black/55 opacity-0 transition-opacity duration-100 group-hover:opacity-100 group-focus-visible:opacity-100">
          {children}
        </span>
      </span>
    </button>
  );
}

function PlatformControls({
  platform,
  maximized,
  onMinimize,
  onToggleMaximize,
  onClose,
}: {
  platform: DesktopPlatform;
  maximized: boolean;
  onMinimize: () => void;
  onToggleMaximize: () => void;
  onClose: () => void;
}) {
  if (platform === "macos") {
    return (
      <div className="flex shrink-0 items-center gap-1.5">
        <MacControl label="Close window" colorClassName="bg-[#FF5F57]" onClick={onClose}>
          <X size={7} strokeWidth={2.25} aria-hidden="true" />
        </MacControl>
        <MacControl label="Minimize window" colorClassName="bg-[#FEBC2E]" onClick={onMinimize}>
          <Minus size={7} strokeWidth={2.25} aria-hidden="true" />
        </MacControl>
        <MacControl
          label={maximized ? "Restore window" : "Maximize window"}
          colorClassName="bg-[#28C840]"
          onClick={onToggleMaximize}
        >
          {maximized ? (
            <Copy size={6} strokeWidth={2.25} aria-hidden="true" />
          ) : (
            <Square size={6} strokeWidth={2.25} aria-hidden="true" />
          )}
        </MacControl>
      </div>
    );
  }

  const controls: {
    kind: ControlKind;
    label: string;
    icon: React.ReactNode;
    onClick: () => void;
  }[] = [
    {
      kind: "minimize",
      label: "Minimize window",
      icon: <ControlIcon kind="minimize" maximized={maximized} />,
      onClick: onMinimize,
    },
    {
      kind: "maximize",
      label: maximized ? "Restore window" : "Maximize window",
      icon: <ControlIcon kind={maximized ? "restore" : "maximize"} maximized={maximized} />,
      onClick: onToggleMaximize,
    },
    {
      kind: "close",
      label: "Close window",
      icon: <ControlIcon kind="close" maximized={maximized} />,
      onClick: onClose,
    },
  ];

  return (
    <div
      className={cn(
        "flex shrink-0 items-center",
        platform === "linux"
          ? "gap-0.5 rounded-[10px] border border-border/65 bg-card/60 p-1 shadow-sm backdrop-blur-sm"
          : "gap-1",
      )}
    >
      {controls.map((control) => {
        const isClose = control.kind === "close";
        return (
          <button
            key={control.kind}
            type="button"
            aria-label={control.label}
            title={control.label}
            onClick={control.onClick}
            className={cn(
              "flex items-center justify-center text-muted-foreground transition-all duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring/60 active:scale-95",
              platform === "linux"
                ? "size-8 rounded-[8px] hover:bg-muted hover:text-foreground"
                : "size-9 rounded-[8px] hover:bg-muted/80 hover:text-foreground",
              isClose &&
                (platform === "windows"
                  ? "hover:bg-[#E81123] hover:text-white focus-visible:bg-[#E81123] focus-visible:text-white"
                  : "hover:bg-destructive hover:text-destructive-foreground"),
            )}
          >
            {control.icon}
          </button>
        );
      })}
    </div>
  );
}

function CurrentTime() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const timeParts = new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const hour = timeParts.find((part) => part.type === "hour")?.value ?? "";
  const minute = timeParts.find((part) => part.type === "minute")?.value ?? "";
  const date = now.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "2-digit",
  });
  const colonVisible = now.getSeconds() % 2 === 0;

  return (
    <time
      dateTime={now.toISOString()}
      aria-label={`Current time ${hour}:${minute}, ${date}`}
      title={now.toLocaleString(undefined, { dateStyle: "full", timeStyle: "medium" })}
      className="pointer-events-none absolute top-1/2 left-1/2 z-10 flex -translate-x-1/2 -translate-y-1/2 items-center gap-2.5 select-none"
    >
      <span className="hidden items-center gap-1.5 sm:flex">
        <span
          aria-hidden="true"
          className="size-1.5 rounded-full bg-primary/80 shadow-[0_0_0_3px_color-mix(in_oklch,var(--primary)_12%,transparent)]"
        />
        <span className="font-mono text-[9px] font-medium tracking-[0.16em] text-muted-foreground uppercase">
          {date}
        </span>
        <span aria-hidden="true" className="mx-0.5 h-3.5 w-px bg-border/70" />
      </span>
      <span className="flex items-baseline gap-px font-mono text-[17px] leading-none font-semibold tracking-[-0.02em] text-primary tabular-nums">
        {hour}
        <span
          aria-hidden="true"
          className={cn(
            "transition-opacity duration-500",
            colonVisible ? "opacity-90" : "opacity-30",
          )}
        >
          :
        </span>
        {minute}
      </span>
    </time>
  );
}

export function TitleBar() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const hasUser = Boolean(pathname) && getSession() !== null;
  const [platform] = useState<DesktopPlatform>(() => detectDesktopPlatform());
  const [maximized, setMaximized] = useState(false);
  const [device, setDevice] = useState<DeviceInfo>({
    ip: "Unavailable",
    mac: "Unavailable",
    os: "Unavailable",
    osVersion: "Unavailable",
    appVersion: "Unavailable",
    deviceName: "Boilerplate Desktop",
  });

  useEffect(() => {
    if (!isTauri()) return;

    let active = true;
    void getDeviceInfo().then((info) => {
      if (active) setDevice(info);
    });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isTauri()) return;

    let active = true;
    let unlisten: (() => void) | undefined;
    const currentWindow = getCurrentWindow();

    void currentWindow
      .isMaximized()
      .then((value) => {
        if (active) setMaximized(value);
      })
      .catch(() => {});

    void currentWindow
      .onResized(async () => {
        try {
          const value = await currentWindow.isMaximized();
          if (active) setMaximized(value);
        } catch {
          // Ignore a resize event if the window is closing.
        }
      })
      .then((stopListening) => {
        if (active) {
          unlisten = stopListening;
        } else {
          stopListening();
        }
      })
      .catch(() => {});

    return () => {
      active = false;
      unlisten?.();
    };
  }, []);

  const handleMinimize = () => windowControl((currentWindow) => currentWindow.minimize());
  const handleToggleMaximize = () =>
    windowControl(async (currentWindow) => {
      await currentWindow.toggleMaximize();
      setMaximized(await currentWindow.isMaximized());
    });
  const handleClose = () => windowControl((currentWindow) => currentWindow.close());

  return (
    <header
      data-platform={platform}
      data-tauri-drag-region="deep"
      onDoubleClick={(event) => {
        if ((event.target as HTMLElement).closest("button")) return;
        void handleToggleMaximize();
      }}
      className="relative flex h-[52px] shrink-0 items-center justify-between gap-3 border-b border-border/75 bg-[linear-gradient(95deg,color-mix(in_oklch,var(--card)_94%,var(--primary)_6%),var(--card)_50%,color-mix(in_oklch,var(--card)_96%,var(--accent)_4%))] px-3.5 text-card-foreground shadow-[0_1px_2px_rgba(16,23,31,0.04)] select-none"
    >
      <CurrentTime />
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {platform === "macos" && (
          <PlatformControls
            platform={platform}
            maximized={maximized}
            onMinimize={handleMinimize}
            onToggleMaximize={handleToggleMaximize}
            onClose={handleClose}
          />
        )}

        <div className="flex min-w-0 items-center gap-2.5">
          <BrandMark className="size-7 shrink-0" />
          <span className="truncate font-heading text-[13px] font-bold tracking-[-0.01em] text-foreground">
            {APP_NAME}
          </span>
          <span className="shrink-0 rounded-full border border-border/65 bg-card/70 px-1.5 py-0.5 font-mono text-[9px] font-medium text-muted-foreground">
            v{APP_VERSION}
          </span>
        </div>

        <span aria-hidden="true" className="hidden h-4 w-px bg-border/70 md:block" />

        <div className="hidden min-w-0 items-center gap-1.5 md:flex">
          <span
            title={`Device IP address: ${device.ip}`}
            className="inline-flex min-w-0 items-center gap-1.5 rounded-md border border-border/55 bg-background/45 px-2 py-1 font-mono text-[10px] text-muted-foreground"
          >
            <Network size={11} strokeWidth={1.75} className="shrink-0 text-primary/80" aria-hidden="true" />
            <span className="max-w-[170px] truncate text-foreground/75">{device.ip}</span>
          </span>
          <span
            title={`Device MAC address: ${device.mac}`}
            className="inline-flex min-w-0 items-center gap-1.5 rounded-md border border-border/55 bg-background/45 px-2 py-1 font-mono text-[10px] text-muted-foreground"
          >
            <Fingerprint size={11} strokeWidth={1.75} className="shrink-0 text-primary/80" aria-hidden="true" />
            <span className="max-w-[190px] truncate text-foreground/75">{device.mac}</span>
          </span>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {hasUser && <TitleBarThemeSwitch />}
        {hasUser && <UserMenu />}
        {platform !== "macos" && (
          <PlatformControls
            platform={platform}
            maximized={maximized}
            onMinimize={handleMinimize}
            onToggleMaximize={handleToggleMaximize}
            onClose={handleClose}
          />
        )}
      </div>
    </header>
  );
}
