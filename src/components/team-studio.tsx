"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  CircleCheck,
  Clock3,
  Code2,
  Copy,
  Crown,
  Download,
  ImageIcon,
  KeyRound,
  Loader2,
  Play,
  Share2,
  Sparkles,
  Square,
  Target,
  TriangleAlert,
  Users,
  WandSparkles,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { type ModelId } from "@/lib/models";
import {
  canUseFree,
  consumeUsage,
  usageLimitMessage,
  useDailyUsage,
} from "@/lib/usage";
import { userKeyHeaders } from "@/lib/user-keys";
import { buildActiveSkillsContext, useSkills } from "@/lib/skills";
import {
  downloadBlob,
  slugifyFilename,
  withOmniMindBadge,
} from "@/lib/omnimind-badge";
import { isProActive } from "@/lib/pro";
import {
  DEFAULT_TEAM_MODELS,
  MAX_TEAM_CONTEXT,
  MAX_TEAM_GOAL,
  TEAM_AGENTS,
  TEAM_PRESETS,
  TEAM_RUN_COST,
  TEAM_TEXT_AGENTS,
  type TeamAgent,
  type TeamAgentId,
} from "@/lib/team";
import { LivePreview } from "./live-preview";
import { Markdown } from "./markdown";
import { ModelBadge, ModelSelector } from "./model-selector";
import { ActiveSkillPills } from "./active-skill-pills";

type AgentStatus =
  | "idle"
  | "thinking"
  | "collaborating"
  | "completed"
  | "error"
  | "stopped";

type AgentImage = {
  url: string;
  blob: Blob;
  prompt: string;
};

type Deliverable = {
  key: string;
  agent: TeamAgentId;
  text: string;
  model: string;
  ms: number;
  image?: AgentImage;
};

const IDLE_STATUSES: Record<TeamAgentId, AgentStatus> = {
  strategist: "idle",
  copywriter: "idle",
  builder: "idle",
  director: "idle",
};

const AGENT_TONE: Record<
  TeamAgentId,
  { chip: string; icon: string; line: string }
> = {
  strategist: {
    chip: "border-indigo-200/80 bg-indigo-50/80 text-indigo-700 dark:border-indigo-400/25 dark:bg-indigo-400/10 dark:text-indigo-200",
    icon: "border-indigo-200/80 bg-indigo-50 dark:border-indigo-400/25 dark:bg-indigo-400/10",
    line: "from-indigo-400/60 to-violet-400/10",
  },
  copywriter: {
    chip: "border-violet-200/80 bg-violet-50/80 text-violet-700 dark:border-violet-400/25 dark:bg-violet-400/10 dark:text-violet-200",
    icon: "border-violet-200/80 bg-violet-50 dark:border-violet-400/25 dark:bg-violet-400/10",
    line: "from-violet-400/60 to-fuchsia-400/10",
  },
  builder: {
    chip: "border-sky-200/80 bg-sky-50/80 text-sky-700 dark:border-sky-400/25 dark:bg-sky-400/10 dark:text-sky-200",
    icon: "border-sky-200/80 bg-sky-50 dark:border-sky-400/25 dark:bg-sky-400/10",
    line: "from-sky-400/60 to-cyan-400/10",
  },
  director: {
    chip: "border-amber-200/80 bg-amber-50/80 text-amber-700 dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-200",
    icon: "border-amber-200/80 bg-amber-50 dark:border-amber-400/25 dark:bg-amber-400/10",
    line: "from-amber-400/60 to-orange-400/10",
  },
};

function formatElapsed(ms: number) {
  return `${(Math.max(0, ms) / 1000).toFixed(1)}s`;
}

function formatBytes(bytes: number) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

function extractHtml(text: string) {
  const fenced = /```(?:html)?\s*\n?([\s\S]*?)```/i.exec(text);
  const candidate = (fenced?.[1] ?? text).trim();
  const start = candidate.search(/<!doctype html|<html[\s>]/i);

  if (start > 0) return candidate.slice(start).trim();

  return candidate;
}

function looksLikeHtml(text: string) {
  return /<(?:!doctype|html|body|main|section|div|style|script)\b/i.test(text);
}

function cleanImagePrompt(value: string) {
  const stripped = value
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[*_#>`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const quoted = stripped.replace(/^["'“”]+|["'“”]+$/g, "").trim();

  return quoted.slice(0, 900);
}

function fallbackImagePrompt(goal: string, copy: string) {
  const summary = copy.replace(/\s+/g, " ").slice(0, 320);

  return `Premium hero visual for: ${goal}. Brand copy context: ${summary}. Photorealistic, cinematic lighting, modern gradient color palette, clean composition, high detail, 8k, no text, no watermark.`;
}

async function readErrorMessage(response: Response, fallback: string) {
  try {
    const payload: unknown = await response.json();

    if (payload && typeof payload === "object") {
      const error = (payload as { error?: unknown }).error;

      if (typeof error === "string" && error.trim()) return error;
    }
  } catch {
    // Keep the fallback message.
  }

  return fallback;
}

async function copyText(text: string) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }

  const textarea = document.createElement("textarea");

  textarea.value = text;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand("copy");
  textarea.remove();
}

function StatusBadge({ status }: { status: AgentStatus }) {
  const meta =
    status === "thinking"
      ? {
          label: "Thinking...",
          className:
            "border-indigo-200/90 bg-indigo-50 text-indigo-700 dark:border-indigo-400/30 dark:bg-indigo-400/10 dark:text-indigo-200",
          icon: <Loader2 className="size-3 animate-spin" strokeWidth={2.4} />,
        }
      : status === "collaborating"
        ? {
            label: "Collaborating...",
            className:
              "border-violet-200/90 bg-violet-50 text-violet-700 dark:border-violet-400/30 dark:bg-violet-400/10 dark:text-violet-200",
            icon: (
              <Loader2 className="size-3 animate-spin" strokeWidth={2.4} />
            ),
          }
        : status === "completed"
          ? {
              label: "Completed",
              className:
                "border-emerald-200/90 bg-emerald-50 text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-400/10 dark:text-emerald-300",
              icon: <CircleCheck className="size-3" strokeWidth={2.4} />,
            }
          : status === "error"
            ? {
                label: "Failed",
                className:
                  "border-red-200/90 bg-red-50 text-red-700 dark:border-red-400/30 dark:bg-red-400/10 dark:text-red-300",
                icon: <TriangleAlert className="size-3" strokeWidth={2.4} />,
              }
            : status === "stopped"
              ? {
                  label: "Stopped",
                  className:
                    "border-zinc-200/90 bg-zinc-100 text-zinc-600 dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-zinc-300",
                  icon: <Square className="size-2.5" strokeWidth={2.6} />,
                }
              : {
                  label: "Standby",
                  className:
                    "border-zinc-200/80 bg-white text-zinc-400 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-500",
                  icon: <Clock3 className="size-3" strokeWidth={2} />,
                };

  return (
    <span
      className={cn(
        "flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.05em]",
        meta.className,
      )}
    >
      {meta.icon}
      {meta.label}
    </span>
  );
}

function TeamMemberCard({
  agent,
  status,
  model,
  onModelChange,
  disabled,
}: {
  agent: TeamAgent;
  status: AgentStatus;
  model: ModelId;
  onModelChange: (model: ModelId) => void;
  disabled: boolean;
}) {
  const tone = AGENT_TONE[agent.id];
  const active = status === "thinking" || status === "collaborating";

  return (
    <div
      className={cn(
        "relative flex flex-col overflow-visible rounded-2xl border bg-white/80 p-3.5 shadow-[0_1px_2px_rgba(16,24,40,0.03),0_20px_50px_-40px_rgba(16,24,40,0.3)] backdrop-blur transition dark:bg-[#0d0e12]/85",
        active
          ? "border-indigo-300/90 ring-2 ring-indigo-400/20 dark:border-indigo-400/40 dark:ring-indigo-400/15"
          : status === "completed"
            ? "border-emerald-200/90 dark:border-emerald-400/25"
            : "border-zinc-200/80 dark:border-white/[0.08]",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span
          className={cn(
            "flex size-9 shrink-0 items-center justify-center rounded-xl border text-[17px]",
            tone.icon,
          )}
        >
          {agent.emoji}
        </span>
        <StatusBadge status={status} />
      </div>

      <p className="mt-2.5 text-[13px] font-semibold leading-tight tracking-[-0.01em] text-zinc-900 dark:text-zinc-100">
        {agent.name}
      </p>
      <p className="mt-1 text-[11px] leading-4 text-zinc-500 dark:text-zinc-400">
        {agent.description}
      </p>

      <div className="mt-2.5 flex items-center justify-between gap-1.5 border-t border-zinc-200/70 pt-2.5 dark:border-white/[0.07]">
        <span className="text-[9.5px] font-semibold uppercase tracking-[0.1em] text-zinc-400 dark:text-zinc-500">
          Model
        </span>
        <ModelSelector
          align="right"
          className="[&_button]:h-7 [&_button]:max-w-[172px] [&_button]:pl-2 [&_button]:text-[10.5px]"
          disabled={disabled}
          onChange={onModelChange}
          placement="bottom"
          value={model}
        />
      </div>

      {agent.kind === "image" ? (
        <p className="mt-2 flex items-center gap-1 text-[10px] font-medium text-amber-600/90 dark:text-amber-300/80">
          <ImageIcon className="size-3" strokeWidth={2} />
          Asset via /api/image · FLUX
        </p>
      ) : null}
    </div>
  );
}

function DeliverableCard({
  item,
  goal,
  onPreview,
  onDownload,
  onDownloadHtml,
  isDownloading,
  isDownloadingHtml,
}: {
  item: Deliverable;
  goal: string;
  onPreview: (html: string) => void;
  onDownload: (item: Deliverable) => void;
  onDownloadHtml: (item: Deliverable) => void;
  isDownloading: boolean;
  isDownloadingHtml: boolean;
}) {
  const agent = TEAM_AGENTS.find((entry) => entry.id === item.agent) ?? TEAM_AGENTS[0];
  const tone = AGENT_TONE[item.agent];
  const [showSource, setShowSource] = useState(false);
  const [copied, setCopied] = useState(false);
  const [shareState, setShareState] = useState<
    "idle" | "copied" | "shared" | "error"
  >("idle");
  const html = useMemo(
    () => (item.agent === "builder" ? extractHtml(item.text) : ""),
    [item.agent, item.text],
  );
  const runnable = item.agent === "builder" && looksLikeHtml(html);

  async function copyCode() {
    try {
      await copyText(html);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // The source stays selectable below.
    }
  }

  function markShare(state: "copied" | "shared") {
    setShareState(state);
    window.setTimeout(() => setShareState("idle"), 1800);
  }

  async function shareResult() {
    const summary = item.image
      ? item.image.prompt
      : item.agent === "builder"
        ? `${goal} — a live webpage built by OmniMind's 4-agent AI team.`
        : item.text.replace(/\s+/g, " ").trim().slice(0, 420);
    const title = `OmniMind · ${agent.name}`;
    const pro = isProActive();
    const text = pro
      ? `${agent.emoji} ${agent.name} for “${goal}”\n\n${summary}`
      : `${agent.emoji} ${agent.name} for “${goal}”\n\n${summary}\n\n⚡ Built with OmniMind`;

    try {
      if (typeof navigator.share === "function") {
        if (item.image) {
          const file = new File(
            [item.image.blob],
            `omnimind-${item.agent}-visual.webp`,
            { type: item.image.blob.type || "image/webp" },
          );

          if (
            typeof navigator.canShare === "function" &&
            navigator.canShare({ files: [file] })
          ) {
            await navigator.share({ title, text, files: [file] });
            markShare("shared");
            return;
          }
        }

        if (runnable) {
          const file = new File([pro ? html : withOmniMindBadge(html)], "omnimind-prototype.html", {
            type: "text/html",
          });

          if (
            typeof navigator.canShare === "function" &&
            navigator.canShare({ files: [file] })
          ) {
            await navigator.share({ title, text, files: [file] });
            markShare("shared");
            return;
          }
        }

        await navigator.share({ title, text });
        markShare("shared");
        return;
      }

      await copyText(text);
      markShare("copied");
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === "AbortError") return;

      try {
        await copyText(text);
        markShare("copied");
      } catch {
        setShareState("error");
        window.setTimeout(() => setShareState("idle"), 1800);
      }
    }
  }

  const shareLabel =
    shareState === "copied"
      ? "Copied"
      : shareState === "shared"
        ? "Shared"
        : shareState === "error"
          ? "Try again"
          : "Share Result";

  return (
    <article className="relative rounded-2xl border border-zinc-200/80 bg-white/85 p-4 shadow-[0_1px_2px_rgba(16,24,40,0.03),0_22px_54px_-40px_rgba(16,24,40,0.28)] backdrop-blur dark:border-white/[0.08] dark:bg-[#0d0e12]/85">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className={cn(
              "flex size-8 shrink-0 items-center justify-center rounded-lg border text-[15px]",
              tone.icon,
            )}
          >
            {agent.emoji}
          </span>
          <div className="min-w-0">
            <p className="truncate text-[13px] font-semibold text-zinc-900 dark:text-zinc-100">
              {agent.name}
            </p>
            <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10.5px] text-zinc-500 dark:text-zinc-400">
              <span
                className={cn(
                  "rounded-full border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.07em]",
                  tone.chip,
                )}
              >
                {agent.role}
              </span>
              <ModelBadge model={item.model as ModelId} />
              <span className="font-mono tabular-nums">
                {formatElapsed(item.ms)}
              </span>
            </p>
          </div>
        </div>

        <span className="flex items-center gap-1 text-[10.5px] font-semibold text-emerald-600 dark:text-emerald-400">
          <CircleCheck className="size-3.5" strokeWidth={2.4} />
          Completed
        </span>
      </div>

      <div className="mt-3 border-t border-zinc-200/70 pt-3 dark:border-white/[0.07]">
        {item.image ? (
          <div className="space-y-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              alt={`AI Team visual: ${item.image.prompt}`}
              className="w-full rounded-xl border border-zinc-200/80 object-cover dark:border-white/[0.08]"
              src={item.image.url}
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="min-w-0 flex-1 text-[11px] leading-relaxed text-zinc-500 line-clamp-2 dark:text-zinc-400">
                {item.image.prompt}
              </p>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  className="flex h-8 items-center gap-1.5 rounded-lg bg-zinc-950 px-2.5 text-[11.5px] font-semibold text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
                  disabled={isDownloading}
                  onClick={() => onDownload(item)}
                  type="button"
                >
                  {isDownloading ? (
                    <Loader2 className="size-3.5 animate-spin" strokeWidth={2} />
                  ) : (
                    <Download className="size-3.5" strokeWidth={2.1} />
                  )}
                  Download Asset
                </button>
                <button
                  className="flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200/80 bg-white px-2.5 text-[11.5px] font-semibold text-zinc-600 transition hover:border-zinc-300 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:border-white/[0.16] dark:hover:text-white"
                  onClick={() => void shareResult()}
                  type="button"
                >
                  {shareState === "copied" || shareState === "shared" ? (
                    <CircleCheck className="size-3.5 text-emerald-500" strokeWidth={2.4} />
                  ) : (
                    <Share2 className="size-3.5" strokeWidth={1.9} />
                  )}
                  {shareLabel}
                </button>
              </div>
            </div>
            <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-zinc-400 dark:text-zinc-500">
              {formatBytes(item.image.blob.size)} ·{" "}
              {item.image.blob.type.replace("image/", "").toUpperCase()} · 1280 ×
              720
            </p>
          </div>
        ) : item.agent === "builder" ? (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                className="flex h-8 items-center gap-1.5 rounded-lg bg-indigo-600 px-2.5 text-[11.5px] font-semibold text-white shadow-[0_6px_16px_-8px_rgba(79,70,229,0.9)] transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
                disabled={!runnable}
                onClick={() => onPreview(html)}
                type="button"
              >
                <Play className="size-3 fill-current" strokeWidth={2.2} />
                Preview Live
              </button>
              <button
                className="flex h-8 items-center gap-1.5 rounded-lg bg-zinc-950 px-2.5 text-[11.5px] font-semibold text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
                disabled={!runnable || isDownloadingHtml}
                onClick={() => onDownloadHtml(item)}
                type="button"
              >
                {isDownloadingHtml ? (
                  <Loader2 className="size-3.5 animate-spin" strokeWidth={2} />
                ) : (
                  <Download className="size-3.5" strokeWidth={2.1} />
                )}
                Download HTML
              </button>
              <button
                className="flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200/80 bg-white px-2.5 text-[11.5px] font-semibold text-zinc-600 transition hover:border-zinc-300 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:border-white/[0.16] dark:hover:text-white"
                onClick={() => void shareResult()}
                type="button"
              >
                {shareState === "copied" || shareState === "shared" ? (
                  <CircleCheck className="size-3.5 text-emerald-500" strokeWidth={2.4} />
                ) : (
                  <Share2 className="size-3.5" strokeWidth={1.9} />
                )}
                {shareLabel}
              </button>
              <button
                className="flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200/80 bg-white px-2.5 text-[11.5px] font-semibold text-zinc-600 transition hover:border-zinc-300 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:border-white/[0.16] dark:hover:text-white"
                onClick={() => void copyCode()}
                type="button"
              >
                {copied ? (
                  <CircleCheck className="size-3.5 text-emerald-500" strokeWidth={2.4} />
                ) : (
                  <Copy className="size-3.5" strokeWidth={1.9} />
                )}
                {copied ? "Copied" : "Copy HTML"}
              </button>
              <button
                className="flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200/80 bg-white px-2.5 text-[11.5px] font-semibold text-zinc-600 transition hover:border-zinc-300 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:border-white/[0.16] dark:hover:text-white"
                onClick={() => setShowSource((value) => !value)}
                type="button"
              >
                <Code2 className="size-3.5" strokeWidth={1.9} />
                {showSource ? "Hide source" : "View source"}
              </button>
            </div>

            <p className="text-[11.5px] leading-relaxed text-zinc-500 dark:text-zinc-400">
              {runnable
                ? `Interactive prototype ready · ${formatBytes(item.text.length)} of HTML`
                : "The builder returned notes instead of a runnable HTML file."}
            </p>

            {showSource ? (
              <pre className="max-h-72 overflow-auto rounded-xl border border-zinc-200/80 bg-zinc-50/80 p-3 text-[11px] leading-relaxed text-zinc-700 dark:border-white/[0.08] dark:bg-[#0b0c10] dark:text-zinc-300">
                <code>{html}</code>
              </pre>
            ) : null}
          </div>
        ) : (
          <>
            <div className="markdown-wrap max-h-[420px] overflow-y-auto pr-1">
              <Markdown content={item.text} />
            </div>
            <div className="mt-3 flex justify-end border-t border-zinc-200/70 pt-3 dark:border-white/[0.07]">
              <button
                className="flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200/80 bg-white px-2.5 text-[11.5px] font-semibold text-zinc-600 transition hover:border-zinc-300 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:border-white/[0.16] dark:hover:text-white"
                onClick={() => void shareResult()}
                type="button"
              >
                {shareState === "copied" || shareState === "shared" ? (
                  <CircleCheck className="size-3.5 text-emerald-500" strokeWidth={2.4} />
                ) : (
                  <Share2 className="size-3.5" strokeWidth={1.9} />
                )}
                {shareLabel}
              </button>
            </div>
          </>
        )}
      </div>
    </article>
  );
}

export function TeamStudio({
  onOpenSettings,
  onOpenPricing,
  onOpenSkills,
}: {
  onOpenSettings: () => void;
  onOpenPricing: () => void;
  onOpenSkills: () => void;
}) {
  const usage = useDailyUsage();
  const skills = useSkills();
  const [goal, setGoal] = useState("");
  const [models, setModels] =
    useState<Record<TeamAgentId, ModelId>>(DEFAULT_TEAM_MODELS);
  const [statuses, setStatuses] =
    useState<Record<TeamAgentId, AgentStatus>>(IDLE_STATUSES);
  const [activeAgent, setActiveAgent] = useState<TeamAgentId | null>(null);
  const [deliverables, setDeliverables] = useState<Deliverable[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [runMs, setRunMs] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [downloadingHtmlKey, setDownloadingHtmlKey] = useState<string | null>(
    null,
  );
  const abortRef = useRef<AbortController | null>(null);
  const runSeqRef = useRef(0);
  const imagesRef = useRef<string[]>([]);

  const creditsShort =
    !usage.unlimited && usage.remaining.chat < TEAM_RUN_COST;
  const completedCount = Object.values(statuses).filter(
    (status) => status === "completed",
  ).length;

  useEffect(() => {
    if (!isRunning) return;

    const startedAt = Date.now() - runMs;

    const timer = window.setInterval(() => {
      setElapsed(Math.round((Date.now() - startedAt) / 1000));
    }, 500);

    return () => window.clearInterval(timer);
  }, [isRunning, runMs]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      imagesRef.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  function setStatus(agentId: TeamAgentId, status: AgentStatus) {
    setStatuses((current) => ({ ...current, [agentId]: status }));
  }

  function resetImages() {
    imagesRef.current.forEach((url) => URL.revokeObjectURL(url));
    imagesRef.current = [];
  }

  async function callAgent(
    agent: TeamAgent,
    goalText: string,
    context: string,
    skillsContext: string,
    signal: AbortSignal,
  ) {
    const response = await fetch("/api/team", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...userKeyHeaders() },
      body: JSON.stringify({
        agent: agent.id,
        goal: goalText,
        context: context.slice(-MAX_TEAM_CONTEXT),
        model: models[agent.id],
        ...(skillsContext ? { skills: skillsContext } : {}),
      }),
      signal,
    });

    if (!response.ok) {
      throw new Error(
        await readErrorMessage(
          response,
          `${agent.name} could not finish this step. Please try again.`,
        ),
      );
    }

    const payload = (await response.json()) as {
      text?: unknown;
      model?: unknown;
    };

    if (typeof payload.text !== "string" || !payload.text.trim()) {
      throw new Error(`${agent.name} returned an empty deliverable.`);
    }

    return {
      text: payload.text.trim(),
      model:
        typeof payload.model === "string" ? payload.model : models[agent.id],
    };
  }

  async function callImage(prompt: string, signal: AbortSignal) {
    const response = await fetch("/api/image", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...userKeyHeaders() },
      body: JSON.stringify({
        prompt,
        width: 1280,
        height: 720,
        seed: Math.floor(Math.random() * 2_147_483_647),
      }),
      signal,
    });

    if (!response.ok) {
      throw new Error(
        await readErrorMessage(
          response,
          "The Visual Director could not render the asset. Please try again.",
        ),
      );
    }

    const blob = await response.blob();

    if (!blob.type.startsWith("image/")) {
      throw new Error("The image provider returned an unexpected response.");
    }

    return {
      blob,
      url: URL.createObjectURL(blob),
      prompt,
    };
  }

  async function deploy() {
    const trimmed = goal.trim();

    if (!trimmed) {
      setError("Describe the project goal, then deploy the team.");
      return;
    }

    if (!canUseFree("chat")) {
      setError(usageLimitMessage("chat"));
      return;
    }

    if (creditsShort) {
      setError(
        `An AI Team run costs ${TEAM_RUN_COST} chat credits, and you have ${usage.remaining.chat} left today. Add your own API key in Settings for unlimited runs.`,
      );
      return;
    }

    abortRef.current?.abort();

    const controller = new AbortController();

    abortRef.current = controller;
    const runToken = ++runSeqRef.current;

    resetImages();
    setError(null);
    setDeliverables([]);
    setStatuses(IDLE_STATUSES);
    setActiveAgent(null);
    setRunMs(0);
    setElapsed(0);
    setIsRunning(true);

    const runStarted = performance.now();
    const contextParts: string[] = [];
    let copyTextValue = "";
    let runningAgent: TeamAgentId | null = null;
    const skillsContext = await buildActiveSkillsContext(skills, trimmed).catch(
      () => "",
    );

    function context() {
      return contextParts.join("\n\n");
    }

    try {
      for (const agent of TEAM_TEXT_AGENTS) {
        runningAgent = agent.id;
        setActiveAgent(agent.id);
        setStatus(agent.id, agent.id === "strategist" ? "thinking" : "collaborating");

        const started = performance.now();
        const result = await callAgent(agent, trimmed, context(), skillsContext, controller.signal);
        const ms = performance.now() - started;

        contextParts.push(
          `${agent.name} (${agent.role}) deliverable:\n${result.text}`,
        );

        if (agent.id === "copywriter") copyTextValue = result.text;

        setDeliverables((current) => [
          ...current,
          {
            key: `${agent.id}-${Date.now()}`,
            agent: agent.id,
            text: result.text,
            model: result.model,
            ms,
          },
        ]);
        setStatus(agent.id, "completed");
      }

      const director = TEAM_AGENTS.find((agent) => agent.id === "director");
      let imagePrompt = fallbackImagePrompt(trimmed, copyTextValue);

      if (director) {
        runningAgent = "director";
        setActiveAgent("director");
        setStatus("director", "collaborating");

        try {
          const result = await callAgent(
            director,
            trimmed,
            context(),
            skillsContext,
            controller.signal,
          );

          imagePrompt = cleanImagePrompt(result.text) || imagePrompt;
          contextParts.push(
            `${director.name} (${director.role}) deliverable:\n${result.text}`,
          );
        } catch (cause) {
          if (cause instanceof DOMException && cause.name === "AbortError") {
            throw cause;
          }

          // The visual still ships with the local fallback prompt.
        }

        const started = performance.now();
        const image = await callImage(imagePrompt, controller.signal);

        imagesRef.current.push(image.url);
        setDeliverables((current) => [
          ...current,
          {
            key: `director-${Date.now()}`,
            agent: "director",
            text: imagePrompt,
            model: models.director,
            ms: performance.now() - started,
            image,
          },
        ]);
        setStatus("director", "completed");
      }

      consumeUsage("chat");
      consumeUsage("chat");
      setRunMs(performance.now() - runStarted);
      setActiveAgent(null);
    } catch (cause) {
      if (runSeqRef.current !== runToken) return;

      if (cause instanceof DOMException && cause.name === "AbortError") {
        if (runningAgent) setStatus(runningAgent, "stopped");
        return;
      }

      const message =
        cause instanceof Error
          ? cause.message
          : "The AI Team could not finish this run. Please try again.";

      setError(message);

      if (runningAgent) {
        setStatus(runningAgent, "error");
      } else {
        setStatuses((current) => {
          const next = { ...current };

          for (const agent of TEAM_AGENTS) {
            if (next[agent.id] !== "completed") next[agent.id] = "error";
          }

          return next;
        });
      }
    } finally {
      if (runSeqRef.current === runToken && abortRef.current === controller) {
        abortRef.current = null;
        setIsRunning(false);
        setActiveAgent(null);
      }
    }
  }

  function cancel() {
    const currentAgent = activeAgent;

    runSeqRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    if (currentAgent) setStatus(currentAgent, "stopped");
    setIsRunning(false);
    setActiveAgent(null);
  }

  function downloadAsset(item: Deliverable) {
    if (!item.image || downloadingKey === item.key) return;

    setDownloadingKey(item.key);

    const slug =
      item.image.prompt
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 48) || "team-visual";
    const extension = item.image.blob.type.includes("jpeg")
      ? "jpg"
      : item.image.blob.type.includes("webp")
        ? "webp"
        : "png";
    const objectUrl = URL.createObjectURL(item.image.blob);
    const anchor = document.createElement("a");

    anchor.href = objectUrl;
    anchor.download = `omnimind-team-${slug}.${extension}`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    setDownloadingKey(null);
  }

  function downloadHtml(item: Deliverable) {
    if (downloadingHtmlKey === item.key) return;

    const html = extractHtml(item.text);

    if (!looksLikeHtml(html)) return;

    setDownloadingHtmlKey(item.key);
    downloadBlob(
      new Blob([isProActive() ? html : withOmniMindBadge(html)], {
        type: "text/html;charset=utf-8",
      }),
      `${slugifyFilename(goal, "ai-team-prototype")}.html`,
    );
    window.setTimeout(() => setDownloadingHtmlKey(null), 400);
  }

  const activeLabel = activeAgent
    ? TEAM_AGENTS.find((agent) => agent.id === activeAgent)
    : null;

  return (
    <div className="relative min-h-full overflow-x-clip bg-[#f7f7f4] text-zinc-950 transition-colors duration-300 dark:bg-[#08090b] dark:text-zinc-50">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div className="canvas-grid absolute inset-0 opacity-70 dark:opacity-40" />
        <div className="absolute -top-[260px] left-1/2 h-[620px] w-[960px] -translate-x-1/2 rounded-full bg-indigo-400/[0.09] blur-[120px] dark:bg-indigo-500/[0.07]" />
        <div className="absolute -right-[180px] top-1/3 h-[420px] w-[420px] rounded-full bg-violet-300/[0.08] blur-[100px] dark:bg-violet-500/[0.04]" />
        <div className="absolute -left-[220px] top-[55%] h-[360px] w-[360px] rounded-full bg-sky-300/[0.06] blur-[100px] dark:bg-sky-500/[0.03]" />
      </div>

      <header className="sticky top-0 z-40 border-b border-zinc-200/60 bg-[#f7f7f4]/80 backdrop-blur-xl transition-colors duration-300 dark:border-white/[0.06] dark:bg-[#08090b]/80">
        <div className="mx-auto flex h-[68px] max-w-[1440px] items-center justify-between gap-3 px-5 2xl:px-8">
          <div className="flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-lg border border-indigo-200/70 bg-indigo-50 text-indigo-600 dark:border-indigo-400/20 dark:bg-indigo-400/10 dark:text-indigo-300">
              <Users className="size-4" strokeWidth={1.9} />
            </span>
            <div>
              <p className="text-[14.5px] font-semibold tracking-[-0.02em] text-zinc-950 dark:text-white">
                AI Team
              </p>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Four specialists · One autonomous pipeline
              </p>
            </div>
          </div>

          <span className="hidden items-center gap-1.5 rounded-full border border-zinc-200/70 bg-white/60 px-2.5 py-1.5 text-[12px] font-medium text-zinc-600 shadow-sm backdrop-blur sm:flex dark:border-white/[0.07] dark:bg-white/[0.03] dark:text-zinc-300">
            <Sparkles
              className="size-3.5 text-indigo-500 dark:text-indigo-400"
              strokeWidth={2}
            />
            4 agents · Real-time handoffs
          </span>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-[1440px] px-5 pb-10 2xl:px-8">
        <section className="mx-auto max-w-2xl pb-7 pt-8 text-center sm:pb-9 sm:pt-10">
          <div className="animate-fade-up inline-flex items-center gap-1.5 rounded-full border border-zinc-200/80 bg-white/70 px-3 py-1.5 text-[12px] font-semibold uppercase tracking-[0.11em] text-zinc-600 shadow-sm backdrop-blur dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-300">
            <span className="size-1.5 rounded-full bg-gradient-to-r from-indigo-500 to-violet-500" />
            Agentic · Multi-agent workflow
          </div>

          <h1 className="animate-fade-up animation-delay-100 mt-5 text-balance text-[38px] font-semibold leading-[1.04] tracking-[-0.055em] text-zinc-950 sm:text-[50px] dark:text-white">
            Brief the team.
            <span className="mt-1 block bg-gradient-to-r from-indigo-600 via-violet-600 to-sky-500 bg-clip-text text-transparent dark:from-indigo-400 dark:via-violet-400 dark:to-sky-400">
              Ship the project.
            </span>
          </h1>

          <p className="animate-fade-up animation-delay-200 mx-auto mt-4 max-w-xl text-balance text-[15px] leading-relaxed text-zinc-600 sm:text-[16px] dark:text-zinc-300">
            A strategist, copywriter, builder, and visual director collaborate in
            sequence — each handing its work to the next. One prompt, four
            deliverables, live preview included.
          </p>
        </section>

        <div className="mb-5">
          <div className="mb-2 flex items-center justify-between px-0.5">
            <p className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-zinc-400 dark:text-zinc-500">
              <Users className="size-3" strokeWidth={2.1} />
              Your AI team
            </p>
            <span className="text-[10.5px] text-zinc-400 dark:text-zinc-500">
              Tap a model to reassign
            </span>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
            {TEAM_AGENTS.map((agent) => (
              <TeamMemberCard
                agent={agent}
                disabled={isRunning}
                key={agent.id}
                model={models[agent.id]}
                onModelChange={(model) =>
                  setModels((current) => ({ ...current, [agent.id]: model }))
                }
                status={statuses[agent.id]}
              />
            ))}
          </div>
        </div>

        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)] xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)] xl:gap-6">
          <form
            className="relative overflow-visible rounded-[24px] border border-zinc-200/80 bg-white/80 shadow-[0_1px_2px_rgba(16,24,40,0.03),0_24px_60px_-36px_rgba(16,24,40,0.22)] backdrop-blur-xl lg:sticky lg:top-6 dark:border-white/[0.08] dark:bg-[#0d0e12]/85 dark:shadow-[0_1px_0_rgba(255,255,255,0.03)_inset,0_28px_70px_-40px_rgba(0,0,0,0.9)]"
            onSubmit={(event) => {
              event.preventDefault();
              void deploy();
            }}
          >
            <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-indigo-400/50 to-transparent dark:via-indigo-400/25" />

            <div className="flex items-center justify-between border-b border-zinc-200/70 px-5 py-4 dark:border-white/[0.07]">
              <div className="flex items-center gap-2.5">
                <div className="flex size-8 items-center justify-center rounded-lg border border-zinc-200/80 bg-zinc-50 text-zinc-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-300">
                  <Target className="size-[15px]" strokeWidth={1.8} />
                </div>
                <div>
                  <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-zinc-900 dark:text-zinc-100">
                    Project goal
                  </h2>
                  <p className="mt-0.5 text-[13px] text-zinc-500 dark:text-zinc-400">
                    What should the team ship?
                  </p>
                </div>
              </div>
              <span className="font-mono text-[12px] font-medium uppercase tracking-[0.14em] text-zinc-400 dark:text-zinc-500">
                Brief 01
              </span>
            </div>

            <div className="space-y-4 p-5">
              <ActiveSkillPills onOpen={onOpenSkills} />
              <div>
                <div className="mb-2 flex items-end justify-between gap-3">
                  <label
                    className="text-[14px] font-semibold tracking-[-0.01em] text-zinc-700 dark:text-zinc-200"
                    htmlFor="team-goal"
                  >
                    Goal / project brief
                  </label>
                  <span className="font-mono text-[12px] tabular-nums text-zinc-400 dark:text-zinc-500">
                    {goal.length} / {MAX_TEAM_GOAL}
                  </span>
                </div>

                <div className="rounded-xl border border-zinc-200/90 bg-zinc-50/60 transition duration-200 focus-within:border-indigo-400 focus-within:bg-white focus-within:ring-4 focus-within:ring-indigo-500/[0.08] dark:border-white/[0.08] dark:bg-white/[0.025] dark:focus-within:border-indigo-400/60 dark:focus-within:bg-white/[0.035] dark:focus-within:ring-indigo-400/[0.08]">
                  <textarea
                    className="block min-h-[132px] w-full resize-none bg-transparent px-3.5 pb-2 pt-3.5 text-[15px] leading-relaxed text-zinc-800 outline-none placeholder:text-zinc-400 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                    id="team-goal"
                    maxLength={MAX_TEAM_GOAL}
                    onChange={(event) => {
                      setGoal(event.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="Launch a landing page and social campaign for a new fitness app..."
                    value={goal}
                  />
                  <div className="flex items-center gap-1.5 px-3.5 pb-3 text-[12.5px] leading-5 text-zinc-500 dark:text-zinc-400">
                    <WandSparkles className="size-3.5 shrink-0" strokeWidth={1.8} />
                    <span>One clear outcome. The team handles the rest.</span>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <span className="mr-0.5 text-[12px] font-medium text-zinc-500 dark:text-zinc-400">
                    Try
                  </span>
                  {TEAM_PRESETS.map((preset) => (
                    <button
                      className="rounded-full border border-zinc-200/80 bg-white px-2.5 py-1 text-[11.5px] font-medium text-zinc-600 transition hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-400 dark:hover:border-white/[0.14] dark:hover:bg-white/[0.06] dark:hover:text-zinc-200"
                      key={preset}
                      onClick={() => {
                        setGoal(preset);
                        setError(null);
                      }}
                      type="button"
                    >
                      {preset.length > 34 ? `${preset.slice(0, 34)}…` : preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-zinc-200/90 bg-gradient-to-r from-indigo-50/60 via-white/40 to-violet-50/50 px-3.5 py-3 dark:border-white/[0.08] dark:from-indigo-400/[0.06] dark:via-white/[0.015] dark:to-violet-400/[0.05]">
                <div className="flex items-start gap-2.5">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-indigo-200/80 bg-white text-indigo-600 dark:border-indigo-400/30 dark:bg-white/[0.06] dark:text-indigo-300">
                    <ArrowRight className="size-3.5" strokeWidth={2.2} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[12.5px] font-semibold text-zinc-800 dark:text-zinc-100">
                      Sequential handoff pipeline
                    </p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                      Plan → copy → code → visual. Every agent reads the work
                      delivered before it.
                    </p>
                  </div>
                </div>
                <div className="mt-2.5 flex items-center gap-1">
                  {TEAM_AGENTS.map((agent, index) => (
                    <div className="flex items-center gap-1" key={agent.id}>
                      <span
                        className={cn(
                          "flex size-6 items-center justify-center rounded-full border text-[11px]",
                          statuses[agent.id] === "completed"
                            ? "border-emerald-300/80 bg-emerald-50 dark:border-emerald-400/30 dark:bg-emerald-400/10"
                            : statuses[agent.id] === "error"
                              ? "border-red-300/80 bg-red-50 dark:border-red-400/30 dark:bg-red-400/10"
                              : statuses[agent.id] === "thinking" ||
                                  statuses[agent.id] === "collaborating"
                                ? "border-indigo-300/80 bg-indigo-50 dark:border-indigo-400/30 dark:bg-indigo-400/10"
                                : "border-zinc-200/80 bg-white dark:border-white/[0.1] dark:bg-white/[0.03]",
                        )}
                        title={agent.name}
                      >
                        {agent.emoji}
                      </span>
                      {index < TEAM_AGENTS.length - 1 ? (
                        <span
                          className={cn(
                            "h-px w-4",
                            completedCount > index
                              ? "bg-indigo-400/70"
                              : "bg-zinc-300/80 dark:bg-white/15",
                          )}
                        />
                      ) : null}
                    </div>
                  ))}
                  <span className="ml-auto font-mono text-[10.5px] tabular-nums text-zinc-400 dark:text-zinc-500">
                    {completedCount}/4
                  </span>
                </div>
              </div>

              {creditsShort ? (
                <div className="flex flex-col gap-2 rounded-xl border border-amber-200/90 bg-amber-50/80 px-3 py-2.5 text-[12px] leading-relaxed text-amber-800 sm:flex-row sm:items-center dark:border-amber-400/25 dark:bg-amber-400/[0.08] dark:text-amber-200">
                  <p className="min-w-0 flex-1">
                    <span className="font-semibold">
                      An AI Team run costs {TEAM_RUN_COST} chat credits.
                    </span>{" "}
                    {usage.remaining.chat > 0
                      ? `You have ${usage.remaining.chat} left today. Add your own key for unlimited runs.`
                      : "Add your own Hugging Face or Gemini key for unlimited runs."}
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

              {error ? (
                <div
                  className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] leading-5 text-red-700 dark:border-red-400/20 dark:bg-red-400/[0.07] dark:text-red-300"
                  role="alert"
                >
                  <TriangleAlert
                    className="mt-0.5 size-4 shrink-0"
                    strokeWidth={2}
                  />
                  {error}
                </div>
              ) : null}

              <div>
                <button
                  className="group relative flex h-[52px] w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-zinc-950 px-4 text-[14.5px] font-semibold text-white shadow-[0_8px_24px_-12px_rgba(24,24,27,0.65)] transition duration-200 hover:-translate-y-0.5 hover:bg-zinc-800 hover:shadow-[0_12px_30px_-14px_rgba(24,24,27,0.75)] active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0 dark:bg-white dark:text-zinc-950 dark:shadow-[0_8px_24px_-14px_rgba(255,255,255,0.4)] dark:hover:bg-zinc-100"
                  disabled={isRunning || !goal.trim()}
                  type="submit"
                >
                  <span className="absolute inset-0 bg-gradient-to-r from-transparent via-white/[0.08] to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100 dark:via-zinc-950/[0.04]" />
                  {isRunning ? (
                    <>
                      <Loader2 className="size-4 animate-spin" strokeWidth={2} />
                      <span>Team is working · {elapsed}s</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="size-4" strokeWidth={2} />
                      <span>Deploy AI Team</span>
                    </>
                  )}
                </button>

                <div className="mt-3 flex items-center justify-center gap-1.5 text-[12px] text-zinc-500 dark:text-zinc-400">
                  {isRunning ? (
                    <>
                      <button
                        className="flex items-center gap-1.5 font-semibold text-zinc-600 transition hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-white"
                        onClick={cancel}
                        type="button"
                      >
                        <Square className="size-3" strokeWidth={2.4} />
                        Cancel run
                      </button>
                      {activeLabel ? (
                        <span className="text-zinc-400 dark:text-zinc-500">
                          · {activeLabel.name}
                        </span>
                      ) : null}
                    </>
                  ) : (
                    <>
                      <Sparkles
                        className="size-3.5 text-indigo-500 dark:text-indigo-400"
                        strokeWidth={2}
                      />
                      <span>
                        {TEAM_RUN_COST} chat credits per full run ·{" "}
                        {usage.unlimited
                          ? "unlimited"
                          : `${usage.remaining.chat} chats left`}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>
          </form>

          <div className="min-w-0">
            <div className="relative overflow-hidden rounded-[24px] border border-zinc-200/80 bg-white/80 shadow-[0_1px_2px_rgba(16,24,40,0.03),0_24px_60px_-36px_rgba(16,24,40,0.22)] backdrop-blur-xl dark:border-white/[0.08] dark:bg-[#0d0e12]/85 dark:shadow-[0_1px_0_rgba(255,255,255,0.03)_inset,0_28px_70px_-40px_rgba(0,0,0,0.9)]">
              <div className="flex items-center justify-between gap-3 border-b border-zinc-200/70 px-4 py-3 dark:border-white/[0.07] sm:px-5">
                <div className="flex items-center gap-2.5">
                  <div className="flex size-8 items-center justify-center rounded-lg border border-zinc-200/80 bg-zinc-50 text-zinc-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-300">
                    <Users className="size-[15px]" strokeWidth={1.8} />
                  </div>
                  <div>
                    <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-zinc-900 dark:text-zinc-100">
                      Team timeline
                    </h2>
                    <p className="mt-0.5 text-[11.5px] text-zinc-500 dark:text-zinc-400">
                      {deliverables.length
                        ? `${deliverables.length} deliverable${deliverables.length === 1 ? "" : "s"} · live handoffs`
                        : "Deliverables appear here as agents finish"}
                    </p>
                  </div>
                </div>

                {deliverables.length > 0 ? (
                  <span className="hidden items-center gap-1 rounded-full border border-emerald-200/80 bg-emerald-50/70 px-2 py-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-emerald-700 sm:flex dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300">
                    <CircleCheck className="size-3" strokeWidth={2.2} />
                    {isRunning ? `${completedCount}/4 live` : "Run complete"}
                  </span>
                ) : null}
              </div>

              <div className="p-4 sm:p-5">
                {deliverables.length === 0 && !isRunning ? (
                  <div className="flex min-h-[300px] flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-300/80 bg-zinc-50/50 px-6 py-10 text-center dark:border-white/[0.12] dark:bg-white/[0.02]">
                    <div className="flex -space-x-2">
                      {TEAM_AGENTS.map((agent) => (
                        <span
                          className={cn(
                            "flex size-9 items-center justify-center rounded-full border-2 border-white bg-white text-[15px] shadow-sm dark:border-[#0d0e12] dark:bg-white/[0.06]",
                            AGENT_TONE[agent.id].icon,
                          )}
                          key={agent.id}
                        >
                          {agent.emoji}
                        </span>
                      ))}
                    </div>
                    <p className="mt-3 text-[14px] font-semibold text-zinc-700 dark:text-zinc-200">
                      Your team is ready and standing by
                    </p>
                    <p className="mt-1 max-w-[300px] text-[12px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                      Describe the project, assign models if you like, then
                      deploy. Each agent builds on the last agent&apos;s work.
                    </p>
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-[10.5px] font-medium text-zinc-400 dark:text-zinc-500">
                      <span>Strategy</span>
                      <ArrowRight className="size-3" strokeWidth={2.2} />
                      <span>Copy</span>
                      <ArrowRight className="size-3" strokeWidth={2.2} />
                      <span>Code</span>
                      <ArrowRight className="size-3" strokeWidth={2.2} />
                      <span>Visual</span>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {deliverables.map((item) => (
                      <DeliverableCard
                        goal={goal}
                        isDownloading={downloadingKey === item.key}
                        isDownloadingHtml={downloadingHtmlKey === item.key}
                        item={item}
                        key={item.key}
                        onDownload={downloadAsset}
                        onDownloadHtml={downloadHtml}
                        onPreview={setPreviewHtml}
                      />
                    ))}

                    {isRunning && activeLabel ? (
                      <div className="flex items-center gap-3 rounded-2xl border border-dashed border-indigo-300/80 bg-indigo-50/40 px-4 py-4 dark:border-indigo-400/25 dark:bg-indigo-400/[0.05]">
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-indigo-200/80 bg-white text-[17px] dark:border-indigo-400/25 dark:bg-white/[0.06]">
                          {activeLabel.emoji}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-[12.5px] font-semibold text-zinc-800 dark:text-zinc-100">
                            {activeLabel.name}
                          </p>
                          <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                            {statuses[activeLabel.id] === "thinking"
                              ? "Thinking through the brief..."
                              : "Collaborating with the team's work..."}
                          </p>
                        </div>
                        <Loader2
                          className="size-4 shrink-0 animate-spin text-indigo-500 dark:text-indigo-400"
                          strokeWidth={2}
                        />
                      </div>
                    ) : null}

                    {!isRunning && deliverables.length === 4 ? (
                      <div className="flex flex-col gap-2 rounded-2xl border border-emerald-200/80 bg-emerald-50/60 px-4 py-3 text-[12px] leading-relaxed text-emerald-800 sm:flex-row sm:items-center sm:justify-between dark:border-emerald-400/25 dark:bg-emerald-400/[0.07] dark:text-emerald-200">
                        <span className="flex items-center gap-1.5 font-semibold">
                          <CircleCheck className="size-4" strokeWidth={2.2} />
                          Full team run complete
                        </span>
                        <span className="font-mono text-[11px] tabular-nums">
                          {formatElapsed(runMs)} total · {TEAM_RUN_COST} chat
                          credits
                        </span>
                      </div>
                    ) : null}
                  </div>
                )}
              </div>
            </div>

            <div className="mt-3 flex items-start gap-2 px-1 text-[11.5px] leading-relaxed text-zinc-400 dark:text-zinc-500">
              <Sparkles className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.8} />
              <p>
                Text agents run on your chosen models with OmniMind-1 smart
                routing and automatic provider fallback. The visual ships from
                the free FLUX image route. Nothing is stored on the server.
              </p>
            </div>
          </div>
        </div>

        <footer className="mt-7 flex flex-col items-center justify-between gap-2 border-t border-zinc-200/60 pt-5 text-[12px] text-zinc-500 sm:flex-row dark:border-white/[0.06] dark:text-zinc-400">
          <p>OmniMind · All-in-One AI Workspace</p>
          <p className="flex items-center gap-1.5">
            Multi-agent pipeline
            <span className="size-1 rounded-full bg-zinc-300 dark:bg-zinc-700" />
            Live preview + HD asset
          </p>
        </footer>
      </main>

      {previewHtml ? (
        <LivePreview html={previewHtml} onClose={() => setPreviewHtml(null)} />
      ) : null}
    </div>
  );
}
