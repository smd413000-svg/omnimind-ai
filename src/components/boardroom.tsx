"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowUp,
  Check,
  Copy,
  Crown,
  KeyRound,
  Loader2,
  Rocket,
  RotateCcw,
  Scale,
  Share2,
  ShieldAlert,
  Square,
  TriangleAlert,
  X,
  Zap,
} from "lucide-react";
import {
  BOARDROOM_ROLES,
  MAX_BOARDROOM_TOPIC,
  parseConfidence,
  type BoardroomRoleId,
} from "@/lib/boardroom";
import { cn } from "@/lib/cn";
import { DEFAULT_MODEL, isModelId, type ModelId } from "@/lib/models";
import {
  canUseFree,
  consumeUsage,
  usageLimitMessage,
  useDailyUsage,
} from "@/lib/usage";
import { userKeyHeaders } from "@/lib/user-keys";
import { Markdown } from "./markdown";
import { ModelBadge } from "./model-selector";

type BoardroomProps = {
  onOpenSettings: () => void;
  onOpenPricing: () => void;
};

type RoleStatus = "idle" | "streaming" | "done" | "error" | "stopped";

type RoleState = {
  text: string;
  status: RoleStatus;
  error: string | null;
  model: ModelId | null;
};

type Debate = {
  topic: string;
  visionary: RoleState;
  skeptic: RoleState;
  strategist: RoleState;
};

type CopyTarget = "verdict" | "debate" | "shared" | null;

const EXAMPLE_DILEMMAS = [
  "Should I quit my job to build my startup full-time?",
  "Should we raise a seed round now or bootstrap for another year?",
  "Is freemium the right move for our SaaS, or will churn eat us alive?",
];

const ROLE_UI: Record<
  BoardroomRoleId,
  {
    Icon: typeof Rocket;
    card: string;
    top: string;
    iconBox: string;
    eyebrow: string;
    body: string;
  }
> = {
  visionary: {
    Icon: Rocket,
    card: "border-emerald-200/75 bg-gradient-to-br from-emerald-50/[0.55] via-white/80 to-teal-50/40 dark:border-emerald-400/20 dark:from-emerald-400/[0.06] dark:via-[#0d0e12]/85 dark:to-teal-400/[0.04]",
    top: "from-transparent via-emerald-400/70 to-transparent",
    iconBox:
      "border-emerald-200/80 bg-gradient-to-br from-emerald-50 to-teal-50 text-emerald-600 dark:border-emerald-400/25 dark:from-emerald-400/10 dark:to-teal-400/10 dark:text-emerald-300",
    eyebrow: "text-emerald-600/90 dark:text-emerald-300/85",
    body: "bg-transparent",
  },
  skeptic: {
    Icon: ShieldAlert,
    card: "border-rose-200/75 bg-gradient-to-br from-rose-50/[0.55] via-white/80 to-orange-50/40 dark:border-rose-400/20 dark:from-rose-400/[0.06] dark:via-[#0d0e12]/85 dark:to-orange-400/[0.04]",
    top: "from-transparent via-rose-400/70 to-transparent",
    iconBox:
      "border-rose-200/80 bg-gradient-to-br from-rose-50 to-orange-50 text-rose-600 dark:border-rose-400/25 dark:from-rose-400/10 dark:to-orange-400/10 dark:text-rose-300",
    eyebrow: "text-rose-600/90 dark:text-rose-300/85",
    body: "bg-transparent",
  },
  strategist: {
    Icon: Scale,
    card: "border-indigo-200/80 bg-gradient-to-br from-indigo-50/[0.6] via-white/85 to-fuchsia-50/40 shadow-[0_24px_60px_-42px_rgba(79,70,229,0.55)] dark:border-indigo-400/25 dark:from-indigo-400/[0.08] dark:via-[#0d0e12]/88 dark:to-fuchsia-400/[0.05]",
    top: "from-transparent via-indigo-400/80 to-transparent",
    iconBox:
      "border-indigo-200/80 bg-gradient-to-br from-indigo-50 to-fuchsia-50 text-indigo-600 dark:border-indigo-400/25 dark:from-indigo-400/12 dark:to-fuchsia-400/10 dark:text-indigo-300",
    eyebrow: "text-indigo-600/90 dark:text-indigo-300/85",
    body: "bg-transparent",
  },
};

async function writeToClipboard(text: string) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Fall through to the legacy path when the browser blocks the API.
    }
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();

  const copied = document.execCommand("copy");
  document.body.removeChild(textarea);

  if (!copied) throw new Error("Clipboard unavailable");
}

function idleRole(): RoleState {
  return { text: "", status: "idle", error: null, model: null };
}

function TypingDots() {
  return (
    <div className="flex items-center gap-1 py-1" aria-label="Persona is thinking">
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

function StatusBadge({ role, state }: { role: BoardroomRoleId; state: RoleState }) {
  const ui = ROLE_UI[role];

  if (state.status === "streaming") {
    return (
      <span className="flex shrink-0 items-center gap-1 rounded-full border border-indigo-200/80 bg-indigo-50 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.08em] text-indigo-600 dark:border-indigo-400/25 dark:bg-indigo-400/10 dark:text-indigo-300">
        <Loader2 className="size-2.5 animate-spin" strokeWidth={2.6} />
        Live
      </span>
    );
  }

  if (state.status === "done" && state.model) {
    return <ModelBadge model={state.model} />;
  }

  if (state.status === "error") {
    return (
      <span className="flex shrink-0 items-center gap-1 rounded-full border border-rose-200/80 bg-rose-50 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.08em] text-rose-600 dark:border-rose-400/25 dark:bg-rose-400/10 dark:text-rose-300">
        <TriangleAlert className="size-2.5" strokeWidth={2.6} />
        Failed
      </span>
    );
  }

  if (state.status === "stopped") {
    return (
      <span className="shrink-0 rounded-full border border-zinc-200/80 bg-white/70 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.08em] text-zinc-500 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-400">
        Stopped
      </span>
    );
  }

  return (
    <span
      className={cn(
        "shrink-0 rounded-full border border-zinc-200/80 bg-white/70 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.08em] text-zinc-400 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-500",
        ui.eyebrow,
      )}
    >
      Waiting
    </span>
  );
}

function DebateCard({ role, state }: { role: BoardroomRoleId; state: RoleState }) {
  const meta = BOARDROOM_ROLES.find((item) => item.id === role) ?? BOARDROOM_ROLES[0];
  const ui = ROLE_UI[role];

  return (
    <article
      className={cn(
        "relative flex flex-col overflow-hidden rounded-2xl border shadow-[0_18px_44px_-34px_rgba(16,24,40,0.4)] backdrop-blur transition",
        ui.card,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r",
          ui.top,
        )}
      />

      <div className="flex items-start gap-2.5 border-b border-zinc-200/60 px-3 py-2.5 dark:border-white/[0.07]">
        <span
          className={cn(
            "flex size-9 shrink-0 items-center justify-center rounded-xl border",
            ui.iconBox,
          )}
        >
          <ui.Icon className="size-4" strokeWidth={1.9} />
        </span>
        <div className="min-w-0 flex-1">
          <p
            className={cn(
              "text-[9.5px] font-bold uppercase tracking-[0.12em]",
              ui.eyebrow,
            )}
          >
            {meta.tagline}
          </p>
          <p className="truncate text-[13px] font-semibold tracking-[-0.01em] text-zinc-900 dark:text-zinc-100">
            {meta.name}
          </p>
        </div>
        <StatusBadge role={role} state={state} />
      </div>

      <div className="min-h-[168px] flex-1 px-3 py-3 sm:px-4 sm:py-4">
        {state.error ? (
          <div className="mb-2 flex items-start gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2 py-1.5 text-[11.5px] leading-relaxed text-red-700 dark:border-red-400/20 dark:bg-red-400/[0.08] dark:text-red-300">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" strokeWidth={2} />
            <p className="min-w-0 flex-1">{state.error}</p>
          </div>
        ) : null}

        {state.text ? (
          <Markdown content={state.text} />
        ) : state.status === "streaming" ? (
          <TypingDots />
        ) : state.status === "stopped" ? (
          <p className="text-[12px] text-zinc-400 dark:text-zinc-500">
            Stopped before this persona finished.
          </p>
        ) : state.status === "error" ? null : (
          <p className="text-[12px] leading-relaxed text-zinc-400 dark:text-zinc-500">
            {role === "visionary"
              ? "Waiting to argue the opportunity, timing, and upside."
              : "Waiting to attack the flaws, hidden costs, and risks."}
          </p>
        )}

        {state.status === "streaming" && state.text ? (
          <span className="mt-2 block h-4 w-1.5 animate-pulse rounded-full bg-indigo-500/80" />
        ) : null}
      </div>
    </article>
  );
}

function confidenceTone(value: number) {
  if (value >= 75) {
    return {
      text: "text-emerald-600 dark:text-emerald-300",
      bar: "from-emerald-500 to-teal-500",
      track: "bg-emerald-100/70 dark:bg-emerald-400/10",
    };
  }

  if (value >= 50) {
    return {
      text: "text-amber-600 dark:text-amber-300",
      bar: "from-amber-500 to-orange-500",
      track: "bg-amber-100/70 dark:bg-amber-400/10",
    };
  }

  return {
    text: "text-rose-600 dark:text-rose-300",
    bar: "from-rose-500 to-red-500",
    track: "bg-rose-100/70 dark:bg-rose-400/10",
  };
}

export function Boardroom({ onOpenSettings, onOpenPricing }: BoardroomProps) {
  const usage = useDailyUsage();
  const chatLimitReached = !usage.unlimited && usage.remaining.chat <= 0;

  const [topic, setTopic] = useState("");
  const [debate, setDebate] = useState<Debate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<CopyTarget>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const copyTimerRef = useRef(0);

  const streaming = Boolean(
    debate &&
      (debate.visionary.status === "streaming" ||
        debate.skeptic.status === "streaming" ||
        debate.strategist.status === "streaming"),
  );
  const confidence = debate ? parseConfidence(debate.strategist.text) : null;

  useLayoutEffect(() => {
    const element = textareaRef.current;
    if (!element) return;

    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, 180)}px`;
  }, [topic]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  function flashCopy(target: CopyTarget) {
    setCopied(target);
    window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => setCopied(null), 2000);
  }

  function pickDilemma(value: string) {
    setTopic(value);
    window.requestAnimationFrame(() => textareaRef.current?.focus());
  }

  function clearDebate() {
    abortRef.current?.abort();
    abortRef.current = null;
    setDebate(null);
    setError(null);
    setCopied(null);
    scrollRef.current?.scrollTo({ top: 0 });
  }

  function stopDebate() {
    abortRef.current?.abort();
  }

  async function streamRole(
    role: BoardroomRoleId,
    text: string,
    context: { visionary?: string; skeptic?: string } | null,
    controller: AbortController,
  ) {
    let full = "";
    let served: ModelId = DEFAULT_MODEL;

    const patch = (next: Partial<RoleState>) => {
      setDebate((current) =>
        current ? { ...current, [role]: { ...current[role], ...next } } : current,
      );
    };

    try {
      const response = await fetch("/api/boardroom", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...userKeyHeaders(),
        },
        body: JSON.stringify({
          role,
          topic: text,
          model: DEFAULT_MODEL,
          ...(context?.visionary ? { visionary: context.visionary } : {}),
          ...(context?.skeptic ? { skeptic: context.skeptic } : {}),
        }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        let message = "The boardroom is busy right now. Please try again.";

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

      patch({ status: "streaming", model: served });

      const reader = response.body.getReader();
      const decoder = new TextDecoder();

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        full += decoder.decode(value, { stream: true });
        patch({ text: full, model: served });
      }

      full += decoder.decode();

      const finalText = full.trim();
      patch({ text: finalText, status: "done", model: served, error: null });

      return finalText;
    } catch (caught) {
      const aborted = controller.signal.aborted;
      const partial = full.trim();

      patch({
        text: partial,
        status: aborted ? (partial ? "done" : "stopped") : "error",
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

  async function runDebate() {
    const text = topic.trim();

    if (!text || streaming) return;

    if (text.length < 5) {
      setError("Describe the dilemma or idea with a little more detail.");
      return;
    }

    if (text.length > MAX_BOARDROOM_TOPIC) {
      setError(`Keep the dilemma under ${MAX_BOARDROOM_TOPIC} characters.`);
      return;
    }

    if (!canUseFree("chat")) {
      setError(usageLimitMessage("chat"));
      return;
    }

    abortRef.current?.abort();

    const controller = new AbortController();

    abortRef.current = controller;
    setError(null);
    setCopied(null);
    setDebate({
      topic: text,
      visionary: { ...idleRole(), status: "streaming" },
      skeptic: { ...idleRole(), status: "streaming" },
      strategist: idleRole(),
    });
    setTopic("");
    window.requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    });

    const [visionary, skeptic] = await Promise.all([
      streamRole("visionary", text, null, controller),
      streamRole("skeptic", text, null, controller),
    ]);

    if (controller.signal.aborted) {
      if (abortRef.current === controller) abortRef.current = null;
      if (visionary || skeptic) consumeUsage("chat");
      return;
    }

    if (!visionary && !skeptic) {
      if (abortRef.current === controller) abortRef.current = null;
      setError(
        "The board could not convene: every provider is busy. Please try again in a moment.",
      );
      return;
    }

    setDebate((current) =>
      current && current.topic === text
        ? {
            ...current,
            strategist: { ...current.strategist, status: "streaming" },
          }
        : current,
    );

    const verdict = await streamRole(
      "strategist",
      text,
      { visionary, skeptic },
      controller,
    );

    if (abortRef.current === controller) abortRef.current = null;

    if (visionary || skeptic || verdict) consumeUsage("chat");
  }

  function debateTranscript() {
    if (!debate) return "";

    const visionaryText = debate.visionary.text.trim() || "No case delivered.";
    const skepticText = debate.skeptic.text.trim() || "No case delivered.";
    const strategistText = debate.strategist.text.trim() || "No verdict yet.";

    return [
      `⚖️ AI Boardroom · ${debate.topic}`,
      "",
      `🚀 The Visionary CEO\n${visionaryText}`,
      "",
      `🛡️ The Skeptic Risk Analyst\n${skepticText}`,
      "",
      `⚖️ The Chief Strategist\n${strategistText}`,
      "",
      "— debated in OmniMind",
    ].join("\n");
  }

  async function copyVerdict() {
    const verdict = debate?.strategist.text.trim();

    if (!verdict) return;

    try {
      await writeToClipboard(verdict);
      flashCopy("verdict");
    } catch {
      setError(
        "Could not copy the verdict — your browser blocked clipboard access. Select the text and copy it manually.",
      );
    }
  }

  async function shareDebate() {
    if (!debate) return;

    const summary = debateTranscript();

    if (typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: "OmniMind AI Boardroom",
          text: summary,
        });
        flashCopy("shared");
        return;
      } catch (caught) {
        if (caught instanceof DOMException && caught.name === "AbortError") return;
      }
    }

    try {
      await writeToClipboard(summary);
      flashCopy("debate");
    } catch {
      setError(
        "Could not copy the debate — your browser blocked clipboard access. Select the transcript and copy it manually.",
      );
    }
  }

  const strategistTone = confidence !== null ? confidenceTone(confidence) : null;

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#f7f7f4] text-zinc-950 dark:bg-[#08090b] dark:text-zinc-50">
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-zinc-200/70 bg-[#f7f7f4]/85 px-3 backdrop-blur-xl sm:px-5 dark:border-white/[0.07] dark:bg-[#08090b]/85">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-indigo-200/70 bg-gradient-to-br from-indigo-50 to-fuchsia-50 text-indigo-600 shadow-sm dark:border-indigo-400/25 dark:from-indigo-400/10 dark:to-fuchsia-400/10 dark:text-indigo-300">
            <Scale className="size-4" strokeWidth={1.9} />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-[14px] font-semibold tracking-[-0.02em] text-zinc-900 dark:text-zinc-100">
                AI Boardroom
              </h1>
              <span className="hidden shrink-0 rounded-full border border-indigo-200/80 bg-indigo-50 px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.08em] text-indigo-700 sm:inline dark:border-indigo-400/25 dark:bg-indigo-400/10 dark:text-indigo-300">
                New
              </span>
            </div>
            <p className="hidden text-[11px] text-zinc-500 sm:block dark:text-zinc-400">
              Three personas. One verdict. A confidence score.
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span className="hidden items-center gap-1.5 rounded-full border border-zinc-200/70 bg-white/70 px-2.5 py-1.5 text-[11px] font-medium text-zinc-500 shadow-sm sm:flex dark:border-white/[0.07] dark:bg-white/[0.03] dark:text-zinc-400">
            <Zap
              className="size-3 text-indigo-500 dark:text-indigo-400"
              strokeWidth={2.2}
            />
            {usage.unlimited
              ? "Unlimited debates"
              : `${usage.remaining.chat} chat${usage.remaining.chat === 1 ? "" : "s"} left`}
          </span>
          {debate && !streaming ? (
            <button
              className="flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200/80 bg-white/70 px-2.5 text-[11.5px] font-semibold text-zinc-600 transition hover:border-zinc-300 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:border-white/[0.16] dark:hover:text-white"
              onClick={clearDebate}
              title="Clear this debate"
              type="button"
            >
              <RotateCcw className="size-3.5" strokeWidth={2.2} />
              <span className="hidden sm:inline">New debate</span>
            </button>
          ) : null}
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto" ref={scrollRef}>
        <div className="mx-auto w-full max-w-[1240px] px-3 py-4 sm:px-6 sm:py-6">
          {debate ? (
            <>
              <div className="flex items-start gap-2.5 rounded-2xl border border-zinc-200/80 bg-white/70 px-3 py-2.5 backdrop-blur dark:border-white/[0.08] dark:bg-white/[0.025]">
                <span className="mt-0.5 shrink-0 rounded-md bg-zinc-950 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.08em] text-white dark:bg-white dark:text-zinc-950">
                  You
                </span>
                <p className="min-w-0 flex-1 whitespace-pre-wrap text-[13px] leading-relaxed text-zinc-700 dark:text-zinc-200">
                  {debate.topic}
                </p>
                {streaming ? (
                  <span className="mt-0.5 hidden shrink-0 items-center gap-1 text-[10.5px] font-semibold text-indigo-500 sm:flex dark:text-indigo-300">
                    <Loader2 className="size-3 animate-spin" strokeWidth={2.4} />
                    Deliberating
                  </span>
                ) : null}
              </div>

              <div className="mt-3 grid items-start gap-3 lg:grid-cols-2">
                <DebateCard role="visionary" state={debate.visionary} />
                <DebateCard role="skeptic" state={debate.skeptic} />
              </div>

              <article
                className={cn(
                  "relative mt-3 overflow-hidden rounded-2xl border shadow-[0_24px_60px_-42px_rgba(79,70,229,0.5)] backdrop-blur",
                  ROLE_UI.strategist.card,
                )}
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-indigo-400/90 to-transparent"
                />

                <div className="flex flex-wrap items-start gap-2.5 border-b border-zinc-200/60 px-3 py-2.5 dark:border-white/[0.07]">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50 to-fuchsia-50 text-indigo-600 dark:border-indigo-400/25 dark:from-indigo-400/12 dark:to-fuchsia-400/10 dark:text-indigo-300">
                    <Scale className="size-4" strokeWidth={1.9} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[9.5px] font-bold uppercase tracking-[0.12em] text-indigo-600/90 dark:text-indigo-300/85">
                      Final verdict · weighs both sides
                    </p>
                    <p className="truncate text-[13px] font-semibold tracking-[-0.01em] text-zinc-900 dark:text-zinc-100">
                      The Chief Strategist
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {confidence !== null && strategistTone ? (
                      <div className="flex items-center gap-2 rounded-full border border-zinc-200/80 bg-white/70 px-2 py-1 dark:border-white/[0.08] dark:bg-white/[0.03]">
                        <span className="text-[9px] font-bold uppercase tracking-[0.1em] text-zinc-400 dark:text-zinc-500">
                          Confidence
                        </span>
                        <span
                          className={cn(
                            "font-mono text-[12px] font-bold tabular-nums",
                            strategistTone.text,
                          )}
                        >
                          {confidence}%
                        </span>
                        <span
                          className={cn(
                            "h-1.5 w-16 overflow-hidden rounded-full sm:w-24",
                            strategistTone.track,
                          )}
                        >
                          <span
                            className={cn(
                              "block h-full rounded-full bg-gradient-to-r transition-[width] duration-500",
                              strategistTone.bar,
                            )}
                            style={{ width: `${confidence}%` }}
                          />
                        </span>
                      </div>
                    ) : null}
                    <StatusBadge role="strategist" state={debate.strategist} />
                  </div>
                </div>

                <div className="px-3 py-3 sm:px-4 sm:py-4">
                  {debate.strategist.error ? (
                    <div className="mb-2 flex items-start gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2 py-1.5 text-[11.5px] leading-relaxed text-red-700 dark:border-red-400/20 dark:bg-red-400/[0.08] dark:text-red-300">
                      <TriangleAlert
                        className="mt-0.5 size-3.5 shrink-0"
                        strokeWidth={2}
                      />
                      <p className="min-w-0 flex-1">{debate.strategist.error}</p>
                    </div>
                  ) : null}

                  {debate.strategist.text ? (
                    <Markdown content={debate.strategist.text} />
                  ) : debate.strategist.status === "streaming" ? (
                    <div>
                      <p className="mb-1 text-[12px] font-medium text-indigo-500 dark:text-indigo-300">
                        Weighing both arguments…
                      </p>
                      <TypingDots />
                    </div>
                  ) : debate.strategist.status === "stopped" ? (
                    <p className="text-[12px] text-zinc-400 dark:text-zinc-500">
                      The strategist never delivered a verdict.
                    </p>
                  ) : (
                    <p className="text-[12px] leading-relaxed text-zinc-400 dark:text-zinc-500">
                      The strategist speaks once both cases are on the table.
                    </p>
                  )}
                </div>

                {debate.strategist.text ? (
                  <div className="flex flex-col gap-2 border-t border-zinc-200/60 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between dark:border-white/[0.07]">
                    <p className="text-[10.5px] text-zinc-400 dark:text-zinc-500">
                      One debate = 1 chat credit · verdict and confidence are the
                      strategist&apos;s own.
                    </p>
                    <div className="flex items-center gap-1.5">
                      <button
                        className="flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200/80 bg-white px-2.5 text-[11.5px] font-semibold text-zinc-600 transition hover:border-zinc-300 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:border-white/[0.16] dark:hover:text-white"
                        onClick={() => void copyVerdict()}
                        type="button"
                      >
                        {copied === "verdict" ? (
                          <Check
                            className="size-3.5 text-emerald-500 dark:text-emerald-400"
                            strokeWidth={2.4}
                          />
                        ) : (
                          <Copy className="size-3.5" strokeWidth={2} />
                        )}
                        {copied === "verdict" ? "Verdict copied" : "Copy Verdict"}
                      </button>
                      <button
                        className="flex h-8 items-center gap-1.5 rounded-lg border border-indigo-200/80 bg-gradient-to-r from-indigo-50 via-white to-fuchsia-50/70 px-2.5 text-[11.5px] font-semibold text-indigo-700 transition hover:border-indigo-300 dark:border-indigo-400/25 dark:from-indigo-400/10 dark:via-white/[0.02] dark:to-fuchsia-400/[0.07] dark:text-indigo-200 dark:hover:border-indigo-400/40"
                        onClick={() => void shareDebate()}
                        type="button"
                      >
                        {copied === "debate" || copied === "shared" ? (
                          <Check
                            className="size-3.5 text-emerald-500 dark:text-emerald-400"
                            strokeWidth={2.4}
                          />
                        ) : (
                          <Share2 className="size-3.5" strokeWidth={2} />
                        )}
                        {copied === "debate"
                          ? "Debate copied"
                          : copied === "shared"
                            ? "Shared"
                            : "Share Debate"}
                      </button>
                    </div>
                  </div>
                ) : null}
              </article>
            </>
          ) : (
            <section className="relative mt-4 overflow-hidden rounded-[24px] border border-zinc-200/80 bg-white/70 px-4 py-7 text-center shadow-[0_24px_60px_-38px_rgba(16,24,40,0.28)] backdrop-blur-xl sm:mt-6 sm:px-8 sm:py-9 dark:border-white/[0.08] dark:bg-[#0d0e12]/80">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-28 left-1/2 h-64 w-[620px] -translate-x-1/2 rounded-full bg-indigo-300/[0.16] blur-[100px] dark:bg-indigo-400/[0.09]"
              />

              <div className="relative">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200/80 bg-indigo-50 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-indigo-700 dark:border-indigo-400/25 dark:bg-indigo-400/10 dark:text-indigo-300">
                  <Scale className="size-3" strokeWidth={2.2} />
                  Three-person debate
                </span>

                <h2 className="mx-auto mt-3 max-w-lg text-balance text-[24px] font-semibold leading-[1.12] tracking-[-0.04em] text-zinc-950 sm:text-[30px] dark:text-white">
                  Put your toughest call on trial.
                </h2>
                <p className="mx-auto mt-2 max-w-xl text-balance text-[13.5px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                  A Visionary CEO argues the upside. A Skeptic Risk Analyst attacks
                  the flaws. The Chief Strategist weighs both and hands you a
                  decisive verdict with a confidence score.
                </p>

                <div className="mx-auto mt-4 flex max-w-2xl flex-wrap items-center justify-center gap-1.5">
                  {BOARDROOM_ROLES.map((role) => (
                    <span
                      className="flex items-center gap-1.5 rounded-full border border-zinc-200/80 bg-white/80 px-2.5 py-1 text-[11px] font-medium text-zinc-600 shadow-sm dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-300"
                      key={role.id}
                    >
                      <span aria-hidden="true">{role.emoji}</span>
                      {role.shortName}
                    </span>
                  ))}
                </div>

                <div className="mx-auto mt-5 grid max-w-3xl gap-2 sm:grid-cols-3">
                  {EXAMPLE_DILEMMAS.map((example) => (
                    <button
                      className="group flex items-start gap-2 rounded-xl border border-zinc-200/80 bg-white/80 px-3 py-2.5 text-left text-[12px] leading-relaxed text-zinc-600 shadow-sm transition hover:-translate-y-0.5 hover:border-indigo-300/80 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:border-indigo-400/30 dark:hover:text-white"
                      key={example}
                      onClick={() => pickDilemma(example)}
                      type="button"
                    >
                      <Scale
                        className="mt-0.5 size-3.5 shrink-0 text-zinc-300 transition group-hover:text-indigo-500 dark:text-zinc-600 dark:group-hover:text-indigo-400"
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
                Add your own API key for unlimited debates, or check the Pro plan.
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

          <div className="rounded-2xl border border-zinc-200/80 bg-white p-2 shadow-[0_10px_30px_-20px_rgba(16,24,40,0.35)] transition focus-within:border-indigo-300 focus-within:ring-2 focus-within:ring-indigo-500/10 dark:border-white/[0.1] dark:bg-[#0d0e12] dark:focus-within:border-indigo-400/35">
            <textarea
              aria-label="Describe the dilemma for the AI Boardroom"
              className="block max-h-[180px] min-h-[44px] w-full resize-none bg-transparent px-2 py-2 text-[14.5px] leading-relaxed text-zinc-800 outline-none placeholder:text-zinc-400 dark:text-zinc-100 dark:placeholder:text-zinc-500"
              onChange={(event) => setTopic(event.target.value)}
              onKeyDown={(event) => {
                if (
                  event.key === "Enter" &&
                  !event.shiftKey &&
                  !event.nativeEvent.isComposing
                ) {
                  event.preventDefault();
                  void runDebate();
                }
              }}
              placeholder="Drop a dilemma, startup idea, or hard call. English, Bengali, or Banglish..."
              ref={textareaRef}
              rows={1}
              value={topic}
            />

            <div className="flex items-center justify-between gap-2 px-1 pt-0.5">
              <p className="hidden text-[10.5px] text-zinc-400 sm:block dark:text-zinc-500">
                3 personas deliberate in sequence · 1 chat credit per debate
              </p>
              <div className="ml-auto flex items-center gap-2">
                {streaming ? (
                  <button
                    className="flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200/80 bg-white px-2.5 text-[11.5px] font-semibold text-zinc-600 transition hover:border-zinc-300 hover:text-zinc-900 dark:border-white/[0.09] dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:border-white/[0.16] dark:hover:text-white"
                    onClick={stopDebate}
                    type="button"
                  >
                    <Square className="size-3 fill-current" strokeWidth={2} />
                    Stop
                  </button>
                ) : null}

                <button
                  aria-label="Convene the AI Boardroom"
                  className="flex size-9 items-center justify-center rounded-full bg-zinc-950 text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
                  disabled={!topic.trim() || streaming}
                  onClick={() => void runDebate()}
                  title="Convene the board"
                  type="button"
                >
                  <ArrowUp className="size-4" strokeWidth={2.4} />
                </button>
              </div>
            </div>
          </div>

          <p className="mt-2 text-center text-[10.5px] text-zinc-400 dark:text-zinc-500">
            The board debates, you decide. Verify important details before acting.
          </p>
        </div>
      </div>
    </div>
  );
}
