import { Ban } from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { usePageTitle } from "@/hooks/use-page-title";

export function BlockedDevicesPage() {
  usePageTitle("Blocked Devices");

  return (
    <div className="space-y-4">
      <div>
        <p className="font-mono text-[11px] tracking-[0.14em] text-muted-foreground uppercase">
          Management
        </p>
        <h1 className="mt-1 text-[32px] leading-tight font-semibold tracking-[-0.02em]">
          Blocked Devices
        </h1>
        <p className="mt-1 max-w-xl text-sm text-muted-foreground">
          Devices, users, and IP addresses blocked from accessing the workspace.
        </p>
      </div>

      <Card className="rounded-[8px]">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base font-semibold">
            <Ban size={17} strokeWidth={1.75} aria-hidden="true" />
            Blocklist
          </CardTitle>
          <CardDescription>Review and manage active access blocks.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="rounded-lg border border-dashed border-border bg-background/50 px-4 py-10 text-center">
            <p className="text-sm font-medium text-foreground">Blocklist management</p>
            <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">
              The blocklist management route is ready for the security blocklist API.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
