"use client";

import {
  useEffect,
  useId,
  useRef,
  type ReactNode,
} from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";

type ModalProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  className?: string;
};

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  className,
}: ModalProps) {
  const titleId = useId();
  const descriptionId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onCloseRef.current();
    }

    const previousOverflow = document.body.style.overflow;

    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", handleKeyDown);
    panelRef.current?.focus();

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[120] flex items-end justify-center sm:items-center sm:p-6">
      <button
        aria-label="Close dialog"
        className="animate-overlay-in absolute inset-0 cursor-default bg-zinc-950/55 backdrop-blur-[3px]"
        onClick={onClose}
        type="button"
      />

      <div
        aria-describedby={description ? descriptionId : undefined}
        aria-labelledby={titleId}
        aria-modal="true"
        className={cn(
          "animate-fade-up relative z-10 max-h-[92dvh] w-full overflow-y-auto rounded-t-[26px] border border-zinc-200/80 bg-[#fbfbf9] text-zinc-900 shadow-[0_40px_120px_-40px_rgba(9,12,24,0.65)] outline-none sm:max-w-[560px] sm:rounded-2xl dark:border-white/[0.1] dark:bg-[#0c0d12] dark:text-zinc-50",
          className,
        )}
        ref={panelRef}
        role="dialog"
        tabIndex={-1}
      >
        <div className="flex items-start justify-between gap-4 border-b border-zinc-200/70 px-5 py-4 sm:px-6 sm:py-5 dark:border-white/[0.07]">
          <div className="min-w-0">
            <h2
              className="text-[18px] font-semibold tracking-[-0.02em]"
              id={titleId}
            >
              {title}
            </h2>
            {description ? (
              <p
                className="mt-1 max-w-[440px] text-[12.5px] leading-relaxed text-zinc-500 dark:text-zinc-400"
                id={descriptionId}
              >
                {description}
              </p>
            ) : null}
          </div>
          <button
            aria-label="Close"
            className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200/80 bg-white text-zinc-500 transition hover:border-zinc-300 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-400 dark:hover:border-white/[0.16] dark:hover:text-white"
            onClick={onClose}
            type="button"
          >
            <X className="size-4" strokeWidth={2} />
          </button>
        </div>

        <div className="px-5 py-5 sm:px-6">{children}</div>
      </div>
    </div>
  );
}
