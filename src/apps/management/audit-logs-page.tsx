import { ScrollText } from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { usePageTitle } from "@/hooks/use-page-title";

export function AuditLogsPage() {
  usePageTitle("Audit Logs");

  return (
    <div className="space-y-4">
      <div>
        <p className="font-mono text-[11px] tracking-[0.14em] text-muted-foreground uppercase">
          Management
        </p>
        <h1 className="mt-1 text-[32px] leading-tight font-semibold tracking-[-0.02em]">
          Audit Logs
        </h1>
        <p className="mt-1 max-w-xl text-sm text-muted-foreground">
          Append-only audit trail for security and data-changing actions.
        </p>
      </div>

      <Card className="rounded-[8px]">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base font-semibold">
            <ScrollText size={17} strokeWidth={1.75} aria-hidden="true" />
            Audit trail
          </CardTitle>
          <CardDescription>Inspect request, auth, and permission activity.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="rounded-lg border border-dashed border-border bg-background/50 px-4 py-10 text-center">
            <p className="text-sm font-medium text-foreground">Audit log viewer</p>
            <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">
              The audit log route is ready for the read-only audit API.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
