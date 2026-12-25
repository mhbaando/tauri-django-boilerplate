import { Bug } from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { usePageTitle } from "@/hooks/use-page-title";

export function ErrorLogsPage() {
  usePageTitle("Error Logs");

  return (
    <div className="space-y-4">
      <div>
        <p className="font-mono text-[11px] tracking-[0.14em] text-muted-foreground uppercase">
          Management
        </p>
        <h1 className="mt-1 text-[32px] leading-tight font-semibold tracking-[-0.02em]">
          Error Logs
        </h1>
        <p className="mt-1 max-w-xl text-sm text-muted-foreground">
          Captured API and server errors with request context and tracebacks.
        </p>
      </div>

      <Card className="rounded-[8px]">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base font-semibold">
            <Bug size={17} strokeWidth={1.75} aria-hidden="true" />
            Error stream
          </CardTitle>
          <CardDescription>Inspect persisted backend error records.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="rounded-lg border border-dashed border-border bg-background/50 px-4 py-10 text-center">
            <p className="text-sm font-medium text-foreground">Error log viewer</p>
            <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">
              The error log route is ready for the read-only error API.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
