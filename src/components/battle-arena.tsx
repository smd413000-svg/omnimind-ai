"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowUp,
  Crown,
  Handshake,
  KeyRound,
  Loader2,
  RotateCcw,
  Square,
  Swords,
  Timer,
  TriangleAlert,
  Trophy,
  X,
  Zap,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { getModel, isModelId, type ModelId } from "@/lib/models";
import { canUseFree, consumeUsage, usageLimitMessage, useDailyUsage } from "@/lib/usage";
import { userKeyHeaders } from "@/lib/user-keys";
import { Markdown } from "./markdown";
import { ModelSelector } from "./model-selector";

const BATTLE_MODELS: ModelId[] = ["gemini", "groq", "openrouter"];
const DEFAULT_LEFT_MODEL: ModelId = "gemini";
const DEFAULT_RIGHT_MODEL: ModelId = "groq";

const EXAMPLE_PROMPTS = [
  "Explain how HTTPS keeps a website secure, in plain English.",
  "Write a punchy 30-second ad script for a coffee subscription.",
  "Plan a 3-day budget trip to Tokyo for a first-time visitor.",
];

const VOTE_OPTIONS = [
  { id: "a", emoji: "👈", label: "Model A Wins" },
  { id: "b", emoji: "👉", label: "Model B Wins" },
  { id: "tie", emoji: "🤝", label: "Tie" },
] as const;

type SideKey = "a" | "b";
type SideStatus = "idle" | "streaming" | "done" | "error" | "stopped";
type Vote = SideKey | "tie" | null;

type BattleSide = {
  model: ModelId;
  text: string;
  ms: number;
  startedAt: number;
  status: SideStatus;
  error: string | null;
};

type BattleState = {
  prompt: string;
  a: BattleSide;
  b: BattleSide;
};

type BattleArenaProps = {
  onOpenSettings: () => void;
  onOpenPricing: () => void;
};

function formatElapsed(ms: number) {
  return `${(Math.max(0, ms) / 1000).toFixed(1)}s`;
}

function TypingDots() {
  return (
    <div className="flex items-center gap-1 py-1" aria-label="Model is thinking">
      {[0, 1, 2].map((dot) => (
        <span
          className="size-1.5 animate-bounce rounded-full bg-indigo-400 dark:bg-indigo-400"
          key={dot}
          style={{ animationDelay: `${dot * 140}ms` }}
        />
      ))}
    </div>
  );
}

function SideBadge({ side, className }: { side: SideKey; className?: string }) {
  return (
    <span
      className={cn(
        "flex size-6 shrink-0 items-center justify-center rounded-md border text-[11px] font-bold",
        side === "a"
          ? "border-indigo-200/80 bg-indigo-50 text-indigo-600 dark:border-indigo-400/25 dark:bg-indigo-400/10 dark:text-indigo-300"
          : "border-rose-200/80 bg-rose-50 text-rose-600 dark:border-rose-400/25 dark:bg-rose-400/10 dark:text-rose-300",
        className,
      )}
    >
      {side === "a" ? "A" : "B"}
    </span>
  );
}

function TimerBadge({ side }: { side: BattleSide }) {
  const tone =
    side.status === "streaming"
      ? "border-indigo-200 bg-indigo-50 text-indigo-600 dark:border-indigo-400/25 dark:bg-indigo-400/10 dark:text-indigo-300"
      : side.status === "error"
        ? "border-red-200 bg-red-50 text-red-600 dark:border-red-400/25 dark:bg-red-400/10 dark:text-red-300"
        : "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300";

  return (
    <span
      className={cn(
        "flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 font-mono text-[10.5px] font-semibold tabular-nums",
        tone,
      )}
      title={
        side.status === "streaming"
          ? "Response time so far"
          : side.status === "error"
            ? "Failed after this long"
            : "Response time"
      }
    >
      {side.status === "streaming" ? (
        <Loader2 className="size-2.5 animate-spin" strokeWidth={2.4} />
      ) : side.status === "error" ? (
        <TriangleAlert className="size-2.5" strokeWidth={2.4} />
      ) : (
        <Timer className="size-2.5" strokeWidth={2.4} />
      )}
      {formatElapsed(side.ms)}
    </span>
  );
}

function BattleColumn({
  label,
  side,
  sideKey,
  vote,
}: {
  label: string;
  side: BattleSide;
  sideKey: SideKey;
  vote: Vote;
}) {
  const isVoted = vote === sideKey;
  const isTie = vote === "tie";
  const highlighted = isVoted || isTie;
  const dimmed = vote !== null && !highlighted;

  return (
    <article
      className={cn(
        "relative flex flex-col overflow-hidden rounded-2xl border bg-white/80 shadow-[0_18px_44px_-34px_rgba(16,24,40,0.4)] backdrop-blur transition dark:bg-[#0d0e12]/85",
        highlighted
          ? "border-emerald-300 ring-2 ring-emerald-400/35 dark:border-emerald-400/45 dark:ring-emerald-400/20"
          : "border-zinc-200/80 dark:border-white/[0.08]",
        dimmed && "opacity-70",
      )}
    >
      {highlighted ? (
        <span className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/70 to-transparent" />
      ) : null}

      <div className="flex items-center gap-2 border-b border-zinc-200/70 px-3 py-2.5 dark:border-white/[0.07]">
        <SideBadge side={sideKey} />
        <div className="min-w-0 flex-1">
          <p className="text-[9.5px] font-bold uppercase tracking-[0.12em] text-zinc-400 dark:text-zinc-500">
            {label}
          </p>
          <p className="flex items-center gap-1 truncate text-[12.5px] font-semibold text-zinc-800 dark:text-zinc-100">
            {getModel(side.model).shortLabel}
            {isVoted ? (
              <Trophy
                className="size-3.5 shrink-0 text-emerald-500 dark:text-emerald-400"
                strokeWidth={2.4}
              />
            ) : null}
          </p>
        </div>
        <TimerBadge side={side} />
      </div>

      <div className="min-h-[150px] flex-1 px-3 py-3 sm:px-4 sm:py-4">
        {side.error ? (
          <div className="mb-2 flex items-start gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2 py-1.5 text-[11.5px] leading-relaxed text-red-700 dark:border-red-400/20 dark:bg-red-400/[0.08] dark:text-red-300">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" strokeWidth={2} />
            <p className="min-w-0 flex-1">{side.error}</p>
          </div>
        ) : null}

        {side.text ? (
          <Markdown content={side.text} />
        ) : side.status === "streaming" ? (
          <TypingDots />
        ) : side.status === "done" ? (
          <p className="text-[12px] text-zinc-400 dark:text-zinc-500">
            This model returned an empty answer.
          </p>
        ) : side.status === "stopped" ? (
          <p className="text-[12px] text-zinc-400 dark:text-zinc-500">
            Stopped before any text arrived.
          </p>
        ) : null}

        {side.status === "streaming" && side.text ? (
          <span className="mt-2 block h-4 w-1.5 animate-pulse rounded-full bg-indigo-500/80" />
        ) : null}
      </div>
    </article>
  );
}

export function BattleArena({ onOpenSettings, onOpenPricing }: BattleArenaProps) {
  const usage = useDailyUsage();
  const chatLimitReached = !usage.unlimited && usage.remaining.chat <= 0;

  const [leftModel, setLeftModel] = useState<ModelId>(DEFAULT_LEFT_MODEL);
  const [rightModel, setRightModel] = useState<ModelId>(DEFAULT_RIGHT_MODEL);
  const [prompt, setPrompt] = useState("");
  const [battle, setBattle] = useState<BattleState | null>(null);
  const [vote, setVote] = useState<Vote>(null);
  const [error, setError] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const streaming = Boolean(
    battle &&
      (battle.a.status === "streaming" || battle.b.status === "streaming"),
  );

  useLayoutEffect(() => {
    const element = textareaRef.current;
    if (!element) return;

    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, 180)}px`;
  }, [prompt]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!streaming) return;

    const timer = window.setInterval(() => {
      const now = performance.now();

      setBattle((current) => {
        if (!current) return current;

        const a: BattleSide =
          current.a.status === "streaming"
            ? { ...current.a, ms: now - current.a.startedAt }
            : current.a;
        const b: BattleSide =
          current.b.status === "streaming"
            ? { ...current.b, ms: now - current.b.startedAt }
            : current.b;

        if (a === current.a && b === current.b) return current;

        return { ...current, a, b };
      });
    }, 100);

    return () => window.clearInterval(timer);
  }, [streaming]);

  function pickPrompt(value: string) {
    setPrompt(value);
    window.requestAnimationFrame(() => textareaRef.current?.focus());
  }

  function clearBattle() {
    abortRef.current?.abort();
    abortRef.current = null;
    setBattle(null);
    setVote(null);
    setError(null);
    scrollRef.current?.scrollTo({ top: 0 });
  }

  function stopBattle() {
    abortRef.current?.abort();
  }

  function toggleVote(next: SideKey | "tie") {
    setVote((current) => (current === next ? null : next));
  }

  async function streamSide(
    key: SideKey,
    model: ModelId,
    text: string,
    startedAt: number,
    controller: AbortController,
  ) {
    let full = "";
    let served: ModelId = model;

    const update = (patch: Partial<BattleSide>) => {
      setBattle((current) =>
        current
          ? { ...current, [key]: { ...current[key], ...patch } }
          : current,
      );
    };

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...userKeyHeaders(),
        },
        body: JSON.stringify({
          persona: "general",
          model,
          messages: [{ role: "user", content: text }],
        }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        let message = "This model could not respond. Please try again.";

        try {
          const payload = (await response.json()) as { error?: unknown };
          if (typeof payload.error === "string") message = payload.error;
        } catch {
          // Keep the fallback message.
        }

        throw new Error(message);
      }

      const servedHeader = response.headers.get("X-OmniMind-Model");
      if (isModelId(servedHeader)) served = servedHeader;

      const reader = response.body.getReader();
      const decoder = new TextDecoder();

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        full += decoder.decode(value, { stream: true });
        update({
          text: full,
          ms: performance.now() - startedAt,
          model: served,
        });
      }

      full += decoder.decode();

      const finalText = full.trim();
      update({
        text: finalText,
        ms: performance.now() - startedAt,
        model: served,
        status: "done",
      });

      return finalText;
    } catch (caught) {
      const partial = full.trim();
      const aborted = controller.signal.aborted;

      update({
        text: partial,
        ms: performance.now() - startedAt,
        model: served,
        status: aborted ? "stopped" : "error",
        error: aborted
          ? null
          : caught instanceof TypeError
            ? "Could not reach the server. Check your connection."
            : caught instanceof Error
              ? caught.message
              : "Something went wrong. Please try again.",
      });

      return partial;
    }
  }

  async function runBattle() {
    const text = prompt.trim();
    if (!text || streaming) return;

    if (!canUseFree("chat")) {
      setError(usageLimitMessage("chat"));
      return;
    }

    const controller = new AbortController();
    const startedAt = performance.now();
    const initialSide = (model: ModelId): BattleSide => ({
      model,
      text: "",
      ms: 0,
      startedAt,
      status: "streaming",
      error: null,
    });

    abortRef.current = controller;
    setError(null);
    setVote(null);
    setBattle({
      prompt: text,
      a: initialSide(leftModel),
      b: initialSide(rightModel),
    });
    setPrompt("");
    window.requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    });

    const [leftText, rightText] = await Promise.all([
      streamSide("a", leftModel, text, startedAt, controller),
      streamSide("b", rightModel, text, startedAt, controller),
    ]);

    abortRef.current = null;

    // A whole battle is a single chat credit, and only when it produced text.
    if (leftText || rightText) consumeUsage("chat");
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#f7f7f4] text-zinc-950 dark:bg-[#08090b] dark:text-zinc-50">
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-zinc-200/70 bg-[#f7f7f4]/85 px-3 backdrop-blur-xl sm:px-5 dark:border-white/[0.07] dark:bg-[#08090b]/85">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-amber-200/70 bg-gradient-to-br from-amber-50 to-orange-50 text-amber-600 shadow-sm dark:border-amber-400/25 dark:from-amber-400/10 dark:to-orange-400/10 dark:text-amber-300">
            <Swords className="size-4" strokeWidth={1.9} />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-[14px] font-semibold tracking-[-0.02em] text-zinc-900 dark:text-zinc-100">
                Battle Arena
              </h1>
              <span className="hidden shrink-0 rounded-full border border-amber-200/80 bg-amber-50 px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.08em] text-amber-700 sm:inline dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-300">
                Hot
              </span>
            </div>
            <p className="hidden text-[11px] text-zinc-500 sm:block dark:text-zinc-400">
              Two models. One prompt. You pick the winner.
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span className="hidden items-center gap-1.5 rounded-full border border-zinc-200/70 bg-white/70 px-2.5 py-1.5 text-[11px] font-medium text-zinc-500 shadow-sm sm:flex dark:border-white/[0.07] dark:bg-white/[0.03] dark:text-zinc-400">
            <Zap
              className="size-3 text-amber-500 dark:text-amber-400"
              strokeWidth={2.2}
            />
            {usage.unlimited
              ? "Unlimited battles"
              : `${usage.remaining.chat} chat${usage.remaining.chat === 1 ? "" : "s"} left`}
          </span>
          {battle && !streaming ? (
            <button
              className="flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200/80 bg-white/70 px-2.5 text-[11.5px] font-semibold text-zinc-600 transition hover:border-zinc-300 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:border-white/[0.16] dark:hover:text-white"
              onClick={clearBattle}
              title="Clear this battle"
              type="button"
            >
              <RotateCcw className="size-3.5" strokeWidth={2.2} />
              <span className="hidden sm:inline">New battle</span>
            </button>
          ) : null}
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto" ref={scrollRef}>
        <div className="mx-auto w-full max-w-[1240px] px-3 py-4 sm:px-6 sm:py-6">
          <section className="rounded-2xl border border-zinc-200/80 bg-white/70 p-3 shadow-[0_18px_44px_-36px_rgba(16,24,40,0.35)] backdrop-blur sm:p-4 dark:border-white/[0.08] dark:bg-[#0d0e12]/80">
            <div className="grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-center sm:gap-3">
              <div className="rounded-xl border border-indigo-200/60 bg-indigo-50/40 p-2.5 dark:border-indigo-400/20 dark:bg-indigo-400/[0.05]">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-[9.5px] font-bold uppercase tracking-[0.12em] text-indigo-500/80 dark:text-indigo-300/80">
                    Model A (Left)
                  </span>
                  <SideBadge side="a" />
                </div>
                <ModelSelector
                  align="left"
                  disabled={streaming}
                  onChange={setLeftModel}
                  options={BATTLE_MODELS}
                  value={leftModel}
                />
              </div>

              <div className="flex items-center justify-center">
                <span className="flex size-9 items-center justify-center rounded-full border border-amber-200/80 bg-gradient-to-br from-amber-50 to-orange-50 text-[10px] font-black uppercase tracking-[0.05em] text-amber-600 shadow-sm dark:border-amber-400/25 dark:from-amber-400/10 dark:to-orange-400/10 dark:text-amber-300">
                  VS
                </span>
              </div>

              <div className="rounded-xl border border-rose-200/60 bg-rose-50/40 p-2.5 dark:border-rose-400/20 dark:bg-rose-400/[0.05]">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-[9.5px] font-bold uppercase tracking-[0.12em] text-rose-500/80 dark:text-rose-300/80">
                    Model B (Right)
                  </span>
                  <SideBadge side="b" />
                </div>
                <ModelSelector
                  align="left"
                  disabled={streaming}
                  onChange={setRightModel}
                  options={BATTLE_MODELS}
                  value={rightModel}
                />
              </div>
            </div>
          </section>

          {battle ? (
            <>
              <div className="mt-3 flex items-start gap-2.5 rounded-2xl border border-zinc-200/80 bg-white/70 px-3 py-2.5 backdrop-blur dark:border-white/[0.08] dark:bg-white/[0.025]">
                <span className="mt-0.5 shrink-0 rounded-md bg-zinc-950 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.08em] text-white dark:bg-white dark:text-zinc-950">
                  You
                </span>
                <p className="min-w-0 flex-1 whitespace-pre-wrap text-[13px] leading-relaxed text-zinc-700 dark:text-zinc-200">
                  {battle.prompt}
                </p>
                {streaming ? (
                  <span className="mt-0.5 hidden shrink-0 items-center gap-1 text-[10.5px] font-semibold text-indigo-500 sm:flex dark:text-indigo-300">
                    <Loader2 className="size-3 animate-spin" strokeWidth={2.4} />
                    Streaming
                  </span>
                ) : null}
              </div>

              <div className="mt-3 grid items-start gap-3 sm:grid-cols-2">
                <BattleColumn
                  label="Model A · Left"
                  side={battle.a}
                  sideKey="a"
                  vote={vote}
                />
                <BattleColumn
                  label="Model B · Right"
                  side={battle.b}
                  sideKey="b"
                  vote={vote}
                />
              </div>

              {!streaming && (battle.a.text || battle.b.text) ? (
                <section className="mt-3 rounded-2xl border border-zinc-200/80 bg-white/80 p-3 shadow-sm backdrop-blur sm:p-4 dark:border-white/[0.08] dark:bg-[#0d0e12]/85">
                  <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-2.5">
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-amber-200/80 bg-amber-50 text-amber-600 dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-300">
                        <Trophy className="size-4" strokeWidth={2} />
                      </span>
                      <div>
                        <p className="text-[13px] font-semibold tracking-[-0.01em] text-zinc-900 dark:text-zinc-100">
                          Vote Best Answer
                        </p>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          {vote
                            ? "Vote recorded. Pick another to change it."
                            : "One battle counts as a single chat credit."}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5 sm:flex sm:items-center">
                      {VOTE_OPTIONS.map((option) => {
                        const selected = vote === option.id;

                        return (
                          <button
                            aria-pressed={selected}
                            className={cn(
                              "flex h-9 items-center justify-center gap-1.5 rounded-xl border px-2.5 text-[11.5px] font-semibold transition",
                              selected
                                ? "border-emerald-300 bg-emerald-50 text-emerald-700 shadow-sm dark:border-emerald-400/35 dark:bg-emerald-400/10 dark:text-emerald-300"
                                : "border-zinc-200/80 bg-white text-zinc-600 hover:border-zinc-300 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:border-white/[0.16] dark:hover:text-white",
                            )}
                            key={option.id}
                            onClick={() => toggleVote(option.id)}
                            type="button"
                          >
                            <span aria-hidden="true">{option.emoji}</span>
                            <span className="whitespace-nowrap">{option.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </section>
              ) : null}
            </>
          ) : (
            <section className="relative mt-4 overflow-hidden rounded-[24px] border border-zinc-200/80 bg-white/70 px-4 py-7 text-center shadow-[0_24px_60px_-38px_rgba(16,24,40,0.28)] backdrop-blur-xl sm:mt-6 sm:px-8 sm:py-9 dark:border-white/[0.08] dark:bg-[#0d0e12]/80">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-28 left-1/2 h-64 w-[620px] -translate-x-1/2 rounded-full bg-amber-300/[0.16] blur-[100px] dark:bg-amber-400/[0.08]"
              />

              <div className="relative">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200/80 bg-amber-50 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-amber-700 dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-300">
                  <Swords className="size-3" strokeWidth={2.2} />
                  Head-to-head
                </span>

                <h2 className="mx-auto mt-3 max-w-lg text-balance text-[24px] font-semibold leading-[1.12] tracking-[-0.04em] text-zinc-950 sm:text-[30px] dark:text-white">
                  Put two models in the ring.
                </h2>
                <p className="mx-auto mt-2 max-w-xl text-balance text-[13.5px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                  One prompt, two answers, streaming at the same time. Compare
                  speed and quality, then crown the winner — an entire battle
                  costs just one chat credit.
                </p>

                <div className="mx-auto mt-5 grid max-w-3xl gap-2 sm:grid-cols-3">
                  {EXAMPLE_PROMPTS.map((example) => (
                    <button
                      className="group flex items-start gap-2 rounded-xl border border-zinc-200/80 bg-white/80 px-3 py-2.5 text-left text-[12px] leading-relaxed text-zinc-600 shadow-sm transition hover:-translate-y-0.5 hover:border-amber-300/80 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:border-amber-400/30 dark:hover:text-white"
                      key={example}
                      onClick={() => pickPrompt(example)}
                      type="button"
                    >
                      <Handshake
                        className="mt-0.5 size-3.5 shrink-0 text-zinc-300 transition group-hover:text-amber-500 dark:text-zinc-600 dark:group-hover:text-amber-400"
                        strokeWidth={2}
                      />
                      <span className="min-w-0 flex-1">{example}</span>
                    </button>
                  ))}
                </div>
              </div>
            </section>
          )}
        </div>
      </div>

      <div className="shrink-0 border-t border-zinc-200/70 bg-[#f7f7f4]/85 px-3 pb-3 pt-2.5 backdrop-blur-xl sm:px-6 dark:border-white/[0.07] dark:bg-[#08090b]/85">
        <div className="mx-auto w-full max-w-[1240px]">
          {error ? (
            <div className="mb-2 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[12.5px] leading-relaxed text-red-700 dark:border-red-400/20 dark:bg-red-400/[0.08] dark:text-red-300">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={2} />
              <p className="min-w-0 flex-1">{error}</p>
              <button
                aria-label="Dismiss error"
                className="flex size-6 shrink-0 items-center justify-center rounded-md hover:bg-red-100 dark:hover:bg-red-400/10"
                onClick={() => setError(null)}
                type="button"
              >
                <X className="size-3.5" strokeWidth={2} />
              </button>
            </div>
          ) : null}

          {chatLimitReached ? (
            <div className="mb-2 flex flex-col gap-2 rounded-xl border border-amber-200/90 bg-amber-50/80 px-3 py-2 text-[12px] leading-relaxed text-amber-800 sm:flex-row sm:items-center dark:border-amber-400/25 dark:bg-amber-400/[0.08] dark:text-amber-200">
              <p className="min-w-0 flex-1">
                <span className="font-semibold">
                  Free chats used up for today.
                </span>{" "}
                Add your own API key for unlimited battles, or check the Pro
                plan.
              </p>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  className="flex h-7 items-center gap-1 rounded-lg border border-amber-300/80 bg-white/80 px-2 text-[11px] font-semibold text-amber-800 transition hover:bg-white dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-100 dark:hover:bg-amber-400/15"
                  onClick={onOpenSettings}
                  type="button"
                >
                  <KeyRound className="size-3" strokeWidth={2.1} />
                  Add key
                </button>
                <button
                  className="flex h-7 items-center gap-1 rounded-lg bg-amber-600 px-2 text-[11px] font-semibold text-white transition hover:bg-amber-700"
                  onClick={onOpenPricing}
                  type="button"
                >
                  <Crown className="size-3" strokeWidth={2.1} />
                  Upgrade
                </button>
              </div>
            </div>
          ) : null}

          <div className="rounded-2xl border border-zinc-200/80 bg-white p-2 shadow-[0_10px_30px_-20px_rgba(16,24,40,0.35)] transition focus-within:border-amber-300 focus-within:ring-2 focus-within:ring-amber-500/10 dark:border-white/[0.1] dark:bg-[#0d0e12] dark:focus-within:border-amber-400/35">
            <textarea
              aria-label="Prompt both models"
              className="block max-h-[180px] min-h-[44px] w-full resize-none bg-transparent px-2 py-2 text-[14.5px] leading-relaxed text-zinc-800 outline-none placeholder:text-zinc-400 dark:text-zinc-100 dark:placeholder:text-zinc-500"
              onChange={(event) => setPrompt(event.target.value)}
              onKeyDown={(event) => {
                if (
                  event.key === "Enter" &&
                  !event.shiftKey &&
                  !event.nativeEvent.isComposing
                ) {
                  event.preventDefault();
                  void runBattle();
                }
              }}
              placeholder="Ask both models the same question..."
              ref={textareaRef}
              rows={1}
              value={prompt}
            />

            <div className="flex items-center justify-between gap-2 px-1 pt-0.5">
              <p className="hidden text-[10.5px] text-zinc-400 sm:block dark:text-zinc-500">
                Both answers stream side by side · 1 chat credit per battle
              </p>
              <div className="ml-auto flex items-center gap-2">
                {streaming ? (
                  <button
                    className="flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200/80 bg-white px-2.5 text-[11.5px] font-semibold text-zinc-600 transition hover:border-zinc-300 hover:text-zinc-900 dark:border-white/[0.09] dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:border-white/[0.16] dark:hover:text-white"
                    onClick={stopBattle}
                    type="button"
                  >
                    <Square className="size-3 fill-current" strokeWidth={2} />
                    Stop
                  </button>
                ) : null}

                <button
                  aria-label="Send prompt to both models"
                  className="flex size-9 items-center justify-center rounded-full bg-zinc-950 text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
                  disabled={!prompt.trim() || streaming}
                  onClick={() => void runBattle()}
                  title="Send to both models"
                  type="button"
                >
                  <ArrowUp className="size-4" strokeWidth={2.4} />
                </button>
              </div>
            </div>
          </div>

          <p className="mt-2 text-center text-[10.5px] text-zinc-400 dark:text-zinc-500">
            Models can make mistakes. Vote for the answer that helps you most.
          </p>
        </div>
      </div>
    </div>
  );
}
