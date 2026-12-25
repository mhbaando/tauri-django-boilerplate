import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "@tanstack/react-router";

import { bootstrapSession } from "./apps/auth/api";
import { hasSession } from "./apps/auth/session";
import { getDeviceId } from "./lib/device-id";
import { registerDeviceId } from "./lib/device-info";
import { notifyAppReady } from "./lib/tauri-command";
import "./index.css";

async function bootstrap() {
  let target = "/login";

  try {
    await registerDeviceId(getDeviceId());
    const result = await bootstrapSession();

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

  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );

  window.requestAnimationFrame(() => {
    void notifyAppReady();
  });
}

void bootstrap();
