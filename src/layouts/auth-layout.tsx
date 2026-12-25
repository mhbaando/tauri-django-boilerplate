import { ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";

import { BrandLockup } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme-toggle";

function LayerStack() {
  return (
    <svg
      viewBox="0 0 320 220"
      className="h-auto w-full max-w-[300px] text-foreground"
      fill="none"
      aria-hidden="true"
    >
      <ellipse cx="160" cy="198" rx="118" ry="14" fill="currentColor" fillOpacity="0.12" />
      <path
        d="M160 18 286 78 160 138 34 78 160 18Z"
        fill="#F2B632"
        stroke="var(--foreground)"
        strokeWidth="1.5"
      />
      <path
        d="M160 66 286 126 160 186 34 126 160 66Z"
        fill="#E0672F"
        stroke="var(--foreground)"
        strokeWidth="1.5"
      />
      <path
        d="M160 88 286 148 160 208 34 148 160 88Z"
        fill="#3FAE82"
        stroke="var(--foreground)"
        strokeWidth="1.5"
      />
      <path d="M160 18 286 78 160 138 34 78 160 18Z" fill="url(#topShine)" fillOpacity="0.18" />
      <defs>
        <linearGradient id="topShine" x1="60" y1="24" x2="250" y2="130" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid h-full min-h-0 overflow-y-auto bg-background text-foreground lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
      <aside className="relative hidden overflow-hidden border-r border-border bg-card p-10 text-card-foreground lg:flex lg:flex-col lg:justify-between xl:p-14">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 -left-24 size-[420px] rounded-full bg-[radial-gradient(circle,rgba(242,182,50,0.16),transparent_65%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-32 -bottom-40 size-[480px] rounded-full bg-[radial-gradient(circle,rgba(63,174,130,0.16),transparent_65%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.06] [background-image:linear-gradient(var(--foreground)_1px,transparent_1px),linear-gradient(90deg,var(--foreground)_1px,transparent_1px)] [background-size:32px_32px]"
        />

        <div className="relative z-10 flex items-center justify-between gap-4">
          <BrandLockup />
          <span className="rounded-full border border-border bg-background/50 px-2.5 py-1 font-mono text-[10px] tracking-[0.12em] text-muted-foreground uppercase">
            Desktop shell
          </span>
        </div>

        <div className="relative z-10 my-10 max-w-md">
          <p className="font-mono text-[11px] tracking-[0.16em] text-[#8A5A00] uppercase dark:text-[#F2B632]">
            One plate, three layers
          </p>
          <h2 className="mt-3 font-heading text-[40px] leading-[1.05] font-bold tracking-[-0.03em] text-foreground xl:text-[48px]">
            A secure desktop workspace for your Django backend.
          </h2>
          <p className="mt-4 max-w-sm text-[15px] leading-relaxed text-muted-foreground">
            Tauri gives the shell its edge, Rust keeps it grounded, and Django handles the
            business logic behind it.
          </p>
          <div className="mt-8 flex justify-start">
            <LayerStack />
          </div>
        </div>

        <div className="relative z-10 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-border bg-background/60 p-3.5">
            <p className="font-mono text-[10px] tracking-[0.12em] text-[#8A5A00] uppercase dark:text-[#F2B632]">
              Device bound
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              New devices are confirmed with a one-time code before a session is issued.
            </p>
          </div>
          <div className="rounded-xl border border-border bg-background/60 p-3.5">
            <p className="font-mono text-[10px] tracking-[0.12em] text-primary uppercase">
              No sign up
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              Accounts are assigned by your workspace administrator. Just sign in.
            </p>
          </div>
        </div>
      </aside>

      <div className="flex min-h-full min-w-0 flex-col">
        <header className="flex items-center justify-between gap-4 px-5 py-5 sm:px-8 sm:py-6 lg:justify-end">
          <div className="lg:hidden">
            <BrandLockup />
          </div>
          <ThemeToggle />
        </header>

        <main className="flex flex-1 items-center justify-center px-5 pt-2 pb-10 sm:px-8">
          <div className="w-full max-w-[420px]">{children}</div>
        </main>

        <footer className="px-5 pb-5 text-center sm:px-8">
          <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <ShieldCheck size={14} strokeWidth={1.75} aria-hidden="true" />
            Device-bound sessions · OTP verified access
          </p>
        </footer>
      </div>
    </div>
  );
}
