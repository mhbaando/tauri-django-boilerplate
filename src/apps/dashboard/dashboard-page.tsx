import { Check } from "lucide-react";

import { BrandMark } from "@/components/brand/logo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { useRealtime, type RealtimeStatus } from "@/apps/realtime";
import { usePageTitle } from "@/hooks/use-page-title";

const palette = [
  { name: "Ink", light: "#17212B", dark: "#EEF1F3" },
  { name: "Canvas", light: "#EEF1F3", dark: "#10171F" },
  { name: "Surface", light: "#FFFFFF", dark: "#17212B" },
  { name: "Primary", light: "#1F6F54", dark: "#3FAE82" },
  { name: "Danger", light: "#B4481F", dark: "#F08A5D" },
  { name: "Amber", light: "#F2B632", dark: "#F2B632" },
];

const realtimeStatusLabel: Record<RealtimeStatus, string> = {
  connecting: "Connecting",
  authenticated: "Live",
  disconnected: "Reconnecting",
  blocked: "Blocked",
  unauthenticated: "Signed out",
};

function LiveSecurityCard() {
  const { status, permissions, groups, version, refreshPermissions } = useRealtime();

  return (
    <Card className="col-span-12 rounded-[8px] md:col-span-5">
      <CardHeader>
        <CardTitle className="text-base font-semibold">Live security</CardTitle>
        <CardDescription>
          Permissions and device blocking update over the Rust WebSocket channel.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background/50 px-3 py-2.5">
          <div className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className={`size-2 rounded-full ${
                status === "authenticated"
                  ? "bg-primary"
                  : status === "blocked"
                    ? "bg-destructive"
                    : "bg-muted-foreground"
              }`}
            />
            <span className="text-xs font-medium">Realtime channel</span>
          </div>
          <Badge
            variant={status === "authenticated" ? "default" : "outline"}
            className="font-mono text-[10px]"
          >
            {realtimeStatusLabel[status]}
          </Badge>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-muted-foreground">Permissions version</span>
            <span className="font-mono text-foreground">{version ?? "—"}</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {permissions.length > 0 ? (
              permissions.slice(0, 12).map((permission) => (
                <Badge
                  key={permission}
                  variant="outline"
                  className="font-mono text-[10px]"
                >
                  {permission}
                </Badge>
              ))
            ) : (
              <p className="text-xs text-muted-foreground">No effective permissions loaded.</p>
            )}
            {permissions.length > 12 && (
              <Badge variant="secondary" className="font-mono text-[10px]">
                +{permissions.length - 12} more
              </Badge>
            )}
          </div>
          {groups.length > 0 && (
            <p className="text-xs text-muted-foreground">
              Groups: <span className="text-foreground">{groups.join(", ")}</span>
            </p>
          )}
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 rounded-[8px] text-xs"
          onClick={() => void refreshPermissions()}
          disabled={status === "unauthenticated"}
        >
          Refresh permissions
        </Button>
      </CardContent>
    </Card>
  );
}

export function DashboardPage() {
  usePageTitle("Home");

  return (
    <div className="grid w-full grid-cols-12 gap-4">
      <div className="col-span-12 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-[11px] tracking-[0.14em] text-muted-foreground uppercase">
            Overview
          </p>
          <h1 className="mt-1 text-[32px] leading-tight font-semibold tracking-[-0.02em]">Home</h1>
          <p className="mt-1 max-w-xl text-sm text-muted-foreground">
            A Django, Rust and Tauri starter. Server, core and desktop shell in one plate.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge className="gap-1.5">
            <Check size={13} strokeWidth={1.75} aria-hidden="true" />
            Shell ready
          </Badge>
          <Badge variant="outline" className="font-mono text-[10px]">
            rust + webview
          </Badge>
        </div>
      </div>

      <Card className="col-span-12 rounded-[8px] lg:col-span-7">
        <CardHeader>
          <CardTitle className="text-xl font-semibold">Boilerplate desktop shell</CardTitle>
          <CardDescription>
            The frontend foundation, file-based routing and authentication screens are in place.
            Login and OTP verification are connected to the Django API.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-background/60 p-3">
            <BrandMark className="size-12" />
            <div className="min-w-0">
              <div className="font-heading text-base font-bold">Boilerplate</div>
              <div className="font-mono text-[11px] text-muted-foreground">
                django + rust + tauri
              </div>
            </div>
            <Separator orientation="vertical" className="mx-1 hidden h-9 sm:block" />
            <p className="text-xs leading-relaxed text-muted-foreground sm:max-w-xs">
              Server, core and desktop shell in one plate. Built for calm, clear desktop
              workflows.
            </p>
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            {[
              ["Frontend", "Vite + React + Tailwind"],
              ["Routing", "TanStack Router file-based"],
              ["Desktop runtime", "Tauri v2 + Rust"],
            ].map(([title, description]) => (
              <div
                key={title}
                className="rounded-lg border border-border bg-background/50 px-3 py-2.5"
              >
                <p className="text-xs font-semibold">{title}</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">{description}</p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card className="col-span-12 rounded-[8px] lg:col-span-5">
        <CardHeader>
          <CardTitle className="text-base font-semibold">Components</CardTitle>
          <CardDescription>shadcn/ui controls mapped to the brand tokens.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm">Save changes</Button>
            <Button size="sm" variant="outline">
              Cancel
            </Button>
            <Button size="sm" variant="destructive">
              Delete project
            </Button>
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="project-name-preview"
              className="text-xs font-medium text-foreground"
            >
              Project name
            </label>
            <Input
              id="project-name-preview"
              placeholder="my-desktop-app"
              className="h-9 bg-background"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge>Primary</Badge>
            <Badge variant="secondary">Shell</Badge>
            <Badge variant="outline">Pending</Badge>
            <Badge variant="destructive">Blocked</Badge>
          </div>
        </CardContent>
      </Card>

      <Card className="col-span-12 rounded-[8px] md:col-span-7">
        <CardHeader>
          <CardTitle className="text-base font-semibold">Design tokens</CardTitle>
          <CardDescription>
            Light and dark palettes follow the Boilerplate brand guide.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {palette.map((color) => (
              <div
                key={color.name}
                className="overflow-hidden rounded-lg border border-border bg-background/50"
              >
                <div className="flex h-9">
                  <div
                    className="flex-1"
                    style={{ backgroundColor: color.light }}
                    title={`${color.name} (light) ${color.light}`}
                  />
                  <div
                    className="flex-1"
                    style={{ backgroundColor: color.dark }}
                    title={`${color.name} (dark) ${color.dark}`}
                  />
                </div>
                <div className="flex items-center justify-between px-2 py-1.5">
                  <span className="text-[11px] font-medium">{color.name}</span>
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {color.light}
                  </span>
                </div>
              </div>
            ))}
          </div>
          <div className="space-y-2 rounded-lg border border-border bg-background/50 p-3">
            <div className="font-heading text-xl leading-tight font-bold tracking-[-0.02em]">
              Space Grotesk
            </div>
            <div className="text-sm leading-relaxed text-foreground">
              IBM Plex Sans — clear body copy for calm, focused desktop workflows.
            </div>
            <div className="font-mono text-xs leading-relaxed text-muted-foreground">
              JetBrains Mono — logs, terminal, code.
            </div>
          </div>
        </CardContent>
      </Card>

      <LiveSecurityCard />
    </div>
  );
}
