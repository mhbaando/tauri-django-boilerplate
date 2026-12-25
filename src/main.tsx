import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { RouterProvider } from "@tanstack/react-router";

import { bootstrapSession, type BootstrapResponse } from "./apps/auth/api";
import { hasSession } from "./apps/auth/session";
import { getDeviceId } from "./lib/device-id";
import { registerDeviceId } from "./lib/device-info";
import { notifyAppReady } from "./lib/tauri-command";
import "./index.css";

const BOOT_CHECK_TIMEOUT_MS = 12000;

async function resolveBootStatus(): Promise<BootstrapResponse> {
  await registerDeviceId(getDeviceId());
  return Promise.race([
    bootstrapSession(),
    new Promise<never>((_, reject) => {
      window.setTimeout(() => reject(new Error("Boot check timed out.")), BOOT_CHECK_TIMEOUT_MS);
    }),
  ]);
}

async function bootstrap() {
  let target = "/login";

  try {
    const result = await resolveBootStatus();

    if (result.status === "blocked") {
      target = "/blocked";
    } else if (result.status === "authenticated") {
      target = hasSession() ? "/" : "/login";
    }
  } catch {
    target = "/login";
  }

  if (window.location.pathname !== target) {
    window.history.replaceState(null, "", target);
  }

  const { router } = await import("./router");
  await router.load().catch(() => undefined);

  // Hidden Tauri windows can throttle requestAnimationFrame; commit synchronously
  // and reveal the main window immediately once the resolved screen is painted.
  const root = createRoot(document.getElementById("root")!);
  flushSync(() => {
    root.render(
      <StrictMode>
        <RouterProvider router={router} />
      </StrictMode>,
    );
  });

  void notifyAppReady();
}

void bootstrap();
