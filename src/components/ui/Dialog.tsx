"use client";

import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";
import { Button } from "./Button";

/**
 * Built on the native <dialog> element so focus trapping, Esc-to-close, inertness
 * of the background and the top-layer stacking all come from the platform rather
 * than from a modal library.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  size?: "sm" | "md" | "lg";
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  useEffect(() => {
    const el = ref.current;
    const viewport = window.visualViewport;
    if (!open || !el || !viewport) return;

    // On mobile the keyboard shrinks the visual viewport, sometimes without
    // changing the layout viewport used by fixed elements and dvh units.
    function syncViewport() {
      if (!el || !viewport) return;
      if (viewport.scale !== 1) {
        el.style.removeProperty("--dialog-viewport-top");
        el.style.removeProperty("--dialog-viewport-bottom");
        return;
      }
      el.style.setProperty("--dialog-viewport-top", `${viewport.offsetTop}px`);
      el.style.setProperty(
        "--dialog-viewport-bottom",
        `${Math.max(0, window.innerHeight - viewport.offsetTop - viewport.height)}px`,
      );
    }

    syncViewport();
    viewport.addEventListener("resize", syncViewport);
    viewport.addEventListener("scroll", syncViewport);
    return () => {
      viewport.removeEventListener("resize", syncViewport);
      viewport.removeEventListener("scroll", syncViewport);
      el.style.removeProperty("--dialog-viewport-top");
      el.style.removeProperty("--dialog-viewport-bottom");
    };
  }, [open]);

  // Esc triggers `cancel`, and the close button / backdrop trigger `close`.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const handleClose = () => onClose();
    el.addEventListener("close", handleClose);
    return () => el.removeEventListener("close", handleClose);
  }, [onClose]);

  const widths = { sm: "max-w-sm", md: "max-w-lg", lg: "max-w-3xl" } as const;

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onClick={(e) => {
        // Clicking the backdrop resolves to the <dialog> itself, never a child.
        if (e.target === ref.current) ref.current?.close();
      }}
      className={cn(
        "dialog-viewport bg-surface text-text border-border m-auto max-h-none overflow-hidden rounded-lg border p-0 shadow-lg",
        "backdrop:bg-black/45 backdrop:backdrop-blur-[2px]",
        "open:animate-fade-up",
        widths[size],
      )}
    >
      {open ? (
        <div className="dialog-content flex flex-col">
          <div className="border-border flex shrink-0 items-start gap-4 border-b px-4 py-3 sm:px-5 sm:py-4">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <h2 id={titleId} className="text-base font-semibold">
                {title}
              </h2>
              {description ? (
                <p id={descriptionId} className="text-muted text-sm">
                  {description}
                </p>
              ) : null}
            </div>
            <Button
              variant="ghost"
              size="sm"
              iconOnly
              className="min-h-11 min-w-11 sm:min-h-0 sm:min-w-0"
              onClick={onClose}
              aria-label="Dialog schließen"
            >
              <X className="size-4" aria-hidden />
            </Button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3 sm:px-5 sm:py-4">
            {children}
          </div>
          {footer ? (
            <div className="border-border bg-surface-2/50 flex shrink-0 flex-wrap items-center justify-end gap-2 border-t px-4 py-3 sm:px-5">
              {footer}
            </div>
          ) : null}
        </div>
      ) : null}
    </dialog>
  );
}

/** Destructive-action confirmation. Returns focus to the trigger on close. */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "Löschen",
  loading = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmLabel?: string;
  loading?: boolean;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={loading}>
            Abbrechen
          </Button>
          <Button variant="danger" onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="text-muted text-sm">{description}</p>
    </Dialog>
  );
}
