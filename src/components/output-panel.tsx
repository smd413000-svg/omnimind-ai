"use client";

import { useLayoutEffect, useRef } from "react";
import {
  AlertCircle,
  Bookmark,
  Check,
  CircleCheck,
  Copy,
  LayoutTemplate,
  Loader2,
  PencilLine,
  Quote,
  RotateCcw,
  Smartphone,
  Sparkles,
  TriangleAlert,
  WandSparkles,
} from "lucide-react";
import type { GenerateResponse } from "@/lib/content";
import {
  countCharacters,
  estimateReadTime,
  getPlatform,
  getTone,
} from "@/lib/content";
import { cn } from "@/lib/cn";
import { LinkedInIcon, XIcon } from "./brand-icons";
import { MobilePreview } from "./mobile-preview";
import { ModelBadge } from "./model-selector";

type OutputPanelProps = {
  result: GenerateResponse | null;
  isLoading: boolean;
  error: string | null;
  copiedKey: string | null;
  selectedHook: number | null;
  showPreview: boolean;
  statusMessage: string;
  steps: string[];
  progressStep: number;
  onCopy: (text: string, key: string, message: string) => void;
  onSelectHook: (index: number) => void;
  onUpdateBody: (index: number, value: string) => void;
  onSaveDraft: () => void;
  onShareX: () => void;
  onShareLinkedIn: () => void;
  onPreviewChange: (showPreview: boolean) => void;
  onRegenerate: () => void;
};

function PlatformBadge({ platform }: { platform: "linkedin" | "x" }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200/80 bg-white px-2 py-1 text-[12px] font-semibold text-zinc-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-300">
      {platform === "linkedin" ? (
        <LinkedInIcon className="size-3 text-[#0A66C2]" />
      ) : (
        <XIcon className="size-3" />
      )}
      {platform === "linkedin" ? "LinkedIn" : "X thread"}
    </span>
  );
}

function PreviewToggle({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      aria-checked={checked}
      aria-label="Toggle mobile preview"
      className={cn(
        "flex h-9 items-center gap-2 rounded-lg border px-2.5 text-[12.5px] font-medium transition",
        checked
          ? "border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-400/30 dark:bg-indigo-400/10 dark:text-indigo-300"
          : "border-zinc-200/80 bg-white text-zinc-500 hover:border-zinc-300 hover:text-zinc-800 dark:border-white/[0.09] dark:bg-white/[0.03] dark:text-zinc-400 dark:hover:border-white/[0.16] dark:hover:text-zinc-200",
      )}
      onClick={() => onChange(!checked)}
      role="switch"
      title="Mobile preview"
      type="button"
    >
      <Smartphone className="size-4" strokeWidth={1.9} />
      <span className="hidden sm:inline">Mobile preview</span>
      <span
        className={cn(
          "relative ml-0.5 h-4 w-7 rounded-full transition",
          checked ? "bg-indigo-500" : "bg-zinc-200 dark:bg-zinc-700",
        )}
      >
        <span
          className={cn(
            "absolute top-[3px] size-2.5 rounded-full bg-white shadow-sm transition-all",
            checked ? "left-[14px]" : "left-[3px]",
          )}
        />
      </span>
    </button>
  );
}

function AutoResizeTextarea({
  value,
  onChange,
  ariaLabel,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  className?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;

    element.style.height = "auto";
    element.style.height = `${element.scrollHeight}px`;
  }, [value]);

  return (
    <textarea
      aria-label={ariaLabel}
      className={cn(
        "block w-full resize-none overflow-hidden border-0 bg-transparent p-0 text-zinc-700 outline-none focus:outline-none dark:text-zinc-200",
        className,
      )}
      onChange={(event) => onChange(event.target.value)}
      ref={ref}
      rows={1}
      spellCheck
      value={value}
    />
  );
}

function EmptyState() {
  return (
    <div className="relative flex min-h-[590px] flex-col items-center justify-center overflow-hidden p-6 text-center sm:p-10 lg:min-h-[674px]">
      <div className="pointer-events-none absolute left-1/2 top-1/2 size-[440px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-indigo-400/[0.045] blur-3xl dark:bg-indigo-500/[0.05]" />

      <div className="relative mb-7 h-[136px] w-[270px]" aria-hidden="true">
        <div className="absolute left-1/2 top-4 h-[82px] w-[214px] -translate-x-1/2 -rotate-6 rounded-2xl border border-zinc-200/70 bg-white/40 p-3.5 dark:border-white/[0.06] dark:bg-white/[0.02]">
          <div className="h-1.5 w-10 rounded-full bg-zinc-200/80 dark:bg-white/[0.08]" />
          <div className="mt-3 h-1.5 w-4/5 rounded-full bg-zinc-200/70 dark:bg-white/[0.06]" />
          <div className="mt-2 h-1.5 w-3/5 rounded-full bg-zinc-200/50 dark:bg-white/[0.04]" />
        </div>
        <div className="absolute left-1/2 top-8 h-[82px] w-[220px] -translate-x-1/2 rotate-[5deg] rounded-2xl border border-zinc-200/80 bg-white/60 p-3.5 shadow-sm backdrop-blur-sm dark:border-white/[0.07] dark:bg-[#121317]/80">
          <div className="h-1.5 w-12 rounded-full bg-zinc-200 dark:bg-white/[0.08]" />
          <div className="mt-3 h-1.5 w-3/4 rounded-full bg-zinc-200/80 dark:bg-white/[0.07]" />
          <div className="mt-2 h-1.5 w-1/2 rounded-full bg-zinc-200/60 dark:bg-white/[0.05]" />
        </div>

        <div className="absolute left-1/2 top-9 z-10 w-[232px] -translate-x-1/2 rounded-2xl border border-zinc-200/90 bg-white p-4 text-left shadow-[0_18px_45px_-24px_rgba(24,24,27,0.28)] dark:border-white/[0.1] dark:bg-[#131419] dark:shadow-[0_18px_45px_-24px_rgba(0,0,0,0.9)]">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <span className="flex size-5 items-center justify-center rounded-md bg-gradient-to-br from-indigo-500 to-fuchsia-500 text-white">
                <Quote className="size-2.5 fill-current" strokeWidth={2} />
              </span>
              <span className="font-mono text-[10.5px] font-medium uppercase tracking-[0.14em] text-zinc-400 dark:text-zinc-500">
                Hook 01
              </span>
            </span>
            <span className="flex gap-0.5">
              <span className="size-1 rounded-full bg-zinc-200 dark:bg-zinc-700" />
              <span className="size-1 rounded-full bg-zinc-200 dark:bg-zinc-700" />
              <span className="size-1 rounded-full bg-zinc-200 dark:bg-zinc-700" />
            </span>
          </div>
          <p className="mt-3 text-[13px] font-medium leading-relaxed tracking-[-0.01em] text-zinc-700 dark:text-zinc-300">
            The best posts do not start with a blank page.
          </p>
          <div className="mt-2.5 flex items-center gap-1">
            <span className="h-1 w-20 rounded-full bg-indigo-200/80 dark:bg-indigo-400/20" />
            <span className="h-1 w-10 rounded-full bg-zinc-100 dark:bg-white/[0.06]" />
          </div>
        </div>

        <div className="absolute right-1 top-1 z-20 flex size-8 items-center justify-center rounded-full border border-white bg-white text-indigo-500 shadow-md dark:border-white/10 dark:bg-[#191a20] dark:text-indigo-400">
          <Sparkles className="size-3.5" strokeWidth={2} />
        </div>
        <div className="absolute bottom-4 left-3 flex size-6 items-center justify-center rounded-full border border-white bg-white text-fuchsia-500 shadow-md dark:border-white/10 dark:bg-[#191a20] dark:text-fuchsia-400">
          <WandSparkles className="size-3" strokeWidth={2} />
        </div>
      </div>

      <div className="relative max-w-md">
        <h3 className="text-balance text-[22px] font-semibold tracking-[-0.035em] text-zinc-900 dark:text-zinc-100">
          Your next scroll-stopper starts here.
        </h3>
        <p className="mx-auto mt-3 max-w-sm text-[14px] leading-relaxed text-zinc-500 dark:text-zinc-400">
          Add a rough idea on the left. Get three sharp hooks and a draft
          that sounds like you on your best day.
        </p>
      </div>

      <div className="relative mt-7 grid w-full max-w-[380px] grid-cols-3 gap-2">
        {[
          { icon: Sparkles, label: "3 hook angles" },
          { icon: LayoutTemplate, label: "Native format" },
          { icon: Smartphone, label: "Feed preview" },
        ].map((item) => (
          <div
            className="flex flex-col items-center gap-1.5 rounded-xl border border-zinc-200/70 bg-white/70 px-2 py-3 text-[12px] font-medium text-zinc-500 backdrop-blur dark:border-white/[0.07] dark:bg-white/[0.025] dark:text-zinc-400"
            key={item.label}
          >
            <item.icon className="size-4 text-zinc-400 dark:text-zinc-500" strokeWidth={1.8} />
            {item.label}
          </div>
        ))}
      </div>
    </div>
  );
}

function LoadingState({
  statusMessage,
  steps,
  progressStep,
}: {
  statusMessage: string;
  steps: string[];
  progressStep: number;
}) {
  return (
    <div
      aria-busy="true"
      className="min-h-[590px] p-5 sm:p-6 lg:min-h-[674px]"
    >
      <div className="rounded-2xl border border-indigo-100 bg-indigo-50/60 px-4 py-3.5 dark:border-indigo-400/15 dark:bg-indigo-400/[0.06]">
        <div className="flex items-center gap-3">
          <span className="relative flex size-9 shrink-0 items-center justify-center rounded-full bg-white shadow-sm dark:bg-[#17181e]">
            <span className="absolute inset-0 animate-ping rounded-full bg-indigo-400/15" />
            <WandSparkles className="relative size-4 text-indigo-500 dark:text-indigo-400" strokeWidth={2} />
          </span>
          <div className="min-w-0">
            <p className="text-[14px] font-semibold text-zinc-800 dark:text-zinc-100">
              Writing like a creator, not a content robot.
            </p>
            <p
              aria-live="polite"
              className="mt-1 flex items-center gap-1.5 text-[13px] text-zinc-600 dark:text-zinc-300"
            >
              <Loader2 className="size-3.5 shrink-0 animate-spin text-indigo-500 dark:text-indigo-400" strokeWidth={2} />
              <span className="animate-status-in truncate" key={statusMessage}>
                {statusMessage}
              </span>
            </p>
          </div>
        </div>

        <div aria-hidden="true" className="mt-3.5 flex gap-1.5">
          {steps.map((step, index) => (
            <span
              className={cn(
                "h-1.5 flex-1 rounded-full transition-colors duration-500",
                index <= progressStep
                  ? "bg-indigo-500 dark:bg-indigo-400"
                  : "bg-indigo-200/70 dark:bg-white/[0.09]",
              )}
              key={step}
            />
          ))}
        </div>
      </div>

      <div className="mt-7">
        <div className="flex items-center justify-between">
          <div className="skeleton h-2.5 w-20 rounded-full" />
          <div className="skeleton h-2.5 w-14 rounded-full" />
        </div>
        <div className="mt-4 space-y-2.5">
          {[0, 1, 2].map((item) => (
            <div
              className="flex items-start gap-3 rounded-xl border border-zinc-200/60 bg-white/50 p-3.5 dark:border-white/[0.06] dark:bg-white/[0.015]"
              key={item}
            >
              <div className="skeleton size-6 shrink-0 rounded-md" />
              <div className="flex-1 space-y-2 py-0.5">
                <div className="skeleton h-2.5 w-[92%] rounded-full" />
                <div className="skeleton h-2.5 w-[60%] rounded-full" />
              </div>
              <div className="skeleton mt-0.5 size-7 shrink-0 rounded-lg" />
            </div>
          ))}
        </div>
      </div>

      <div className="mt-7 border-t border-zinc-200/60 pt-6 dark:border-white/[0.06]">
        <div className="flex items-center justify-between">
          <div className="skeleton h-2.5 w-24 rounded-full" />
          <div className="skeleton h-2.5 w-16 rounded-full" />
        </div>
        <div className="mt-4 space-y-3.5 rounded-2xl border border-zinc-200/60 bg-white/50 p-5 dark:border-white/[0.06] dark:bg-white/[0.015]">
          <div className="skeleton h-3 w-[96%] rounded-full" />
          <div className="skeleton h-3 w-[88%] rounded-full" />
          <div className="skeleton h-3 w-[72%] rounded-full" />
          <div className="h-2" />
          <div className="skeleton h-3 w-[91%] rounded-full" />
          <div className="skeleton h-3 w-[84%] rounded-full" />
          <div className="skeleton h-3 w-[55%] rounded-full" />
        </div>
      </div>
    </div>
  );
}

function ErrorState({
  message,
  onRegenerate,
}: {
  message: string;
  onRegenerate: () => void;
}) {
  return (
    <div className="flex min-h-[590px] flex-col items-center justify-center p-8 text-center lg:min-h-[674px]">
      <div className="flex size-12 items-center justify-center rounded-2xl border border-red-200 bg-red-50 text-red-500 dark:border-red-400/20 dark:bg-red-400/[0.08] dark:text-red-400">
        <TriangleAlert className="size-5" strokeWidth={1.8} />
      </div>
      <h3 className="mt-4 text-[19px] font-semibold tracking-[-0.025em] text-zinc-900 dark:text-zinc-100">
        That draft did not land.
      </h3>
      <p className="mt-2 max-w-sm text-[14px] leading-relaxed text-zinc-500 dark:text-zinc-400">
        {message}
      </p>
      <button
        className="mt-5 inline-flex h-10 items-center gap-2 rounded-lg bg-zinc-950 px-4 text-[13.5px] font-semibold text-white transition hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
        onClick={onRegenerate}
        type="button"
      >
        <RotateCcw className="size-4" strokeWidth={2} />
        Try again
      </button>
      <p className="mt-4 flex items-center gap-1.5 text-[12px] text-zinc-500 dark:text-zinc-400">
        <AlertCircle className="size-3.5" strokeWidth={1.8} />
        If this keeps happening, check the API key for the selected model in .env.local
      </p>
    </div>
  );
}

function HookCard({
  hook,
  index,
  copied,
  selected,
  onCopy,
  onSelect,
}: {
  hook: string;
  index: number;
  copied: boolean;
  selected: boolean;
  onCopy: () => void;
  onSelect: () => void;
}) {
  return (
    <div
      className={cn(
        "group flex items-start gap-2 rounded-xl border p-2 transition duration-200",
        selected
          ? "border-indigo-300/90 bg-indigo-50/70 shadow-[0_10px_26px_-22px_rgba(79,70,229,0.7)] dark:border-indigo-400/35 dark:bg-indigo-400/[0.09]"
          : "border-zinc-200/80 bg-white/70 hover:border-zinc-300 hover:shadow-[0_8px_20px_-16px_rgba(24,24,27,0.3)] dark:border-white/[0.07] dark:bg-white/[0.025] dark:hover:border-white/[0.13]",
      )}
    >
      <button
        aria-label={`Use hook ${index + 1} as the opening line`}
        aria-pressed={selected}
        className="flex flex-1 items-start gap-3 rounded-lg p-1.5 text-left transition"
        onClick={onSelect}
        title={selected ? "Click to restore the original opener" : "Use this hook in the draft"}
        type="button"
      >
        <span
          className={cn(
            "flex size-7 shrink-0 items-center justify-center rounded-md border font-mono text-[11.5px] font-medium transition",
            selected
              ? "border-indigo-500 bg-indigo-500 text-white dark:border-indigo-400 dark:bg-indigo-400 dark:text-zinc-950"
              : "border-zinc-200/70 bg-zinc-50 text-zinc-400 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-500",
          )}
        >
          {String(index + 1).padStart(2, "0")}
        </span>

        <span className="flex-1 pt-0.5">
          <span
            className={cn(
              "block text-[15px] font-medium leading-relaxed tracking-[-0.01em] transition",
              selected
                ? "text-zinc-900 dark:text-zinc-50"
                : "text-zinc-700 dark:text-zinc-300",
            )}
          >
            {hook}
          </span>
          {selected ? (
            <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-indigo-500/10 px-2 py-0.5 text-[11.5px] font-semibold uppercase tracking-[0.07em] text-indigo-600 dark:bg-indigo-400/15 dark:text-indigo-300">
              <Check className="size-3" strokeWidth={3} />
              In draft
            </span>
          ) : null}
        </span>
      </button>

      <button
        aria-label={`Copy hook ${index + 1}`}
        className={cn(
          "mt-1 flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 transition",
          copied
            ? "border-emerald-200 bg-emerald-50 text-emerald-600 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-400"
            : "border-zinc-200/80 bg-white text-zinc-400 hover:border-zinc-300 hover:text-zinc-800 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-500 dark:hover:border-white/[0.15] dark:hover:text-zinc-200",
        )}
        onClick={onCopy}
        title={copied ? "Copied" : "Copy hook"}
        type="button"
      >
        {copied ? (
          <Check className="size-3.5" strokeWidth={2.4} />
        ) : (
          <Copy className="size-3.5" strokeWidth={1.9} />
        )}
        <span className="hidden text-[12px] font-medium sm:inline">
          {copied ? "Copied" : "Copy"}
        </span>
      </button>
    </div>
  );
}

function TweetCard({
  tweet,
  index,
  total,
  copied,
  onCopy,
  onChange,
}: {
  tweet: string;
  index: number;
  total: number;
  copied: boolean;
  onCopy: () => void;
  onChange: (value: string) => void;
}) {
  const length = countCharacters(tweet);
  const isOver = length > 280;
  const isTight = length > 250 && !isOver;

  return (
    <div className="rounded-xl border border-zinc-200/80 bg-white/70 p-3.5 transition focus-within:border-indigo-300/80 hover:border-zinc-300 dark:border-white/[0.07] dark:bg-white/[0.025] dark:focus-within:border-indigo-400/35 dark:hover:border-white/[0.13]">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="flex size-7 items-center justify-center rounded-full bg-zinc-950 font-mono text-[11.5px] font-semibold text-white dark:bg-white dark:text-zinc-950">
            {index + 1}
          </span>
          <span className="text-[12.5px] font-medium text-zinc-500 dark:text-zinc-400">
            Tweet {index + 1} of {total}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={cn(
              "font-mono text-[12px] tabular-nums",
              isOver
                ? "font-semibold text-red-500"
                : isTight
                  ? "text-amber-500"
                  : "text-zinc-500 dark:text-zinc-400",
            )}
          >
            {length} / 280
          </span>
          <div className="h-1.5 w-10 overflow-hidden rounded-full bg-zinc-100 dark:bg-white/[0.07]">
            <div
              className={cn(
                "h-full rounded-full transition-all",
                isOver
                  ? "bg-red-500"
                  : isTight
                    ? "bg-amber-400"
                    : "bg-zinc-300 dark:bg-zinc-600",
              )}
              style={{ width: `${Math.min(100, (length / 280) * 100)}%` }}
            />
          </div>
          <button
            aria-label={`Copy tweet ${index + 1}`}
            className={cn(
              "flex size-7 items-center justify-center rounded-md border transition",
              copied
                ? "border-emerald-200 bg-emerald-50 text-emerald-600 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-400"
                : "border-zinc-200/80 bg-white text-zinc-400 hover:text-zinc-800 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-500 dark:hover:text-zinc-200",
            )}
            onClick={onCopy}
            title={copied ? "Copied" : `Copy tweet ${index + 1}`}
            type="button"
          >
            {copied ? (
              <Check className="size-3" strokeWidth={2.5} />
            ) : (
              <Copy className="size-3" strokeWidth={1.9} />
            )}
          </button>
        </div>
      </div>

      <div className="mt-3">
        <AutoResizeTextarea
          ariaLabel={`Edit tweet ${index + 1}`}
          className="text-[15px] leading-relaxed"
          onChange={onChange}
          value={tweet}
        />
      </div>

      {isOver ? (
        <p className="mt-2 flex items-center gap-1 text-[12px] font-medium text-red-500">
          <AlertCircle className="size-3" strokeWidth={2.2} />
          Trim {length - 280} characters before posting
        </p>
      ) : null}
    </div>
  );
}

export function OutputPanel({
  result,
  isLoading,
  error,
  copiedKey,
  selectedHook,
  showPreview,
  statusMessage,
  steps,
  progressStep,
  onCopy,
  onSelectHook,
  onUpdateBody,
  onSaveDraft,
  onShareX,
  onShareLinkedIn,
  onPreviewChange,
  onRegenerate,
}: OutputPanelProps) {
  const copyAllText = result
    ? result.platform === "linkedin"
      ? (result.body[0] ?? "")
      : result.body.join("\n\n")
    : "";
  const linkedinText = result?.body[0] ?? "";
  const platformLabel = result ? getPlatform(result.platform) : null;
  const toneLabel = result ? getTone(result.tone) : null;
  const totalCharacters = result
    ? countCharacters(result.body.join(""))
    : 0;

  return (
    <section className="relative flex min-h-[590px] flex-col overflow-hidden rounded-[24px] border border-zinc-200/80 bg-white/80 shadow-[0_1px_2px_rgba(16,24,40,0.03),0_24px_60px_-36px_rgba(16,24,40,0.2)] backdrop-blur-xl lg:min-h-[674px] dark:border-white/[0.08] dark:bg-[#0d0e12]/85 dark:shadow-[0_1px_0_rgba(255,255,255,0.03)_inset,0_28px_70px_-40px_rgba(0,0,0,0.9)]">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-zinc-300/60 to-transparent dark:via-white/10" />

      <div className="relative z-20 flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200/70 px-5 py-4 dark:border-white/[0.07]">
        <div className="flex items-center gap-2.5">
          <div className="flex size-8 items-center justify-center rounded-lg border border-zinc-200/80 bg-zinc-50 text-zinc-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-300">
            <Sparkles className="size-[15px]" strokeWidth={1.8} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-zinc-900 dark:text-zinc-100">
                Your draft
              </h2>
              {result ? (
                <span className="flex items-center gap-1 rounded-full border border-emerald-200/80 bg-emerald-50 px-2 py-0.5 text-[11.5px] font-semibold uppercase tracking-[0.07em] text-emerald-600 dark:border-emerald-400/20 dark:bg-emerald-400/[0.08] dark:text-emerald-400">
                  <span className="size-1.5 rounded-full bg-emerald-500" />
                  Ready
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 text-[12.5px] text-zinc-500 dark:text-zinc-400">
              {result
                ? `${result.body.length} ${result.platform === "x" ? "tweets" : "post"} · ${totalCharacters.toLocaleString()} characters`
                : "Your content will appear here"}
            </p>
          </div>
        </div>

        {result ? (
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <PreviewToggle checked={showPreview} onChange={onPreviewChange} />
            <button
              aria-label="Generate another draft"
              className="flex size-9 items-center justify-center rounded-lg border border-zinc-200/80 bg-white text-zinc-400 transition hover:border-zinc-300 hover:text-zinc-800 dark:border-white/[0.09] dark:bg-white/[0.03] dark:text-zinc-400 dark:hover:border-white/[0.16] dark:hover:text-zinc-200"
              onClick={onRegenerate}
              title="Generate another draft"
              type="button"
            >
              <RotateCcw className="size-4" strokeWidth={1.9} />
            </button>
            <button
              aria-label="Save draft to history"
              className="flex h-9 items-center gap-1.5 rounded-lg border border-zinc-200/80 bg-white px-3 text-[12.5px] font-semibold text-zinc-600 transition hover:border-zinc-300 hover:text-zinc-900 dark:border-white/[0.09] dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:border-white/[0.16] dark:hover:text-zinc-100"
              onClick={onSaveDraft}
              title="Save draft to history"
              type="button"
            >
              <Bookmark className="size-3.5" strokeWidth={2} />
              <span className="hidden sm:inline">Save draft</span>
            </button>
            <button
              aria-label="Post to X"
              className="flex h-9 items-center gap-1.5 rounded-lg border border-zinc-200/80 bg-white px-3 text-[12.5px] font-semibold text-zinc-600 transition hover:border-zinc-300 hover:text-zinc-900 dark:border-white/[0.09] dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:border-white/[0.16] dark:hover:text-zinc-100"
              onClick={onShareX}
              title="Open X with your opener prefilled"
              type="button"
            >
              <XIcon className="size-3.5" />
              <span className="hidden sm:inline">Post to X</span>
            </button>
            <button
              aria-label="Share on LinkedIn"
              className={cn(
                "flex h-9 items-center gap-1.5 rounded-lg border px-3 text-[12.5px] font-semibold transition",
                copiedKey === "linkedin-share"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-600 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-400"
                  : "border-zinc-200/80 bg-white text-zinc-600 hover:border-zinc-300 hover:text-zinc-900 dark:border-white/[0.09] dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:border-white/[0.16] dark:hover:text-zinc-100",
              )}
              onClick={onShareLinkedIn}
              title="Copy the draft and open LinkedIn"
              type="button"
            >
              {copiedKey === "linkedin-share" ? (
                <Check className="size-3.5" strokeWidth={2.4} />
              ) : (
                <LinkedInIcon className="size-3.5 text-[#0A66C2]" />
              )}
              <span className="hidden sm:inline">
                {copiedKey === "linkedin-share" ? "Copied" : "LinkedIn"}
              </span>
            </button>
            <button
              className={cn(
                "flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-[13px] font-semibold transition",
                copiedKey === "all"
                  ? "bg-emerald-600 text-white dark:bg-emerald-500 dark:text-zinc-950"
                  : "bg-zinc-950 text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200",
              )}
              onClick={() =>
                onCopy(
                  copyAllText,
                  "all",
                  result.platform === "x" ? "Full thread copied" : "Full post copied",
                )
              }
              type="button"
            >
              {copiedKey === "all" ? (
                <Check className="size-3.5" strokeWidth={2.3} />
              ) : (
                <Copy className="size-3.5" strokeWidth={2} />
              )}
              {copiedKey === "all" ? "Copied" : "Copy all"}
            </button>
          </div>
        ) : null}
      </div>

      {isLoading ? (
        <LoadingState
          progressStep={progressStep}
          statusMessage={statusMessage}
          steps={steps}
        />
      ) : null}

      {!isLoading && error && !result ? (
        <ErrorState message={error} onRegenerate={onRegenerate} />
      ) : null}

      {!isLoading && !result && !error ? <EmptyState /> : null}

      {!isLoading && result ? (
        showPreview ? (
          <div className="relative flex-1">
            <MobilePreview result={result} />
          </div>
        ) : (
          <div className="relative flex-1 p-5 sm:p-6">
            {error ? (
              <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] leading-5 text-red-700 dark:border-red-400/20 dark:bg-red-400/[0.07] dark:text-red-300">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={2} />
                <div>
                  <p className="font-semibold">Could not refresh this draft.</p>
                  <p>{error}</p>
                </div>
              </div>
            ) : null}

            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[12px] font-medium uppercase tracking-[0.14em] text-zinc-500 dark:text-zinc-400">
                    01 · Openers
                  </span>
                  <span className="h-px w-5 bg-zinc-200 dark:bg-zinc-800" />
                </div>
                <h3 className="mt-1.5 text-[18px] font-semibold tracking-[-0.025em] text-zinc-900 dark:text-zinc-100">
                  Pick your hook
                </h3>
                <p className="mt-1 text-[13px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                  Click a hook to swap it into the opening line of your draft.
                </p>
              </div>
              <span
                className={cn(
                  "mt-0.5 rounded-full border px-2.5 py-1 text-[12px] font-medium",
                  selectedHook !== null
                    ? "border-indigo-300/80 bg-indigo-50 text-indigo-600 dark:border-indigo-400/25 dark:bg-indigo-400/10 dark:text-indigo-300"
                    : "border-zinc-200/80 bg-zinc-50 text-zinc-500 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-400",
                )}
              >
                {selectedHook !== null
                  ? `Hook ${String(selectedHook + 1).padStart(2, "0")} in use`
                  : "3 variations"}
              </span>
            </div>

            <div className="mt-4 space-y-2.5">
              {result.hooks.map((hook, index) => (
                <HookCard
                  copied={copiedKey === `hook-${index}`}
                  hook={hook}
                  index={index}
                  key={`${index}-${hook.slice(0, 18)}`}
                  onCopy={() =>
                    onCopy(hook, `hook-${index}`, `Hook ${index + 1} copied`)
                  }
                  onSelect={() => onSelectHook(index)}
                  selected={selectedHook === index}
                />
              ))}
            </div>

            <div className="my-6 h-px w-full bg-zinc-200/70 dark:bg-white/[0.06]" />

            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[12px] font-medium uppercase tracking-[0.14em] text-zinc-500 dark:text-zinc-400">
                    02 · Draft
                  </span>
                  <span className="h-px w-5 bg-zinc-200 dark:bg-zinc-800" />
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <h3 className="text-[18px] font-semibold tracking-[-0.025em] text-zinc-900 dark:text-zinc-100">
                    Ready to publish
                  </h3>
                  {platformLabel ? (
                    <PlatformBadge platform={platformLabel.id} />
                  ) : null}
                  {toneLabel ? (
                    <span className="inline-flex items-center gap-1 rounded-md border border-zinc-200/80 bg-white px-2 py-1 text-[12px] font-medium text-zinc-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-300">
                      <CircleCheck className="size-3 text-indigo-500 dark:text-indigo-400" strokeWidth={2} />
                      {toneLabel.label}
                    </span>
                  ) : null}
                  {result.model ? <ModelBadge model={result.model} /> : null}
                  {selectedHook !== null ? (
                    <span className="inline-flex items-center gap-1 rounded-md border border-indigo-200/80 bg-indigo-50 px-2 py-1 text-[12px] font-medium text-indigo-600 dark:border-indigo-400/25 dark:bg-indigo-400/10 dark:text-indigo-300">
                      <Quote className="size-3 fill-current" strokeWidth={2} />
                      Opener: hook {String(selectedHook + 1).padStart(2, "0")}
                    </span>
                  ) : null}
                </div>
              </div>
              {result.platform === "linkedin" ? (
                <div className="mt-0.5 text-right text-[12px] leading-5 text-zinc-500 dark:text-zinc-400">
                  <p className="font-mono tabular-nums">
                    {countCharacters(linkedinText).toLocaleString()} chars
                  </p>
                  <p>{estimateReadTime(linkedinText)} min read</p>
                </div>
              ) : (
                <div className="mt-0.5 text-right text-[12px] leading-5 text-zinc-500 dark:text-zinc-400">
                  <p>{result.body.length} tweets</p>
                  <p>≤ 280 chars each</p>
                </div>
              )}
            </div>

            <p className="mt-3 flex items-center gap-1.5 text-[12.5px] text-zinc-500 dark:text-zinc-400">
              <PencilLine className="size-3.5" strokeWidth={1.9} />
              Click any line to edit. Counts and Copy all use your changes.
            </p>

            <div className="mt-4">
              {result.platform === "linkedin" ? (
                <div className="relative overflow-hidden rounded-2xl border border-zinc-200/80 bg-zinc-50/50 p-4 transition focus-within:border-indigo-300/80 sm:p-5 dark:border-white/[0.07] dark:bg-white/[0.02] dark:focus-within:border-indigo-400/35">
                  <div className="mb-3 flex items-center justify-between border-b border-zinc-200/60 pb-3 dark:border-white/[0.06]">
                    <span className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.09em] text-zinc-500 dark:text-zinc-400">
                      <LinkedInIcon className="size-3 text-[#0A66C2]" />
                      LinkedIn post
                    </span>
                    <span className="font-mono text-[11.5px] text-zinc-500 dark:text-zinc-400">
                      {countCharacters(linkedinText)} chars
                    </span>
                  </div>
                  <AutoResizeTextarea
                    ariaLabel="Edit LinkedIn post"
                    className="text-[15.5px] leading-relaxed"
                    onChange={(value) => onUpdateBody(0, value)}
                    value={linkedinText}
                  />
                </div>
              ) : (
                <div className="space-y-2.5">
                  {result.body.map((tweet, index) => (
                    <TweetCard
                      copied={copiedKey === `tweet-${index}`}
                      index={index}
                      key={`tweet-${index}`}
                      onChange={(value) => onUpdateBody(index, value)}
                      onCopy={() =>
                        onCopy(
                          tweet,
                          `tweet-${index}`,
                          `Tweet ${index + 1} copied`,
                        )
                      }
                      total={result.body.length}
                      tweet={tweet}
                    />
                  ))}
                </div>
              )}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-zinc-200/80 px-3.5 py-3 text-[12px] text-zinc-500 dark:border-white/[0.07] dark:text-zinc-400">
              <span className="flex items-center gap-1.5">
                <Check className="size-3.5 text-emerald-500" strokeWidth={2.4} />
                Human-first voice. Built to avoid AI clichés.
              </span>
              <span className="font-mono">
                {result.platform === "x"
                  ? `${result.body.length} tweets`
                  : `${estimateReadTime(linkedinText)} min read`}
              </span>
            </div>
          </div>
        )
      ) : null}
    </section>
  );
}
