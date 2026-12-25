import {
  Check,
  Database,
  Folder,
  Home,
  Search,
  Server,
  Settings,
  Terminal,
  User,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { BrandLockup, BrandMark } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme-toggle";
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

type NavItem = {
  label: string;
  icon: LucideIcon;
  active?: boolean;
};

const workspaceItems: NavItem[] = [
  { label: "Home", icon: Home, active: true },
  { label: "Projects", icon: Folder },
  { label: "Database", icon: Database },
  { label: "Server", icon: Server },
];

const toolItems: NavItem[] = [
  { label: "Terminal", icon: Terminal },
  { label: "Users", icon: User },
  { label: "Settings", icon: Settings },
];

const palette = [
  { name: "Ink", light: "#17212B", dark: "#EEF1F3" },
  { name: "Canvas", light: "#EEF1F3", dark: "#10171F" },
  { name: "Surface", light: "#FFFFFF", dark: "#17212B" },
  { name: "Primary", light: "#1F6F54", dark: "#3FAE82" },
  { name: "Danger", light: "#B4481F", dark: "#F08A5D" },
  { name: "Amber", light: "#F2B632", dark: "#F2B632" },
];

function NavButton({ label, icon: Icon, active = false }: NavItem) {
  return (
    <button
      type="button"
      aria-current={active ? "page" : undefined}
      className={[
        "flex h-9 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-sm font-medium transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring/60",
        active
          ? "bg-sidebar-accent text-sidebar-accent-foreground"
          : "text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
      ].join(" ")}
    >
      <Icon size={19} strokeWidth={1.75} aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}

function App() {
  return (
    <div className="flex h-screen min-h-0 overflow-hidden bg-background text-foreground">
      <aside className="flex w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground">
        <div className="flex h-16 items-center px-4">
          <BrandLockup />
        </div>

        <div className="px-3 pb-3">
          <div className="relative">
            <Search
              size={16}
              strokeWidth={1.75}
              className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              placeholder="Search"
              aria-label="Search"
              className="h-9 bg-background pl-8 text-sm"
            />
          </div>
        </div>

        <nav aria-label="Main navigation" className="flex-1 space-y-5 overflow-y-auto px-3 py-2">
          <div>
            <p className="mb-1.5 px-2.5 font-mono text-[10px] font-medium tracking-[0.14em] text-muted-foreground uppercase">
              Workspace
            </p>
            <div className="space-y-0.5">
              {workspaceItems.map((item) => (
                <NavButton key={item.label} {...item} />
              ))}
            </div>
          </div>

          <div>
            <p className="mb-1.5 px-2.5 font-mono text-[10px] font-medium tracking-[0.14em] text-muted-foreground uppercase">
              Tools
            </p>
            <div className="space-y-0.5">
              {toolItems.map((item) => (
                <NavButton key={item.label} {...item} />
              ))}
            </div>
          </div>
        </nav>

        <div className="border-t border-sidebar-border p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">Desktop shell</span>
            <Badge variant="outline" className="font-mono text-[10px]">
              v0.1.0
            </Badge>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-border px-6">
          <div className="flex items-center gap-2 font-mono text-xs tracking-[0.08em] text-muted-foreground uppercase">
            <span>Workspace</span>
            <span aria-hidden="true">/</span>
            <span className="text-foreground">Home</span>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="hidden font-mono text-[10px] sm:inline-flex">
              Tauri v2
            </Badge>
            <ThemeToggle />
          </div>
        </header>

        <main className="min-h-0 flex-1 overflow-y-auto p-6">
          <div className="mx-auto grid w-full max-w-6xl grid-cols-12 gap-4">
            <div className="col-span-12 flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="font-mono text-[11px] tracking-[0.14em] text-muted-foreground uppercase">
                  Overview
                </p>
                <h1 className="mt-1 text-[32px] leading-tight font-semibold tracking-[-0.02em]">
                  Home
                </h1>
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
                  The frontend foundation, brand system and Tauri shell are in place. No backend
                  commands or API calls are connected yet.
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
                    ["Design system", "Brand tokens + shadcn/ui"],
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

            <Card className="col-span-12 rounded-[8px] md:col-span-5">
              <CardHeader>
                <CardTitle className="text-base font-semibold">Next steps</CardTitle>
                <CardDescription>Wired in later increments.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {[
                  ["Backend sidecar", "Spawn Django, health check, runtime port."],
                  ["Auth flow", "OTP login, device-bound JWTs and permissions."],
                  ["Realtime", "Security and permission channels over WebSockets."],
                ].map(([title, description], index) => (
                  <div key={title} className="flex gap-3">
                    <div className="flex size-6 shrink-0 items-center justify-center rounded-full border border-border bg-background font-mono text-[10px] text-muted-foreground">
                      {index + 1}
                    </div>
                    <div>
                      <p className="text-xs font-semibold">{title}</p>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                        {description}
                      </p>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </main>
      </div>
    </div>
  );
}

export default App;
