import { createFileRoute } from "@tanstack/react-router";

import { BlockedDevicesPage } from "@/apps/management/blocked-devices-page";

export const Route = createFileRoute("/_app/blocked-devices")({
  component: BlockedDevicesPage,
});
