import { CheckCircle2, CircleAlert, Info } from "lucide-react";
import type { ReactNode } from "react";

type FormMessageProps = {
  tone?: "error" | "success" | "info";
  children: ReactNode;
};

const toneStyles = {
  error: {
    className: "border-destructive/25 bg-destructive/10 text-destructive",
    Icon: CircleAlert,
  },
  success: {
    className: "border-primary/25 bg-primary/10 text-primary",
    Icon: CheckCircle2,
  },
  info: {
    className: "border-border bg-muted/60 text-muted-foreground",
    Icon: Info,
  },
} as const;

export function FormMessage({ tone = "error", children }: FormMessageProps) {
  const { className, Icon } = toneStyles[tone];

  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      aria-live={tone === "error" ? "assertive" : "polite"}
      className={`flex items-start gap-2.5 rounded-[8px] border px-3 py-2.5 text-sm leading-snug ${className}`}
    >
      <Icon size={16} strokeWidth={1.75} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
