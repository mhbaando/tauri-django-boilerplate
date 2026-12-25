import { ShieldAlert } from "lucide-react";
import { createContext, useCallback, useContext, useRef, useState } from "react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

export type ConfirmOptions = {
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  /** Exact text the user must type before confirming (defaults to DELETE for destructive dialogs). */
  confirmationText?: string;
};

type ConfirmContextValue = {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
};

type PendingConfirm = {
  options: ConfirmOptions;
  resolve: (value: boolean) => void;
};

const ConfirmContext = createContext<ConfirmContextValue | null>(null);

/**
 * Global warning/confirmation dialog. Mount once near the root and call
 * `const confirm = useConfirm(); if (await confirm({...})) { ... }`.
 */
export function ConfirmDialogProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const [typedConfirmation, setTypedConfirmation] = useState("");
  const pendingRef = useRef<PendingConfirm | null>(null);

  const confirm = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      pendingRef.current?.resolve(false);
      setTypedConfirmation("");
      const next: PendingConfirm = { options, resolve };
      pendingRef.current = next;
      setPending(next);
    });
  }, []);

  const finish = (value: boolean) => {
    const current = pendingRef.current;
    pendingRef.current = null;
    setPending(null);
    setTypedConfirmation("");
    current?.resolve(value);
  };

  const options = pending?.options;
  const destructive = options?.destructive ?? true;
  const requiredConfirmationText =
    options?.confirmationText ?? (destructive ? "DELETE" : undefined);
  const confirmationMatches =
    !requiredConfirmationText || typedConfirmation === requiredConfirmationText;

  return (
    <ConfirmContext.Provider value={{ confirm }}>
      {children}
      <Dialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) finish(false);
        }}
      >
        <DialogContent
          className="rounded-2xl border-none p-5 ring-1 ring-border sm:max-w-md"
          showCloseButton={false}
        >
          <DialogHeader>
            <div
              className={`flex size-10 items-center justify-center rounded-xl border ${
                destructive
                  ? "border-destructive/25 bg-destructive/10 text-destructive"
                  : "border-border bg-muted text-muted-foreground"
              }`}
            >
              <ShieldAlert size={20} strokeWidth={1.75} aria-hidden="true" />
            </div>
            <DialogTitle className="mt-1 text-lg font-semibold tracking-[-0.01em]">
              {options?.title ?? "Are you sure?"}
            </DialogTitle>
            <DialogDescription className="leading-relaxed">
              {options?.description ?? "This action cannot be undone."}
            </DialogDescription>
          </DialogHeader>

          {requiredConfirmationText && (
            <div className="space-y-1.5">
              <label
                htmlFor="confirm-dialog-required-text"
                className="text-xs font-medium text-foreground"
              >
                Type{" "}
                <span className="font-mono font-semibold text-destructive">
                  {requiredConfirmationText}
                </span>{" "}
                to confirm
              </label>
              <Input
                id="confirm-dialog-required-text"
                value={typedConfirmation}
                onChange={(event) => setTypedConfirmation(event.target.value)}
                placeholder={requiredConfirmationText}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                autoFocus
                aria-invalid={
                  typedConfirmation.length > 0 && !confirmationMatches ? true : undefined
                }
                className="h-10 rounded-[8px] bg-background font-mono text-sm tracking-[0.08em]"
              />
              {typedConfirmation.length > 0 && !confirmationMatches && (
                <p className="text-xs text-destructive">
                  Enter {requiredConfirmationText} exactly in uppercase.
                </p>
              )}
            </div>
          )}

          <DialogFooter className="mt-1 rounded-b-xl">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 rounded-[8px] px-3 text-xs"
              onClick={() => finish(false)}
            >
              {options?.cancelLabel ?? "Cancel"}
            </Button>
            <Button
              type="button"
              variant={destructive ? "destructive" : "default"}
              size="sm"
              className="h-9 rounded-[8px] px-3 text-xs font-semibold"
              disabled={!confirmationMatches}
              onClick={() => finish(true)}
            >
              {options?.confirmLabel ?? "Confirm"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): (options: ConfirmOptions) => Promise<boolean> {
  const context = useContext(ConfirmContext);
  if (!context) {
    throw new Error("useConfirm must be used within ConfirmDialogProvider.");
  }
  return context.confirm;
}
