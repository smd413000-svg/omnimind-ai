"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  ArrowUp,
  ArrowUpRight,
  Briefcase,
  Check,
  Clapperboard,
  Code2,
  Copy,
  Crown,
  FileText,
  Film,
  Globe,
  KeyRound,
  Loader2,
  Menu,
  Mic,
  MicOff,
  Palette,
  Paperclip,
  Play,
  Plus,
  Scale,
  Sparkles,
  Square,
  Swords,
  Telescope,
  TriangleAlert,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from "lucide-react";
import type { Chat, ChatMessage, PersonaId } from "@/lib/chat";
import {
  createChat,
  createMessage,
  deriveChatTitle,
  getPersona,
  PERSONAS,
} from "@/lib/chat";
import {
  ATTACHMENT_ACCEPT,
  MAX_ATTACHMENT_BYTES,
  MAX_VIDEO_ATTACHMENT_BYTES,
  attachmentKind,
  attachmentKindLabel,
  extractVideoPrompt,
  formatDuration,
  formatFileSize,
  isVideoMimeType,
  resolveAttachmentMime,
  type AttachmentKind,
} from "@/lib/attachments";
import { extractVideoFrames, type ExtractedFrame } from "@/lib/video-frames";
import { cn } from "@/lib/cn";
import { getModel, isModelId, type ModelId } from "@/lib/models";
import { usePro } from "@/lib/pro";
import { buildActiveSkillsContext, useSkills } from "@/lib/skills";
import { canUseFree, consumeUsage, usageLimitMessage, useDailyUsage } from "@/lib/usage";
import { userKeyHeaders } from "@/lib/user-keys";
import { ActiveSkillPills } from "./active-skill-pills";
import { BrandMark } from "./brand-icons";
import { Markdown } from "./markdown";
import { Modal } from "./modal";
import { ModelBadge, ModelSelector } from "./model-selector";
import { UnlimitedModal } from "./unlimited-modal";

type QuickActionMode =
  | "team"
  | "battle"
  | "image"
  | "video"
  | "voice"
  | "boardroom";

type ChatWorkspaceProps = {
  chats: Chat[];
  activeChatId: string | null;
  draft: string;
  persona: PersonaId;
  model: ModelId;
  onDraftChange: (value: string) => void;
  onPersonaChange: (persona: PersonaId) => void;
  onModelChange: (model: ModelId) => void;
  onSelectChat: (id: string | null) => void;
  onCreateChat: (chat: Chat) => void;
  onMutateChat: (id: string, updater: (chat: Chat) => Chat) => void;
  onNewChat: () => void;
  onOpenSidebar: () => void;
  onOpenMode: (mode: QuickActionMode) => void;
  onOpenSettings: () => void;
  onOpenPricing: () => void;
  onOpenSkills: () => void;
  onRecreateVideo: (prompt: string) => void;
};

const PERSONA_ICONS: Record<PersonaId, typeof Sparkles> = {
  general: Sparkles,
  engineer: Code2,
  business: Briefcase,
  research: Telescope,
};

type QuickStart = {
  icon: typeof Sparkles;
  title: string;
  description: string;
  prompt?: string;
  mode?: QuickActionMode | "media";
  badge?: string;
  glow?: boolean;
};

const QUICK_STARTS: QuickStart[] = [
  {
    icon: Users,
    title: "🤝 Run 4-Agent AI Team",
    description:
      "Give one goal; 4 agents plan, write, build a live webpage & design visuals.",
    mode: "team",
    badge: "NEW",
    glow: true,
  },
  {
    icon: Swords,
    title: "⚔️ Compare AI Models",
    description:
      "Test two AI models side-by-side on the same prompt and vote the best.",
    mode: "battle",
  },
  {
    icon: Scale,
    title: "⚖️ Convene an AI Boardroom",
    description:
      "A Visionary CEO and a Risk Analyst debate; a Strategist delivers the verdict.",
    mode: "boardroom",
    badge: "NEW",
    glow: true,
  },
  {
    icon: Palette,
    title: "🎨 Create Image, Video & Voice",
    description:
      "Generate HD visuals, short cinematic clips, or realistic voiceovers.",
    mode: "media",
  },
  {
    icon: Code2,
    title: "💻 Write & Debug Code",
    description: "Build a feature, explain an error, or review a snippet.",
    prompt:
      "Help me debug this. Here is what is happening and the relevant code:\n\n```\n// paste your code here\n```\n\n",
  },
];

async function writeToClipboard(text: string) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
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

type PendingAttachment = {
  name: string;
  mimeType: string;
  size: number;
  /** Poster image (or the image itself) used for the chip preview. */
  dataUrl: string;
  kind: AttachmentKind;
  duration?: number;
  frames?: ExtractedFrame[];
};

type SpeechResultLike = {
  0?: { transcript?: string };
  isFinal?: boolean;
};

type SpeechEventLike = {
  resultIndex: number;
  results: ArrayLike<SpeechResultLike>;
};

type SpeechErrorLike = {
  error?: string;
};

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechEventLike) => void) | null;
  onerror: ((event: SpeechErrorLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognition(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;

  const scope = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };

  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

function readFileAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Could not read that file."));
    };
    reader.onerror = () => reject(new Error("Could not read that file."));
    reader.readAsDataURL(file);
  });
}

function speechText(content: string) {
  return content
    .replace(/```[\s\S]*?```/g, " code block ")
    .replace(/\n{0,2}\*\*Sources\*\*[\s\S]*$/i, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[`*_>#|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function TypingDots() {
  return (
    <div className="flex items-center gap-1 py-1" aria-label="Assistant is thinking">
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

function AssistantMessage({
  content,
  model,
  persona,
  videoPrompt,
  onRecreateVideo,
}: {
  content: string;
  model?: ModelId;
  persona: PersonaId;
  videoPrompt?: string;
  onRecreateVideo?: (prompt: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [recreating, setRecreating] = useState(false);
  const personaLabel = getPersona(persona).label;

  async function copyMessage() {
    try {
      await writeToClipboard(content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Manual selection still works.
    }
  }

  async function recreate() {
    if (!videoPrompt || !onRecreateVideo || recreating) return;

    setRecreating(true);

    try {
      await writeToClipboard(videoPrompt);
      onRecreateVideo(videoPrompt);
    } catch {
      // Still switch studios even if the clipboard is blocked.
      onRecreateVideo(videoPrompt);
    } finally {
      setRecreating(false);
    }
  }

  function toggleSpeak() {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;

    const synth = window.speechSynthesis;

    if (speaking) {
      synth.cancel();
      setSpeaking(false);
      return;
    }

    const text = speechText(content);
    if (!text) return;

    synth.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = navigator.language || "en-US";
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);

    synth.speak(utterance);
    setSpeaking(true);
  }

  return (
    <div className="group flex gap-3">
      <BrandMark className="mt-0.5 size-8 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 pb-1">
          <span className="text-[12.5px] font-semibold text-zinc-900 dark:text-zinc-100">
            OmniMind
          </span>
          <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
            {personaLabel}
          </span>
          {model ? <ModelBadge model={model} /> : null}
          <div className="ml-auto flex items-center gap-0.5">
            <button
              aria-label={speaking ? "Stop reading aloud" : "Read response aloud"}
              aria-pressed={speaking}
              className={cn(
                "flex size-7 items-center justify-center rounded-md text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-900 focus:opacity-100 dark:text-zinc-500 dark:hover:bg-white/[0.07] dark:hover:text-white",
                speaking
                  ? "opacity-100 text-indigo-500 dark:text-indigo-400"
                  : "opacity-60 hover:opacity-100",
              )}
              onClick={toggleSpeak}
              title={speaking ? "Stop reading aloud" : "Read aloud"}
              type="button"
            >
              {speaking ? (
                <VolumeX className="size-3.5" strokeWidth={1.9} />
              ) : (
                <Volume2 className="size-3.5" strokeWidth={1.9} />
              )}
            </button>
            <button
              aria-label="Copy response"
              className="flex size-7 items-center justify-center rounded-md text-zinc-400 opacity-0 transition hover:bg-zinc-100 hover:text-zinc-900 group-hover:opacity-100 focus:opacity-100 dark:text-zinc-500 dark:hover:bg-white/[0.07] dark:hover:text-white"
              onClick={copyMessage}
              title={copied ? "Copied" : "Copy response"}
              type="button"
            >
              {copied ? (
                <Check className="size-3.5 text-emerald-500" strokeWidth={2.4} />
              ) : (
                <Copy className="size-3.5" strokeWidth={1.9} />
              )}
            </button>
          </div>
        </div>
        <Markdown content={content} />

        {videoPrompt ? (
          <div className="mt-2.5 rounded-xl border border-violet-200/80 bg-gradient-to-r from-violet-50/80 via-white to-cyan-50/60 p-2.5 dark:border-violet-400/25 dark:from-violet-400/[0.08] dark:via-white/[0.02] dark:to-cyan-400/[0.05]">
            <div className="flex items-center gap-1.5">
              <Clapperboard
                className="size-3.5 shrink-0 text-violet-500 dark:text-violet-300"
                strokeWidth={2}
              />
              <span className="text-[11px] font-semibold text-violet-700 dark:text-violet-200">
                Recreation prompt ready
              </span>
            </div>
            <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-zinc-600 dark:text-zinc-300">
              {videoPrompt}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <button
                className="flex h-7 items-center gap-1.5 rounded-lg bg-zinc-950 px-2.5 text-[11.5px] font-semibold text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
                disabled={recreating}
                onClick={() => void recreate()}
                type="button"
              >
                {recreating ? (
                  <Loader2 className="size-3 animate-spin" strokeWidth={2.2} />
                ) : (
                  <Film className="size-3.5" strokeWidth={2} />
                )}
                🎬 Recreate in Video Studio
              </button>
              <span className="text-[10.5px] text-zinc-500 dark:text-zinc-400">
                Copies the prompt and opens Video Studio
              </span>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function StreamingMessage({
  content,
  model,
  persona,
}: {
  content: string;
  model: ModelId;
  persona: PersonaId;
}) {
  return (
    <div className="flex gap-3">
      <BrandMark className="mt-0.5 size-8 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 pb-1">
          <span className="text-[12.5px] font-semibold text-zinc-900 dark:text-zinc-100">
            OmniMind
          </span>
          <ModelBadge model={model} />
          <span className="flex items-center gap-1.5 text-[11px] text-zinc-400 dark:text-zinc-500">
            <Loader2 className="size-3 animate-spin" strokeWidth={2} />
            {getPersona(persona).shortLabel}
          </span>
        </div>
        {content ? (
          <Markdown
            content={content.replace(/```video-prompt[\s\S]*$/i, "").trimEnd()}
          />
        ) : (
          <TypingDots />
        )}
        <span className="mt-2 block h-4 w-1.5 animate-pulse rounded-full bg-indigo-500/80" />
      </div>
    </div>
  );
}

const MEDIA_STUDIOS = [
  {
    mode: "image",
    emoji: "🖼️",
    title: "Image Studio",
    description: "HD images, reference edits, and four style presets.",
  },
  {
    mode: "video",
    emoji: "🎬",
    title: "Video Studio",
    description: "5–10 second cinematic clips with 2026 models and local ambience.",
  },
  {
    mode: "voice",
    emoji: "🎙️",
    title: "Voice Studio",
    description: "Realistic voiceovers and instant voice cloning.",
  },
] as const;

function Welcome({
  onPick,
  onOpenMode,
}: {
  onPick: (prompt: string) => void;
  onOpenMode: (mode: QuickActionMode) => void;
}) {
  const [mediaOpen, setMediaOpen] = useState(false);

  return (
    <div className="mx-auto max-w-2xl pt-2 sm:pt-6">
      <div className="animate-fade-up">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200/80 bg-white/70 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.11em] text-zinc-500 shadow-sm backdrop-blur dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-400">
          <span className="size-1.5 rounded-full bg-gradient-to-r from-indigo-500 to-fuchsia-500" />
          All-in-One AI Workspace
        </div>
        <h2 className="mt-4 text-[28px] font-semibold leading-[1.08] tracking-[-0.045em] text-zinc-950 sm:text-[34px] dark:text-white">
          What can I help you with?
        </h2>
        <p className="mt-2.5 max-w-lg text-[14px] leading-relaxed text-zinc-500 dark:text-zinc-400">
          Ask anything, paste code, or start with a quick action. Choose a
          persona below to change how the assistant thinks.
        </p>
      </div>

      <div className="mt-6 grid gap-2.5 sm:grid-cols-2">
        {QUICK_STARTS.map((card, index) => (
          <button
            className={cn(
              "animate-fade-up group flex items-start gap-3 rounded-2xl border border-zinc-200/80 bg-white/70 p-3.5 text-left shadow-sm backdrop-blur transition hover:-translate-y-0.5 hover:border-indigo-300/80 hover:shadow-[0_16px_36px_-24px_rgba(79,70,229,0.55)] dark:border-white/[0.08] dark:bg-white/[0.025] dark:hover:border-indigo-400/35",
              card.glow &&
                "border-indigo-300/80 bg-gradient-to-br from-indigo-50/70 via-white/70 to-fuchsia-50/50 shadow-[0_0_0_1px_rgba(99,102,241,0.14),0_18px_40px_-26px_rgba(99,102,241,0.7)] hover:border-indigo-400/80 dark:border-indigo-400/35 dark:from-indigo-400/[0.08] dark:via-white/[0.025] dark:to-fuchsia-400/[0.05] dark:shadow-[0_0_0_1px_rgba(129,140,248,0.2),0_18px_40px_-26px_rgba(79,70,229,0.6)] dark:hover:border-indigo-400/50",
            )}
            key={card.title}
            onClick={() => {
              if (card.mode === "media") {
                setMediaOpen(true);
                return;
              }

              if (card.mode) {
                onOpenMode(card.mode);
                return;
              }

              if (card.prompt) onPick(card.prompt);
            }}
            style={{ animationDelay: `${100 + index * 60}ms` }}
            type="button"
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-zinc-200/80 bg-zinc-50 text-indigo-500 transition group-hover:border-indigo-200 group-hover:bg-indigo-50 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-indigo-400 dark:group-hover:border-indigo-400/25 dark:group-hover:bg-indigo-400/10">
              <card.icon className="size-4" strokeWidth={1.9} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-start gap-1.5">
                <span className="block text-[13.5px] font-semibold tracking-[-0.01em] text-zinc-900 dark:text-zinc-100">
                  {card.title}
                </span>
                {card.badge ? (
                  <span className="mt-0.5 shrink-0 rounded-full border border-indigo-200/80 bg-white/80 px-1.5 py-0.5 text-[8.5px] font-bold uppercase tracking-[0.09em] text-indigo-600 shadow-sm dark:border-indigo-400/30 dark:bg-indigo-400/10 dark:text-indigo-300">
                    {card.badge}
                  </span>
                ) : null}
              </span>
              <span className="mt-0.5 block text-[12px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                {card.description}
              </span>
            </span>
            <ArrowUpRight
              className="mt-0.5 size-4 shrink-0 text-zinc-300 transition group-hover:text-indigo-500 dark:text-zinc-600 dark:group-hover:text-indigo-400"
              strokeWidth={1.9}
            />
          </button>
        ))}
      </div>

      <Modal
        description="Pick a studio to start. You can switch anytime from the sidebar."
        onClose={() => setMediaOpen(false)}
        open={mediaOpen}
        title="Create with AI"
      >
        <div className="flex flex-col gap-2">
          {MEDIA_STUDIOS.map((studio) => (
            <button
              className="group flex items-center gap-3 rounded-xl border border-zinc-200/80 bg-white px-3.5 py-3 text-left transition hover:border-indigo-300/80 hover:bg-indigo-50/40 dark:border-white/[0.08] dark:bg-white/[0.03] dark:hover:border-indigo-400/35 dark:hover:bg-indigo-400/[0.06]"
              key={studio.mode}
              onClick={() => {
                setMediaOpen(false);
                onOpenMode(studio.mode);
              }}
              type="button"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-zinc-200/80 bg-zinc-50 text-[16px] dark:border-white/[0.08] dark:bg-white/[0.04]">
                {studio.emoji}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-semibold text-zinc-900 dark:text-zinc-100">
                  {studio.title}
                </span>
                <span className="mt-0.5 block text-[11.5px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                  {studio.description}
                </span>
              </span>
              <ArrowUpRight
                className="size-4 shrink-0 text-zinc-300 transition group-hover:text-indigo-500 dark:text-zinc-600 dark:group-hover:text-indigo-400"
                strokeWidth={1.9}
              />
            </button>
          ))}
        </div>
      </Modal>
    </div>
  );
}

export function ChatWorkspace({
  chats,
  activeChatId,
  draft,
  persona,
  model,
  onDraftChange,
  onPersonaChange,
  onModelChange,
  onSelectChat,
  onCreateChat,
  onMutateChat,
  onNewChat,
  onOpenSidebar,
  onOpenMode,
  onOpenSettings,
  onOpenPricing,
  onOpenSkills,
  onRecreateVideo,
}: ChatWorkspaceProps) {
  const usage = useDailyUsage();
  const pro = usePro();
  const skills = useSkills();
  const chatLimitReached = !usage.unlimited && usage.remaining.chat <= 0;
  const [streaming, setStreaming] = useState<{
    chatId: string;
    text: string;
    model: ModelId;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attachment, setAttachment] = useState<PendingAttachment | null>(null);
  const [webSearch, setWebSearch] = useState(false);
  const [listening, setListening] = useState(false);
  const [unlimitedOpen, setUnlimitedOpen] = useState(false);
  const [enhancing, setEnhancing] = useState(false);
  const [enhanced, setEnhanced] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const draftRef = useRef(draft);
  const scrollRef = useRef<HTMLDivElement>(null);
  const autoScrollRef = useRef(true);
  const lastChatIdRef = useRef(activeChatId);
  const abortRef = useRef<AbortController | null>(null);
  const enhanceTimerRef = useRef(0);

  const activeChat = chats.find((chat) => chat.id === activeChatId) ?? null;
  const isStreamingHere = Boolean(
    streaming && activeChat && streaming.chatId === activeChat.id,
  );

  useLayoutEffect(() => {
    const element = textareaRef.current;
    if (!element) return;

    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, 220)}px`;
  }, [draft]);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  useEffect(() => {
    if (lastChatIdRef.current !== activeChatId) {
      lastChatIdRef.current = activeChatId;
      autoScrollRef.current = true;
    }

    if (!autoScrollRef.current) return;

    const element = scrollRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [activeChatId, activeChat?.messages.length, streaming?.text]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      recognitionRef.current?.abort();
      window.clearTimeout(enhanceTimerRef.current);
      window.speechSynthesis?.cancel();
    };
  }, []);

  function handleScroll() {
    const element = scrollRef.current;
    if (!element) return;

    autoScrollRef.current =
      element.scrollHeight - element.scrollTop - element.clientHeight < 120;
  }

  function pickPrompt(prompt: string) {
    onDraftChange(prompt);
    window.requestAnimationFrame(() => textareaRef.current?.focus());
  }

  async function enhancePrompt() {
    const text = draft.trim();

    if (!text || enhancing || streaming) return;

    if (text.length < 3) {
      setError("Type a few more words, then let the enhancer upgrade the idea.");
      return;
    }

    setEnhancing(true);
    setEnhanced(false);
    setError(null);
    window.clearTimeout(enhanceTimerRef.current);

    try {
      const response = await fetch("/api/prompt/enhance", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...userKeyHeaders(),
        },
        body: JSON.stringify({ text, model }),
      });
      const payload = (await response.json().catch(() => null)) as
        | { text?: unknown; error?: unknown }
        | null;

      if (!response.ok) {
        throw new Error(
          typeof payload?.error === "string"
            ? payload.error
            : "The enhancer could not rewrite that idea. Try again in a moment.",
        );
      }

      const upgraded =
        typeof payload?.text === "string" ? payload.text.trim() : "";

      if (!upgraded) {
        throw new Error("The enhancer returned an empty prompt. Try again.");
      }

      onDraftChange(upgraded);
      setEnhanced(true);
      enhanceTimerRef.current = window.setTimeout(() => setEnhanced(false), 2600);
      window.requestAnimationFrame(() => textareaRef.current?.focus());
    } catch (caught) {
      setError(
        caught instanceof TypeError
          ? "Could not reach the enhancer. Check your connection and try again."
          : caught instanceof Error
            ? caught.message
            : "The enhancer failed. Your text is unchanged — try again.",
      );
    } finally {
      setEnhancing(false);
    }
  }

  function stopStreaming() {
    abortRef.current?.abort();
  }

  async function handleFiles(fileList: FileList | null) {
    const file = fileList?.[0];
    if (!file) return;

    const mimeType = resolveAttachmentMime(file.name, file.type);

    if (!mimeType) {
      setError(
        "Attach a PNG, JPG, WEBP image, an MP4, WEBM or MOV video, a PDF, or a text document.",
      );
      return;
    }

    const kind = attachmentKind(mimeType);
    const limit = kind === "video" ? MAX_VIDEO_ATTACHMENT_BYTES : MAX_ATTACHMENT_BYTES;
    const isVideo = isVideoMimeType(mimeType);

    if (file.size > limit) {
      setError(
        isVideo
          ? `That video is too large. Attach a clip smaller than ${formatFileSize(limit)} — only keyframes are uploaded.`
          : `That file is too large. Attach a file smaller than ${formatFileSize(limit)}.`,
      );
      return;
    }

    if (file.size === 0) {
      setError("That file is empty.");
      return;
    }

    if (!kind) {
      setError("That file type is not supported.");
      return;
    }

    try {
      if (isVideo) {
        // Raw video stays on-device: extract a handful of JPEG keyframes.
        setError(null);

        const extraction = await extractVideoFrames(file, {
          count: 5,
          maxEdge: 768,
        });

        setAttachment({
          name: file.name || "video",
          mimeType,
          size: file.size,
          kind,
          dataUrl: extraction.frames[0].dataUrl,
          duration: extraction.duration,
          frames: extraction.frames,
        });
        return;
      }

      const dataUrl = await readFileAsDataUrl(file);

      setAttachment({
        name: file.name || "attachment",
        mimeType,
        size: file.size,
        dataUrl,
        kind,
      });
      setError(null);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not read that file. Please try another.",
      );
    }
  }

  function removeAttachment() {
    setAttachment(null);

    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function stopListening() {
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    setListening(false);
  }

  function toggleListening() {
    if (listening) {
      stopListening();
      return;
    }

    const Recognition = getSpeechRecognition();

    if (!Recognition) {
      setError(
        "Voice input is not supported in this browser. Try Chrome or Edge, or type instead.",
      );
      return;
    }

    const recognition = new Recognition();
    const base = draftRef.current;
    const prefix = base && !/\s$/.test(base) ? `${base} ` : base;
    let spoken = "";

    recognition.lang = navigator.language || "en-US";
    recognition.continuous = false;
    recognition.interimResults = true;

    recognition.onresult = (event) => {
      let interim = "";

      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        const transcript = result?.[0]?.transcript ?? "";

        if (result?.isFinal) spoken += transcript;
        else interim += transcript;
      }

      onDraftChange(`${prefix}${spoken}${interim}`);
    };

    recognition.onerror = (event) => {
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        setError(
          "Microphone access was blocked. Allow it in your browser and try again.",
        );
      } else if (event.error !== "aborted" && event.error !== "no-speech") {
        setError("Voice input stopped unexpectedly. Please try again.");
      }

      recognitionRef.current = null;
      setListening(false);
    };

    recognition.onend = () => {
      recognitionRef.current = null;
      setListening(false);
    };

    recognitionRef.current = recognition;

    try {
      recognition.start();
      setListening(true);
      setError(null);
    } catch {
      recognitionRef.current = null;
      setError("Could not start voice input. Please try again.");
    }
  }

  async function sendMessage() {
    const text =
      draft.trim() ||
      (attachment
        ? attachment.kind === "video"
          ? "Please analyze this video and tell me what happens."
          : "Please analyze the attached file."
        : "");

    if (!text || streaming) return;

    if (!canUseFree("chat")) {
      setError(usageLimitMessage("chat"));
      return;
    }

    const outgoing = attachment;

    setError(null);
    setAttachment(null);
    onDraftChange("");
    autoScrollRef.current = true;

    const userMessage = createMessage("user", text, undefined, outgoing?.name);
    let chatId: string;
    let history: ChatMessage[];

    if (activeChat) {
      chatId = activeChat.id;
      history = [...activeChat.messages, userMessage];

      onMutateChat(chatId, (chat) => ({
        ...chat,
        messages: [...chat.messages, userMessage],
        updatedAt: Date.now(),
      }));
    } else {
      const chat = createChat({ persona, title: deriveChatTitle(text) });
      chatId = chat.id;
      history = [userMessage];

      onCreateChat({ ...chat, messages: history });
      onSelectChat(chatId);
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setStreaming({ chatId, text: "", model });

    const skillsContext = await buildActiveSkillsContext(skills, text).catch(
      () => "",
    );

    let servedModel: ModelId = model;
    let full = "";

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...userKeyHeaders(),
        },
        body: JSON.stringify({
          persona,
          model,
          webSearch,
          messages: history.map(({ role, content }) => ({ role, content })),
          ...(skillsContext ? { skills: skillsContext } : {}),
          ...(outgoing
            ? {
                attachment: {
                  name: outgoing.name,
                  mimeType: outgoing.mimeType,
                  dataUrl: outgoing.dataUrl,
                  ...(outgoing.frames
                    ? {
                        frames: outgoing.frames.map((frame) => ({
                          mimeType: "image/jpeg",
                          dataUrl: frame.dataUrl,
                        })),
                      }
                    : {}),
                  ...(outgoing.duration
                    ? { duration: outgoing.duration }
                    : {}),
                },
              }
            : {}),
        }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        let message = "The assistant could not respond. Please try again.";

        try {
          const payload = (await response.json()) as { error?: unknown };
          if (typeof payload.error === "string") message = payload.error;
        } catch {
          // Keep the fallback message.
        }

        throw new Error(message);
      }

      consumeUsage("chat");

      const served = response.headers.get("X-OmniMind-Model");
      if (isModelId(served)) servedModel = served;

      const reader = response.body.getReader();
      const decoder = new TextDecoder();

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        full += decoder.decode(value, { stream: true });
        setStreaming({ chatId, text: full, model: servedModel });
      }

      full += decoder.decode();

      const finalText = full.trim();
      const parsed =
        outgoing?.kind === "video"
          ? extractVideoPrompt(finalText)
          : { content: finalText, prompt: "" };

      if (parsed.content) {
        const assistantMessage = createMessage(
          "assistant",
          parsed.content,
          servedModel,
          undefined,
          parsed.prompt || undefined,
        );
        onMutateChat(chatId, (chat) => ({
          ...chat,
          messages: [...chat.messages, assistantMessage],
          updatedAt: Date.now(),
        }));
      }
    } catch (caught) {
      const aborted = controller.signal.aborted;
      const partial = full.trim();

      if (partial) {
        const assistantMessage = createMessage("assistant", partial, servedModel);
        onMutateChat(chatId, (chat) => ({
          ...chat,
          messages: [...chat.messages, assistantMessage],
          updatedAt: Date.now(),
        }));
      }

      if (!aborted) {
        setError(
          caught instanceof TypeError
            ? "Could not reach the server. Check your connection and try again."
            : caught instanceof Error
              ? caught.message
              : "Something went wrong. Please try again.",
        );
      }
    } finally {
      abortRef.current = null;
      setStreaming(null);
    }
  }

  const messages = activeChat?.messages ?? [];
  const showWelcome = messages.length === 0 && !isStreamingHere;

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#f7f7f4] dark:bg-[#08090b]">
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-zinc-200/70 bg-[#f7f7f4]/85 px-3 backdrop-blur-xl sm:px-5 dark:border-white/[0.07] dark:bg-[#08090b]/85">
        <div className="flex min-w-0 items-center gap-2">
          <button
            aria-label="Open navigation"
            className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-zinc-200/80 bg-white/70 text-zinc-500 transition hover:text-zinc-900 lg:hidden dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-400 dark:hover:text-white"
            onClick={onOpenSidebar}
            type="button"
          >
            <Menu className="size-4" strokeWidth={1.9} />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-[14px] font-semibold tracking-[-0.02em] text-zinc-900 dark:text-zinc-100">
                {activeChat?.title ?? "AI Assistant"}
              </h1>
              <span className="hidden shrink-0 rounded-full border border-zinc-200/80 bg-white/70 px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-zinc-500 sm:inline dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-400">
                {getPersona(persona).shortLabel}
              </span>
            </div>
            <p className="hidden text-[11px] text-zinc-500 sm:block dark:text-zinc-400">
              General problem-solving chat
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {pro.active ? (
            <button
              className="group flex h-9 items-center gap-1.5 rounded-lg border border-amber-300/70 bg-gradient-to-r from-amber-50 via-white to-yellow-50 px-2.5 text-[12px] font-semibold text-amber-700 shadow-[0_0_16px_-8px_rgba(251,191,36,0.9)] transition hover:border-amber-400/80 dark:border-amber-400/30 dark:from-amber-400/[0.14] dark:via-white/[0.02] dark:to-yellow-400/[0.1] dark:text-amber-200 dark:hover:border-amber-400/50"
              onClick={onOpenPricing}
              title="OmniMind Pro is active — lifetime access"
              type="button"
            >
              <Crown className="size-3.5 shrink-0" strokeWidth={2.2} />
              <span className="hidden sm:inline">PRO</span>
            </button>
          ) : (
            <button
              className={cn(
                "group flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-semibold transition",
                usage.unlimited
                  ? "border-emerald-200/80 bg-emerald-50/70 text-emerald-700 hover:border-emerald-300 dark:border-emerald-400/20 dark:bg-emerald-400/[0.08] dark:text-emerald-300 dark:hover:border-emerald-400/35"
                  : "border-indigo-200/80 bg-gradient-to-r from-indigo-50 via-white to-cyan-50/60 text-indigo-700 hover:border-indigo-300 hover:from-indigo-100 hover:to-cyan-50 dark:border-indigo-400/25 dark:from-indigo-400/[0.1] dark:via-white/[0.02] dark:to-cyan-400/[0.07] dark:text-indigo-200 dark:hover:border-indigo-400/40",
              )}
              onClick={() => setUnlimitedOpen(true)}
              title={
                usage.unlimited
                  ? "Unlimited mode is active — manage your free API keys"
                  : "Add a free Gemini or Groq API key for unlimited usage"
              }
              type="button"
            >
              {usage.unlimited ? (
                <Zap className="size-3.5 shrink-0" strokeWidth={2.1} />
              ) : (
                <KeyRound className="size-3.5 shrink-0" strokeWidth={2.1} />
              )}
              <span className="hidden sm:inline">
                {usage.unlimited ? "Unlimited Mode" : "Add Free Key"}
              </span>
            </button>
          )}
          <span className="hidden items-center gap-1.5 rounded-full border border-zinc-200/70 bg-white/70 px-2.5 py-1.5 text-[11px] font-medium text-zinc-500 shadow-sm md:flex dark:border-white/[0.07] dark:bg-white/[0.03] dark:text-zinc-400">
            <span className="relative flex size-1.5">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-60" />
              <span className="relative inline-flex size-1.5 rounded-full bg-emerald-500" />
            </span>
            {getModel(model).shortLabel}
          </span>
          <button
            aria-label="New chat"
            className="flex h-9 items-center gap-1.5 rounded-lg border border-zinc-200/80 bg-white/70 px-2.5 text-[12px] font-semibold text-zinc-600 transition hover:border-zinc-300 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:border-white/[0.16] dark:hover:text-white"
            onClick={onNewChat}
            title="New chat (Ctrl+K)"
            type="button"
          >
            <Plus className="size-3.5" strokeWidth={2.4} />
            <span className="hidden sm:inline">New chat</span>
          </button>
        </div>
      </header>

      <div
        className="min-h-0 flex-1 overflow-y-auto"
        onScroll={handleScroll}
        ref={scrollRef}
      >
        <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">
          {showWelcome ? (
            <Welcome onOpenMode={onOpenMode} onPick={pickPrompt} />
          ) : (
            <div className="space-y-7">
              {messages.map((message) =>
                message.role === "user" ? (
                  <div className="flex justify-end" key={message.id}>
                    <div className="max-w-[88%] rounded-2xl rounded-tr-md bg-zinc-950 px-4 py-2.5 text-[14px] leading-relaxed text-white shadow-sm dark:bg-white dark:text-zinc-950">
                      {message.attachmentName ? (
                        <span className="mb-1.5 inline-flex max-w-full items-center gap-1 rounded-md bg-white/10 px-1.5 py-0.5 text-[10.5px] font-medium text-white/80 dark:bg-zinc-950/10 dark:text-zinc-600">
                          <Paperclip className="size-3 shrink-0" strokeWidth={2} />
                          <span className="truncate">{message.attachmentName}</span>
                        </span>
                      ) : null}
                      <div className="whitespace-pre-wrap">{message.content}</div>
                    </div>
                  </div>
                ) : (
                  <AssistantMessage
                    content={message.content}
                    key={message.id}
                    model={message.model}
                    onRecreateVideo={onRecreateVideo}
                    persona={activeChat?.persona ?? persona}
                    videoPrompt={message.videoPrompt}
                  />
                ),
              )}

              {isStreamingHere ? (
                <StreamingMessage
                  content={streaming?.text ?? ""}
                  model={streaming?.model ?? model}
                  persona={activeChat?.persona ?? persona}
                />
              ) : null}
            </div>
          )}
        </div>
      </div>

      <div className="shrink-0 border-t border-zinc-200/70 bg-[#f7f7f4]/85 px-3 pb-3 pt-2.5 backdrop-blur-xl sm:px-6 dark:border-white/[0.07] dark:bg-[#08090b]/85">
        <div className="mx-auto w-full max-w-3xl">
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
                <span className="font-semibold">Free chats used up for today.</span>{" "}
                Add your own API key for unlimited chats, or check the Pro plan.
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

          <div className="no-scrollbar -mx-1 mb-2 flex gap-1.5 overflow-x-auto px-1 pb-0.5">
            {PERSONAS.map((option) => {
              const Icon = PERSONA_ICONS[option.id];
              const active = option.id === persona;

              return (
                <button
                  aria-pressed={active}
                  className={cn(
                    "flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-medium transition",
                    active
                      ? "border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-400/30 dark:bg-indigo-400/10 dark:text-indigo-300"
                      : "border-zinc-200/80 bg-white/60 text-zinc-500 hover:border-zinc-300 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-400 dark:hover:border-white/[0.16] dark:hover:text-white",
                  )}
                  disabled={Boolean(streaming)}
                  key={option.id}
                  onClick={() => onPersonaChange(option.id)}
                  title={option.description}
                  type="button"
                >
                  <Icon className="size-3.5" strokeWidth={1.9} />
                  {option.label}
                </button>
              );
            })}
          </div>

          <div className="mb-2 flex min-w-0 items-center justify-between gap-2 px-1">
            <span className="hidden shrink-0 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-zinc-400 sm:block dark:text-zinc-500">
              AI model
            </span>
            <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
              <button
                aria-label="Toggle live web search"
                aria-pressed={webSearch}
                className={cn(
                  "flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-2 text-[11.5px] font-semibold shadow-sm backdrop-blur transition disabled:cursor-not-allowed disabled:opacity-50",
                  webSearch
                    ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-400/10 dark:text-emerald-300"
                    : "border-zinc-200/80 bg-white/70 text-zinc-500 hover:border-zinc-300 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-white/[0.035] dark:text-zinc-400 dark:hover:border-white/[0.16] dark:hover:text-white",
                )}
                disabled={Boolean(streaming)}
                onClick={() => setWebSearch((value) => !value)}
                title="Search the live web with Gemini and show sources"
                type="button"
              >
                <Globe className="size-3.5" strokeWidth={1.9} />
                <span className="hidden sm:inline">Web Search</span>
              </button>
              <ModelSelector
                className="min-w-0"
                disabled={Boolean(streaming)}
                onChange={onModelChange}
                onConfigureCustom={onOpenSettings}
                value={model}
              />
            </div>
          </div>

          <ActiveSkillPills className="mb-2 px-1" onOpen={onOpenSkills} />

          <div className="rounded-2xl border border-zinc-200/80 bg-white p-2 shadow-[0_10px_30px_-20px_rgba(16,24,40,0.35)] transition focus-within:border-indigo-300 focus-within:ring-2 focus-within:ring-indigo-500/10 dark:border-white/[0.1] dark:bg-[#0d0e12] dark:focus-within:border-indigo-400/35">
            <input
              accept={ATTACHMENT_ACCEPT}
              className="hidden"
              onChange={(event) => {
                void handleFiles(event.target.files);
                event.target.value = "";
              }}
              ref={fileInputRef}
              type="file"
            />

            {attachment ? (
              <div className="mx-1 mb-1 flex items-center gap-2 rounded-xl border border-zinc-200/80 bg-zinc-50/80 p-1.5 pr-2 dark:border-white/[0.08] dark:bg-white/[0.03]">
                {attachment.kind === "image" || attachment.kind === "video" ? (
                  <span className="relative shrink-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      alt=""
                      className="size-10 rounded-lg border border-zinc-200/80 object-cover dark:border-white/[0.08]"
                      src={attachment.dataUrl}
                    />
                    {attachment.kind === "video" ? (
                      <span className="absolute inset-0 flex items-center justify-center rounded-lg bg-zinc-950/35">
                        <Play
                          className="size-3.5 fill-white text-white"
                          strokeWidth={0}
                        />
                      </span>
                    ) : null}
                  </span>
                ) : (
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-zinc-200/80 bg-white text-indigo-500 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-indigo-400">
                    <FileText className="size-4" strokeWidth={1.9} />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12px] font-semibold text-zinc-700 dark:text-zinc-200">
                    {attachment.name}
                  </p>
                  <p className="text-[10.5px] text-zinc-400 dark:text-zinc-500">
                    {attachment.kind === "video" ? (
                      <>
                        Video
                        {attachment.duration
                          ? ` · ${formatDuration(attachment.duration)}`
                          : ""}
                        {attachment.frames
                          ? ` · ${attachment.frames.length} keyframes`
                          : ""}{" "}
                        · {formatFileSize(attachment.size)}
                      </>
                    ) : (
                      <>
                        {attachmentKindLabel(attachment.kind)} ·{" "}
                        {formatFileSize(attachment.size)}
                      </>
                    )}
                  </p>
                </div>
                <button
                  aria-label="Remove attachment"
                  className="flex size-7 shrink-0 items-center justify-center rounded-md text-zinc-400 transition hover:bg-zinc-200/70 hover:text-zinc-700 dark:hover:bg-white/[0.08] dark:hover:text-white"
                  onClick={removeAttachment}
                  type="button"
                >
                  <X className="size-3.5" strokeWidth={2} />
                </button>
              </div>
            ) : null}

            <textarea
              aria-label="Message the assistant"
              className="block max-h-[220px] min-h-[44px] w-full resize-none bg-transparent px-2 py-2 text-[14.5px] leading-relaxed text-zinc-800 outline-none placeholder:text-zinc-400 dark:text-zinc-100 dark:placeholder:text-zinc-500"
              onChange={(event) => onDraftChange(event.target.value)}
              onKeyDown={(event) => {
                if (
                  event.key === "Enter" &&
                  !event.shiftKey &&
                  !event.nativeEvent.isComposing
                ) {
                  event.preventDefault();
                  void sendMessage();
                }
              }}
              placeholder="Ask anything, paste code, or describe a problem..."
              ref={textareaRef}
              rows={1}
              value={draft}
            />

            <div className="flex items-center justify-between gap-2 px-1 pt-0.5">
              <div className="flex items-center gap-0.5">
                <button
                  aria-label="Attach a file"
                  className="flex size-8 items-center justify-center rounded-lg border border-transparent text-zinc-500 transition hover:border-zinc-200 hover:bg-zinc-100 hover:text-zinc-900 disabled:cursor-not-allowed disabled:opacity-40 dark:text-zinc-400 dark:hover:border-white/[0.09] dark:hover:bg-white/[0.06] dark:hover:text-white"
                  disabled={Boolean(streaming)}
                  onClick={() => fileInputRef.current?.click()}
                  title="Attach an image, video, PDF, or text file"
                  type="button"
                >
                  <Paperclip className="size-4" strokeWidth={1.9} />
                </button>

                <button
                  aria-label={listening ? "Stop voice input" : "Start voice input"}
                  aria-pressed={listening}
                  className={cn(
                    "relative flex size-8 items-center justify-center rounded-lg border transition disabled:cursor-not-allowed disabled:opacity-40",
                    listening
                      ? "border-red-200 bg-red-50 text-red-600 dark:border-red-400/30 dark:bg-red-400/10 dark:text-red-300"
                      : "border-transparent text-zinc-500 hover:border-zinc-200 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:border-white/[0.09] dark:hover:bg-white/[0.06] dark:hover:text-white",
                  )}
                  disabled={Boolean(streaming)}
                  onClick={toggleListening}
                  title={listening ? "Stop voice input" : "Speak your message"}
                  type="button"
                >
                  {listening ? (
                    <span className="pointer-events-none absolute inset-0 animate-ping rounded-lg border border-red-400/50" />
                  ) : null}
                  {listening ? (
                    <MicOff className="size-4" strokeWidth={1.9} />
                  ) : (
                    <Mic className="size-4" strokeWidth={1.9} />
                  )}
                </button>

                <button
                  aria-label="Enhance prompt with AI"
                  className={cn(
                    "relative isolate ml-0.5 flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-50",
                    draft.trim()
                      ? "border-indigo-200/90 bg-gradient-to-r from-indigo-50 via-white to-fuchsia-50 text-indigo-600 shadow-[0_0_0_1px_rgba(99,102,241,0.08),0_8px_20px_-10px_rgba(99,102,241,0.75)] hover:border-indigo-300 dark:border-indigo-400/30 dark:from-indigo-400/10 dark:via-white/[0.02] dark:to-fuchsia-400/[0.08] dark:text-indigo-300 dark:hover:border-indigo-400/45"
                      : "border-zinc-200/80 bg-white/70 text-zinc-400 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-500",
                  )}
                  disabled={!draft.trim() || Boolean(streaming) || enhancing}
                  onClick={() => void enhancePrompt()}
                  title="Rewrite your rough idea into a structured expert prompt"
                  type="button"
                >
                  {draft.trim() && !enhancing ? (
                    <span className="pointer-events-none absolute -inset-px -z-10 rounded-full bg-gradient-to-r from-indigo-400/30 via-fuchsia-400/20 to-indigo-400/30 blur-md" />
                  ) : null}
                  {enhancing ? (
                    <Loader2 className="size-3.5 animate-spin" strokeWidth={2.2} />
                  ) : (
                    <Sparkles className="size-3.5" strokeWidth={2} />
                  )}
                  <span className="hidden sm:inline">
                    {enhancing ? "Enhancing" : "Enhance"}
                  </span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                {enhanced ? (
                  <span className="animate-fade-up flex items-center gap-1 rounded-full border border-emerald-200/80 bg-emerald-50 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-600 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300">
                    <Check className="size-3" strokeWidth={2.6} />
                    Prompt upgraded!
                  </span>
                ) : (
                  <p className="hidden text-[10.5px] text-zinc-400 lg:block dark:text-zinc-500">
                    Enter to send · Shift+Enter for a new line
                  </p>
                )}

                {streaming ? (
                  <button
                    className="flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200/80 bg-white px-2.5 text-[11.5px] font-semibold text-zinc-600 transition hover:border-zinc-300 hover:text-zinc-900 dark:border-white/[0.09] dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:border-white/[0.16] dark:hover:text-white"
                    onClick={stopStreaming}
                    type="button"
                  >
                    <Square className="size-3 fill-current" strokeWidth={2} />
                    Stop
                  </button>
                ) : null}

                <button
                  aria-label="Send message"
                  className="flex size-9 items-center justify-center rounded-full bg-zinc-950 text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
                  disabled={(!draft.trim() && !attachment) || Boolean(streaming)}
                  onClick={() => void sendMessage()}
                  title="Send message"
                  type="button"
                >
                  <ArrowUp className="size-4" strokeWidth={2.4} />
                </button>
              </div>
            </div>
          </div>

          <p className="mt-2 text-center text-[10.5px] text-zinc-400 dark:text-zinc-500">
            OmniMind can make mistakes. Check important details.
          </p>
        </div>
      </div>

      <UnlimitedModal
        onClose={() => setUnlimitedOpen(false)}
        onOpenSettings={onOpenSettings}
        open={unlimitedOpen}
      />
    </div>
  );
}
