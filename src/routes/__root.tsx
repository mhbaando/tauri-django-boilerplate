import { Link, Outlet, createRootRoute } from "@tanstack/react-router";
import { Compass } from "lucide-react";

import { RealtimeProvider } from "@/apps/realtime";
import { ConfirmDialogProvider } from "@/components/confirm-dialog";
import { TitleBar } from "@/components/layout/title-bar";
import { Toaster } from "@/components/ui/sonner";
import { Button } from "@/components/ui/button";

export const Route = createRootRoute({
  component: RootRoute,
  notFoundComponent: NotFound,
});

function RootRoute() {
  return (
    <ConfirmDialogProvider>
      <RealtimeProvider>
        <div className="flex h-screen min-h-0 flex-col overflow-hidden bg-background text-foreground">
          <TitleBar />
          <div className="min-h-0 flex-1 overflow-hidden">
            <Outlet />
          </div>
          <Toaster />
        </div>
      </RealtimeProvider>
    </ConfirmDialogProvider>
  );
}

function NotFound() {
  return (
    <main className="flex h-full items-center justify-center bg-background px-6 text-foreground">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-8 text-center shadow-[0_24px_60px_-36px_rgba(23,33,43,0.45)]">
        <div className="mx-auto flex size-12 items-center justify-center rounded-xl border border-border bg-muted text-muted-foreground">
          <Compass size={24} strokeWidth={1.75} aria-hidden="true" />
        </div>
        <p className="mt-5 font-mono text-[10px] tracking-[0.16em] text-muted-foreground uppercase">
          404 · Off the plate
        </p>
        <h1 className="mt-2 text-2xl font-bold tracking-[-0.02em]">Page not found</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          The screen you&apos;re looking for doesn&apos;t exist or may have moved.
        </p>
        <Button asChild className="mt-6 h-10 w-full rounded-[8px]">
          <Link to="/">Go to workspace</Link>
        </Button>
      </div>
    </main>
  );
}
