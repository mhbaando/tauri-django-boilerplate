import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "@tanstack/react-router";

import { registerDeviceId } from "@/lib/device-info";
import { getDeviceId } from "@/lib/device-id";
import { router } from "./router";
import "./index.css";

async function bootstrap() {
  await registerDeviceId(getDeviceId());

  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
}

void bootstrap();
