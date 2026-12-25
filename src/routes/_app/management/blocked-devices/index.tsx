import { createFileRoute } from "@tanstack/react-router";

import { BlockedDevicesPage } from "@/apps/management/blocked-devices/blocked-devices-page";

export const Route = createFileRoute("/_app/management/blocked-devices/")({
  component: BlockedDevicesPage,
});
