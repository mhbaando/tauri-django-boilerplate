import { ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";

import { BrandLockup } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme-toggle";

function LayerStack() {
  return (
    <svg
      viewBox="0 0 320 220"
      className="h-auto w-full max-w-[300px]"
      fill="none"
      aria-hidden="true"
    >
      <ellipse cx="160" cy="198" rx="118" ry="14" fill="#000000" fillOpacity="0.25" />
      <path
        d="M160 18 286 78 160 138 34 78 160 18Z"
        fill="#F2B632"
        stroke="#17212B"
        strokeWidth="2"
      />
      <path
        d="M160 66 286 126 160 186 34 126 160 66Z"
        fill="#E0672F"
        stroke="#17212B"
        strokeWidth="2"
      />
      <path
        d="M160 88 286 148 160 208 34 148 160 88Z"
        fill="#3FAE82"
        stroke="#17212B"
        strokeWidth="2"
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
    <div className="grid min-h-screen bg-background text-foreground lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
      <aside className="relative hidden overflow-hidden border-r border-white/5 bg-[#17212B] p-10 text-[#EEF1F3] lg:flex lg:flex-col lg:justify-between xl:p-14">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 -left-24 size-[420px] rounded-full bg-[radial-gradient(circle,rgba(242,182,50,0.18),transparent_65%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-32 -bottom-40 size-[480px] rounded-full bg-[radial-gradient(circle,rgba(63,174,130,0.2),transparent_65%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.08] [background-image:linear-gradient(rgba(238,241,243,0.5)_1px,transparent_1px),linear-gradient(90deg,rgba(238,241,243,0.5)_1px,transparent_1px)] [background-size:32px_32px]"
        />

        <div className="relative z-10 flex items-center justify-between gap-4">
          <BrandLockup inverted />
          <span className="rounded-full border border-white/10 px-2.5 py-1 font-mono text-[10px] tracking-[0.12em] text-[#A7B4C0] uppercase">
            Desktop shell
          </span>
        </div>

        <div className="relative z-10 my-10 max-w-md">
          <p className="font-mono text-[11px] tracking-[0.16em] text-[#F2B632] uppercase">
            One plate, three layers
          </p>
          <h2 className="mt-3 font-heading text-[40px] leading-[1.05] font-bold tracking-[-0.03em] text-[#EEF1F3] xl:text-[48px]">
            A secure desktop workspace for your Django backend.
          </h2>
          <p className="mt-4 max-w-sm text-[15px] leading-relaxed text-[#A7B4C0]">
            Tauri gives the shell its edge, Rust keeps it grounded, and Django handles the
            business logic behind it.
          </p>
          <div className="mt-8 flex justify-start">
            <LayerStack />
          </div>
        </div>

        <div className="relative z-10 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3.5">
            <p className="font-mono text-[10px] tracking-[0.12em] text-[#F2B632] uppercase">
              Device bound
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-[#A7B4C0]">
              New devices are confirmed with a one-time code before a session is issued.
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3.5">
            <p className="font-mono text-[10px] tracking-[0.12em] text-[#3FAE82] uppercase">
              No sign up
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-[#A7B4C0]">
              Accounts are assigned by your workspace administrator. Just sign in.
            </p>
          </div>
        </div>
      </aside>

      <div className="flex min-h-screen min-w-0 flex-col">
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
