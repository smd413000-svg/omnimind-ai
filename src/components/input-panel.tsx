"use client";

import {
  ArrowRight,
  ChevronDown,
  CircleCheck,
  Lightbulb,
  Loader2,
  PenLine,
  ShieldCheck,
  Sparkles,
  WandSparkles,
} from "lucide-react";
import type { RefObject } from "react";
import type { Platform, Tone } from "@/lib/content";
import {
  EXAMPLE_TOPICS,
  MAX_TOPIC_LENGTH,
  PLATFORMS,
  TONES,
  getTone,
} from "@/lib/content";
import { cn } from "@/lib/cn";
import { getModel, type ModelId } from "@/lib/models";
import { LinkedInIcon, XIcon } from "./brand-icons";
import { ModelSelector } from "./model-selector";

type InputPanelProps = {
  topic: string;
  platform: Platform;
  tone: Tone;
  model: ModelId;
  isLoading: boolean;
  error: string | null;
  statusMessage: string;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  onTopicChange: (topic: string) => void;
  onPlatformChange: (platform: Platform) => void;
  onToneChange: (tone: Tone) => void;
  onModelChange: (model: ModelId) => void;
  onGenerate: () => void;
};

function PlatformGlyph({ platform }: { platform: Platform }) {
  if (platform === "linkedin") {
    return <LinkedInIcon className="size-[15px]" />;
  }

  return <XIcon className="size-[13px]" />;
}

export function InputPanel({
  topic,
  platform,
  tone,
  model,
  isLoading,
  error,
  statusMessage,
  textareaRef,
  onTopicChange,
  onPlatformChange,
  onToneChange,
  onModelChange,
  onGenerate,
}: InputPanelProps) {
  return (
    <form
      className="relative overflow-visible rounded-[24px] border border-zinc-200/80 bg-white/80 shadow-[0_1px_2px_rgba(16,24,40,0.03),0_24px_60px_-36px_rgba(16,24,40,0.22)] backdrop-blur-xl lg:sticky lg:top-6 dark:border-white/[0.08] dark:bg-[#0d0e12]/85 dark:shadow-[0_1px_0_rgba(255,255,255,0.03)_inset,0_28px_70px_-40px_rgba(0,0,0,0.9)]"
      onSubmit={(event) => {
        event.preventDefault();
        onGenerate();
      }}
      onKeyDown={(event) => {
        if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
          event.preventDefault();
          onGenerate();
        }
      }}
    >
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-indigo-400/40 to-transparent dark:via-indigo-400/25" />

      <div className="flex items-center justify-between border-b border-zinc-200/70 px-5 py-4 dark:border-white/[0.07]">
        <div className="flex items-center gap-2.5">
          <div className="flex size-8 items-center justify-center rounded-lg border border-zinc-200/80 bg-zinc-50 text-zinc-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-300">
            <PenLine className="size-[15px]" strokeWidth={1.8} />
          </div>
          <div>
            <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-zinc-900 dark:text-zinc-100">
              Your brief
            </h2>
            <p className="mt-0.5 text-[13px] text-zinc-500 dark:text-zinc-400">
              A rough idea is enough
            </p>
          </div>
        </div>
        <span className="font-mono text-[12px] font-medium uppercase tracking-[0.14em] text-zinc-400 dark:text-zinc-500">
          Step 01
        </span>
      </div>

      <div className="space-y-6 p-5">
        <div>
          <div className="mb-2 flex items-end justify-between gap-3">
            <label
              className="text-[14px] font-semibold tracking-[-0.01em] text-zinc-700 dark:text-zinc-200"
              htmlFor="topic"
            >
              Topic or rough idea
            </label>
            <span className="font-mono text-[12px] tabular-nums text-zinc-400 dark:text-zinc-500">
              {topic.length} / {MAX_TOPIC_LENGTH}
            </span>
          </div>

          <div
            className={cn(
              "rounded-xl border border-zinc-200/90 bg-zinc-50/60 transition duration-200 focus-within:border-indigo-400 focus-within:bg-white focus-within:ring-4 focus-within:ring-indigo-500/[0.08] dark:border-white/[0.08] dark:bg-white/[0.025] dark:focus-within:border-indigo-400/60 dark:focus-within:bg-white/[0.035] dark:focus-within:ring-indigo-400/[0.08]",
              error && !topic.trim() && "border-red-300 dark:border-red-400/40",
            )}
          >
            <textarea
              aria-describedby="topic-hint"
              aria-invalid={error && !topic.trim() ? true : undefined}
              className="block min-h-[150px] w-full resize-none bg-transparent px-3.5 pb-2 pt-3.5 text-[15px] leading-relaxed text-zinc-800 outline-none placeholder:text-zinc-400 dark:text-zinc-100 dark:placeholder:text-zinc-500"
              id="topic"
              maxLength={MAX_TOPIC_LENGTH}
              onChange={(event) => onTopicChange(event.target.value)}
              placeholder="e.g. Why most founders should stop chasing virality and build in public instead."
              ref={textareaRef}
              value={topic}
            />
            <div
              className="flex items-center gap-1.5 px-3.5 pb-3 text-[12.5px] leading-5 text-zinc-500 dark:text-zinc-400"
              id="topic-hint"
            >
              <Lightbulb className="size-3.5 shrink-0" strokeWidth={1.8} />
              <span>Specific beats polished. Add an angle or a story.</span>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="mr-0.5 text-[12px] font-medium text-zinc-500 dark:text-zinc-400">
              Try
            </span>
            {EXAMPLE_TOPICS.map((example) => (
              <button
                className="rounded-full border border-zinc-200/80 bg-white px-2.5 py-1 text-[12px] font-medium text-zinc-600 transition hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-400 dark:hover:border-white/[0.14] dark:hover:bg-white/[0.06] dark:hover:text-zinc-200"
                key={example.label}
                onClick={() => {
                  onTopicChange(example.value);
                  textareaRef.current?.focus();
                }}
                type="button"
              >
                {example.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[14px] font-semibold tracking-[-0.01em] text-zinc-700 dark:text-zinc-200">
              Platform
            </span>
            <span className="text-[12.5px] text-zinc-500 dark:text-zinc-400">
              Pick where it lives
            </span>
          </div>

          <div
            aria-label="Choose a platform"
            className="grid grid-cols-2 gap-2.5"
            role="group"
          >
            {PLATFORMS.map((option) => {
              const isSelected = option.id === platform;

              return (
                <button
                  aria-pressed={isSelected}
                  className={cn(
                    "group relative rounded-xl border p-3 text-left transition duration-200",
                    isSelected
                      ? "border-indigo-400/80 bg-indigo-50/70 shadow-[0_0_0_3px_rgba(99,102,241,0.08)] dark:border-indigo-400/50 dark:bg-indigo-400/[0.08] dark:shadow-[0_0_0_3px_rgba(129,140,248,0.06)]"
                      : "border-zinc-200/90 bg-white hover:border-zinc-300 hover:bg-zinc-50/70 dark:border-white/[0.08] dark:bg-white/[0.02] dark:hover:border-white/[0.14] dark:hover:bg-white/[0.04]",
                  )}
                  key={option.id}
                  onClick={() => onPlatformChange(option.id)}
                  type="button"
                >
                  <div className="flex items-start justify-between">
                    <span
                      className={cn(
                        "flex size-7 items-center justify-center rounded-lg transition",
                        option.id === "linkedin"
                          ? "bg-[#0A66C2] text-white"
                          : "bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950",
                      )}
                    >
                      <PlatformGlyph platform={option.id} />
                    </span>
                    <CircleCheck
                      className={cn(
                        "size-3.5 transition",
                        isSelected
                          ? "text-indigo-500 dark:text-indigo-400"
                          : "text-zinc-200 opacity-0 group-hover:opacity-100 dark:text-zinc-700",
                      )}
                      strokeWidth={2.2}
                    />
                  </div>
                  <span className="mt-2.5 block text-[14.5px] font-semibold tracking-[-0.01em] text-zinc-800 dark:text-zinc-100">
                    {option.label}
                  </span>
                  <span className="mt-1 block text-[12px] leading-5 text-zinc-500 dark:text-zinc-400">
                    {option.description}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <label
              className="text-[14px] font-semibold tracking-[-0.01em] text-zinc-700 dark:text-zinc-200"
              htmlFor="tone"
            >
              Tone of voice
            </label>
            <span className="hidden items-center gap-1 text-[12.5px] text-zinc-500 sm:flex dark:text-zinc-400">
              <WandSparkles className="size-3.5" strokeWidth={1.8} />
              Human by default
            </span>
          </div>

          <div className="relative">
            <div className="pointer-events-none absolute left-3 top-1/2 flex size-5 -translate-y-1/2 items-center justify-center rounded-md bg-zinc-100 text-zinc-500 dark:bg-white/[0.06] dark:text-zinc-400">
              <Sparkles className="size-3" strokeWidth={1.8} />
            </div>
            <select
              className="h-11 w-full cursor-pointer appearance-none rounded-xl border border-zinc-200/90 bg-white pl-10 pr-9 text-[14px] font-medium text-zinc-700 outline-none transition hover:border-zinc-300 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/[0.08] dark:border-white/[0.08] dark:bg-[#111216] dark:text-zinc-200 dark:hover:border-white/[0.14] dark:focus:border-indigo-400/60 dark:focus:ring-indigo-400/[0.08]"
              id="tone"
              onChange={(event) => onToneChange(event.target.value as Tone)}
              value={tone}
            >
              {TONES.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-3 top-1/2 size-3.5 -translate-y-1/2 text-zinc-400 dark:text-zinc-500"
              strokeWidth={2}
            />
          </div>
          <p className="mt-2 pl-0.5 text-[12.5px] leading-5 text-zinc-500 dark:text-zinc-400">
            {getTone(tone).description}
          </p>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[14px] font-semibold tracking-[-0.01em] text-zinc-700 dark:text-zinc-200">
              AI model
            </span>
            <span className="hidden items-center gap-1 text-[12.5px] text-zinc-500 sm:flex dark:text-zinc-400">
              <Sparkles className="size-3.5" strokeWidth={1.8} />
              Switch anytime
            </span>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-zinc-200/90 bg-zinc-50/60 px-3 py-2.5 dark:border-white/[0.08] dark:bg-white/[0.025]">
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-zinc-700 dark:text-zinc-200">
                {getModel(model).provider}
              </p>
              <p className="mt-0.5 truncate text-[12px] text-zinc-500 dark:text-zinc-400">
                {getModel(model).description}
              </p>
            </div>
            <ModelSelector
              align="right"
              disabled={isLoading}
              onChange={onModelChange}
              value={model}
            />
          </div>
        </div>

        {error ? (
          <div
            className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] leading-5 text-red-700 dark:border-red-400/20 dark:bg-red-400/[0.07] dark:text-red-300"
            role="alert"
          >
            <span className="mt-0.5 size-1.5 shrink-0 rounded-full bg-red-500" />
            {error}
          </div>
        ) : null}

        <div>
          <button
            className="group relative flex h-[52px] w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-zinc-950 px-4 text-[14.5px] font-semibold text-white shadow-[0_8px_24px_-12px_rgba(24,24,27,0.65)] transition duration-200 hover:-translate-y-0.5 hover:bg-zinc-800 hover:shadow-[0_12px_30px_-14px_rgba(24,24,27,0.75)] active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0 dark:bg-white dark:text-zinc-950 dark:shadow-[0_8px_24px_-14px_rgba(255,255,255,0.4)] dark:hover:bg-zinc-100"
            disabled={isLoading}
            onClick={onGenerate}
            type="button"
          >
            <span className="absolute inset-0 bg-gradient-to-r from-transparent via-white/[0.08] to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100 dark:via-zinc-950/[0.04]" />
            {isLoading ? (
              <>
                <Loader2 className="size-4 animate-spin" strokeWidth={2} />
                <span className="truncate">{statusMessage}</span>
              </>
            ) : (
              <>
                <Sparkles className="size-4" strokeWidth={2} />
                <span>Generate content</span>
                <ArrowRight
                  className="size-3.5 transition-transform group-hover:translate-x-0.5"
                  strokeWidth={2}
                />
                <kbd className="absolute right-3 hidden rounded border border-white/15 bg-white/10 px-1.5 py-0.5 font-mono text-[11.5px] font-normal text-white/60 sm:block dark:border-zinc-950/10 dark:bg-zinc-950/[0.06] dark:text-zinc-500">
                  Ctrl ↵
                </kbd>
              </>
            )}
          </button>

          <div className="mt-3 flex items-center justify-center gap-1.5 text-[12px] text-zinc-500 dark:text-zinc-400">
            <ShieldCheck className="size-3.5" strokeWidth={1.8} />
            <span>Powered by {getModel(model).provider}. Your ideas stay private.</span>
          </div>
        </div>
      </div>
    </form>
  );
}
