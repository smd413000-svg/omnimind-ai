"use client";

import { useEffect } from "react";
import {
  ArrowUpRight,
  Bookmark,
  Check,
  Copy,
  Trash2,
  X,
} from "lucide-react";
import type { SavedDraft } from "@/lib/history";
import { getPlatform, getTone } from "@/lib/content";
import { cn } from "@/lib/cn";
import { LinkedInIcon, XIcon } from "./brand-icons";

type HistoryDrawerProps = {
  open: boolean;
  drafts: SavedDraft[];
  copiedKey: string | null;
  onClose: () => void;
  onLoad: (draft: SavedDraft) => void;
  onCopy: (draft: SavedDraft) => void;
  onDelete: (id: string) => void;
};

function formatSavedAt(value: number) {
  const date = new Date(value);
  const day = date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
  const time = date.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });

  return `${day} · ${time}`;
}

export function HistoryDrawer({
  open,
  drafts,
  copiedKey,
  onClose,
  onLoad,
  onCopy,
  onDelete,
}: HistoryDrawerProps) {
  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      aria-label="Saved drafts"
      aria-modal="true"
      className="fixed inset-0 z-50"
      role="dialog"
    >
      <button
        aria-label="Close history"
        className="animate-overlay-in absolute inset-0 cursor-default bg-zinc-950/35 backdrop-blur-sm"
        onClick={onClose}
        type="button"
      />

      <aside className="animate-drawer-in absolute inset-y-0 right-0 flex w-full max-w-[430px] flex-col border-l border-zinc-200/80 bg-[#fbfbf9] shadow-[-24px_0_60px_-30px_rgba(16,24,40,0.35)] dark:border-white/[0.08] dark:bg-[#0b0c10] dark:shadow-[-24px_0_60px_-30px_rgba(0,0,0,0.9)]">
        <div className="flex items-start justify-between gap-3 border-b border-zinc-200/70 px-5 py-4 dark:border-white/[0.07]">
          <div>
            <div className="flex items-center gap-2">
              <span className="flex size-8 items-center justify-center rounded-lg border border-zinc-200/80 bg-white text-zinc-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-300">
                <Bookmark className="size-4" strokeWidth={1.9} />
              </span>
              <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-zinc-900 dark:text-zinc-100">
                Saved drafts
              </h2>
              <span className="rounded-full border border-zinc-200/80 bg-white px-2 py-0.5 text-[11.5px] font-semibold text-zinc-500 dark:border-white/[0.09] dark:bg-white/[0.04] dark:text-zinc-400">
                {drafts.length}
              </span>
            </div>
            <p className="mt-1.5 text-[12.5px] text-zinc-500 dark:text-zinc-400">
              Stored in this browser. Newest first.
            </p>
          </div>

          <button
            aria-label="Close history"
            autoFocus
            className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-zinc-200/80 bg-white text-zinc-500 transition hover:border-zinc-300 hover:text-zinc-900 dark:border-white/[0.09] dark:bg-white/[0.03] dark:text-zinc-400 dark:hover:border-white/[0.16] dark:hover:text-zinc-100"
            onClick={onClose}
            type="button"
          >
            <X className="size-4" strokeWidth={2} />
          </button>
        </div>

        {drafts.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
            <div className="flex size-14 items-center justify-center rounded-2xl border border-zinc-200/80 bg-white text-zinc-400 dark:border-white/10 dark:bg-white/[0.03] dark:text-zinc-500">
              <Bookmark className="size-6" strokeWidth={1.8} />
            </div>
            <p className="mt-4 text-[15px] font-semibold text-zinc-800 dark:text-zinc-100">
              Nothing saved yet
            </p>
            <p className="mt-1.5 max-w-[260px] text-[13px] leading-relaxed text-zinc-500 dark:text-zinc-400">
              Generate a draft, then hit <span className="font-semibold">Save draft</span> to
              keep a copy here.
            </p>
          </div>
        ) : (
          <ul className="flex-1 space-y-3 overflow-y-auto p-4">
            {drafts.map((draft) => {
              const platform = getPlatform(draft.platform);
              const tone = getTone(draft.tone);
              const copied = copiedKey === `history-${draft.id}`;

              return (
                <li
                  className="rounded-2xl border border-zinc-200/80 bg-white/80 p-3.5 transition hover:border-zinc-300 dark:border-white/[0.08] dark:bg-white/[0.025] dark:hover:border-white/[0.14]"
                  key={draft.id}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200/80 bg-white px-1.5 py-0.5 text-[11.5px] font-semibold text-zinc-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-300">
                      {draft.platform === "linkedin" ? (
                        <LinkedInIcon className="size-3 text-[#0A66C2]" />
                      ) : (
                        <XIcon className="size-3" />
                      )}
                      {platform.shortLabel}
                      <span className="font-normal text-zinc-400 dark:text-zinc-500">
                        · {tone.label}
                      </span>
                    </span>
                    <span className="shrink-0 text-[11px] text-zinc-500 dark:text-zinc-500">
                      {formatSavedAt(draft.createdAt)}
                    </span>
                  </div>

                  <p className="mt-2 line-clamp-2 text-[14px] font-semibold leading-snug tracking-[-0.01em] text-zinc-800 dark:text-zinc-100">
                    {draft.topic}
                  </p>
                  <p className="mt-1 line-clamp-2 text-[12.5px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                    {draft.body[0]}
                  </p>

                  <div className="mt-3 flex items-center gap-1.5">
                    <button
                      className="flex h-8 items-center gap-1.5 rounded-lg bg-zinc-950 px-3 text-[12px] font-semibold text-white transition hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
                      onClick={() => onLoad(draft)}
                      type="button"
                    >
                      <ArrowUpRight className="size-3.5" strokeWidth={2.2} />
                      Open
                    </button>
                    <button
                      className={cn(
                        "flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-medium transition",
                        copied
                          ? "border-emerald-200 bg-emerald-50 text-emerald-600 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-400"
                          : "border-zinc-200/80 bg-white text-zinc-600 hover:border-zinc-300 hover:text-zinc-900 dark:border-white/[0.09] dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:border-white/[0.16] dark:hover:text-zinc-100",
                      )}
                      onClick={() => onCopy(draft)}
                      type="button"
                    >
                      {copied ? (
                        <Check className="size-3.5" strokeWidth={2.4} />
                      ) : (
                        <Copy className="size-3.5" strokeWidth={1.9} />
                      )}
                      {copied ? "Copied" : "Copy"}
                    </button>
                    <button
                      aria-label={`Delete draft: ${draft.topic}`}
                      className="ml-auto flex size-8 items-center justify-center rounded-lg border border-transparent text-zinc-400 transition hover:border-red-200 hover:bg-red-50 hover:text-red-500 dark:text-zinc-500 dark:hover:border-red-400/20 dark:hover:bg-red-400/10 dark:hover:text-red-400"
                      onClick={() => onDelete(draft.id)}
                      title="Delete draft"
                      type="button"
                    >
                      <Trash2 className="size-3.5" strokeWidth={1.9} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <div className="border-t border-zinc-200/70 px-5 py-3 text-[11.5px] text-zinc-500 dark:border-white/[0.07] dark:text-zinc-500">
          Up to 20 drafts, kept on this device.
        </div>
      </aside>
    </div>
  );
}
