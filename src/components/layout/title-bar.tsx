import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Copy, Fingerprint, Minus, Network, Square, X } from "lucide-react";
import { useEffect, useState } from "react";

import { BrandMark } from "@/components/brand/logo";
import { APP_NAME, APP_VERSION } from "@/lib/app-meta";
import { getDeviceInfo, type DeviceInfo } from "@/lib/device-info";
import { detectDesktopPlatform, type DesktopPlatform } from "@/lib/platform";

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
  const buttonClass =
    platform === "macos"
      ? "flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
      : platform === "linux"
        ? "flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
        : "flex h-12 w-11 items-center justify-center text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60";
  const closeClass =
    platform === "macos"
      ? "flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-[#FF5F57] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
      : platform === "linux"
        ? "flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive hover:text-destructive-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
        : "flex h-12 w-11 items-center justify-center text-muted-foreground transition-colors hover:bg-destructive hover:text-destructive-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60";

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
      className={
        platform === "macos"
          ? "flex items-center gap-0.5 pr-2"
          : platform === "linux"
            ? "flex items-center gap-1 pr-2"
            : "flex items-center"
      }
    >
      {controls.map((control) => (
        <button
          key={control.kind}
          type="button"
          aria-label={control.label}
          title={control.label}
          onClick={control.onClick}
          className={control.kind === "close" ? closeClass : buttonClass}
        >
          {control.icon}
        </button>
      ))}
    </div>
  );
}

export function TitleBar() {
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

  const handleMinimize = () =>
    windowControl((currentWindow) => currentWindow.minimize());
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
      className="flex h-12 shrink-0 items-center justify-between border-b border-border bg-card text-card-foreground select-none"
    >
      <div className="flex min-w-0 items-center gap-2.5 px-3">
        <BrandMark className="size-6 shrink-0" />
        <div className="flex min-w-0 flex-col justify-center gap-1 leading-none">
          <span className="truncate font-heading text-[13px] font-bold tracking-[-0.01em] text-foreground">
            {APP_NAME}
          </span>
          <div className="flex min-w-0 items-center gap-1.5 font-mono text-[9px] leading-none text-muted-foreground">
            <span className="shrink-0">v{APP_VERSION}</span>
            <span aria-hidden="true" className="text-muted-foreground/40">
              |
            </span>
            <span
              className="inline-flex min-w-0 items-center gap-1"
              title="Device IP address"
            >
              <Network size={10} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
              <span className="truncate">{device.ip}</span>
            </span>
            <span aria-hidden="true" className="text-muted-foreground/40">
              |
            </span>
            <span
              className="inline-flex min-w-0 items-center gap-1"
              title="Device MAC address"
            >
              <Fingerprint size={10} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
              <span className="truncate">{device.mac}</span>
            </span>
          </div>
        </div>
      </div>

      <PlatformControls
        platform={platform}
        maximized={maximized}
        onMinimize={handleMinimize}
        onToggleMaximize={handleToggleMaximize}
        onClose={handleClose}
      />
    </header>
  );
}
