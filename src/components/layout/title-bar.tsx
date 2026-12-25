import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Copy, Minus, Square, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";

import { BrandMark } from "@/components/brand/logo";
import { APP_NAME, APP_VERSION } from "@/lib/app-meta";
import { detectDesktopPlatform, type DesktopPlatform } from "@/lib/platform";

type ControlKind = "minimize" | "maximize" | "close";

function windowControl(action: (window: ReturnType<typeof getCurrentWindow>) => Promise<void>) {
  if (!isTauri()) return;
  void action(getCurrentWindow()).catch(() => {
    // Window controls are unavailable outside the Tauri runtime.
  });
}

function ControlIcon({
  kind,
  maximized,
  compact = false,
}: {
  kind: ControlKind | "restore";
  maximized: boolean;
  compact?: boolean;
}) {
  if (kind === "minimize") {
    return <Minus size={compact ? 9 : 15} strokeWidth={compact ? 2 : 1.75} aria-hidden="true" />;
  }
  if (kind === "maximize") {
    return maximized ? (
      <Copy size={compact ? 8 : 12} strokeWidth={compact ? 2 : 1.75} aria-hidden="true" />
    ) : (
      <Square size={compact ? 8 : 11} strokeWidth={compact ? 2 : 1.75} aria-hidden="true" />
    );
  }
  if (kind === "restore") {
    return <Copy size={compact ? 8 : 12} strokeWidth={compact ? 2 : 1.75} aria-hidden="true" />;
  }
  return <X size={compact ? 9 : 16} strokeWidth={compact ? 2 : 1.75} aria-hidden="true" />;
}

function MacControl({
  kind,
  maximized,
  onAction,
}: {
  kind: ControlKind;
  maximized: boolean;
  onAction: () => void;
}) {
  const color =
    kind === "close"
      ? "bg-[#FF5F57] hover:bg-[#FF5F57]"
      : kind === "minimize"
        ? "bg-[#FEBC2E] hover:bg-[#FEBC2E]"
        : "bg-[#28C840] hover:bg-[#28C840]";
  const label =
    kind === "close"
      ? "Close window"
      : kind === "minimize"
        ? "Minimize window"
        : maximized
          ? "Restore window"
          : "Maximize window";

  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onAction}
      className="group flex size-8 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
    >
      <span
        className={`flex size-3 items-center justify-center rounded-full border border-black/10 ${color}`}
      >
        <span className="text-[#17212B]/70 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
          <ControlIcon kind={kind} maximized={maximized} compact />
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
      <div className="flex items-center gap-0.5 pr-2">
        <MacControl kind="close" maximized={maximized} onAction={onClose} />
        <MacControl kind="minimize" maximized={maximized} onAction={onMinimize} />
        <MacControl kind="maximize" maximized={maximized} onAction={onToggleMaximize} />
      </div>
    );
  }

  const buttonClass =
    platform === "linux"
      ? "flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
      : "flex h-10 w-11 items-center justify-center text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60";
  const closeClass =
    platform === "linux"
      ? "flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive hover:text-destructive-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
      : "flex h-10 w-11 items-center justify-center text-muted-foreground transition-colors hover:bg-destructive hover:text-destructive-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60";

  const controls: { kind: ControlKind; icon: ReactNode; onClick: () => void; label: string }[] = [
    {
      kind: "minimize",
      icon: <ControlIcon kind="minimize" maximized={maximized} />,
      onClick: onMinimize,
      label: "Minimize window",
    },
    {
      kind: "maximize",
      icon: <ControlIcon kind={maximized ? "restore" : "maximize"} maximized={maximized} />,
      onClick: onToggleMaximize,
      label: maximized ? "Restore window" : "Maximize window",
    },
    {
      kind: "close",
      icon: <ControlIcon kind="close" maximized={maximized} />,
      onClick: onClose,
      label: "Close window",
    },
  ];

  return (
    <div className={`flex items-center ${platform === "linux" ? "gap-1 pr-2" : ""}`}>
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
      className="flex h-10 shrink-0 items-center justify-between border-b border-border bg-card text-card-foreground select-none"
    >
      <div className="flex min-w-0 items-center gap-2 px-3">
        <BrandMark className="size-[18px] shrink-0" />
        <span className="truncate font-heading text-[13px] leading-none font-bold tracking-[-0.01em] text-foreground">
          {APP_NAME}
        </span>
        <span className="shrink-0 rounded-[4px] border border-border bg-background/60 px-1.5 py-0.5 font-mono text-[9px] leading-none text-muted-foreground">
          v{APP_VERSION}
        </span>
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
