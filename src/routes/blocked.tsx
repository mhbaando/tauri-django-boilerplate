import { createFileRoute } from "@tanstack/react-router";

import { BlockedPage } from "@/apps/blocked/blocked-page";

export const Route = createFileRoute("/blocked")({
  component: BlockedPage,
});
