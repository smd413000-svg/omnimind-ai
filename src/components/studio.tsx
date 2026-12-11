"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Check, History, Sparkles, WandSparkles } from "lucide-react";
import type { GenerateResponse, Platform, Tone } from "@/lib/content";
import {
  draftToText,
  MAX_TWEET_LENGTH,
  openingLine,
  replaceOpeningLine,
} from "@/lib/content";
import {
  createSavedDraft,
  getHistorySnapshot,
  getServerHistorySnapshot,
  HISTORY_LIMIT,
  subscribeHistory,
  writeHistory,
  type SavedDraft,
} from "@/lib/history";
import { DEFAULT_MODEL, getModel, isModelId, type ModelId } from "@/lib/models";
import { userKeyHeaders } from "@/lib/user-keys";
import { BrandMark, LinkedInIcon, XIcon } from "./brand-icons";
import { HistoryDrawer } from "./history-drawer";
import { InputPanel } from "./input-panel";
import { OutputPanel } from "./output-panel";
import { ThemeToggle } from "./theme-toggle";

type Toast = {
  id: number;
  message: string;
};

const STATUS_MESSAGES = [
  "Analyzing topic...",
  "Crafting 3 viral hooks...",
  "Polishing final post...",
];

function isGenerateResponse(value: unknown): value is GenerateResponse {
  if (!value || typeof value !== "object") return false;

  const candidate = value as Partial<GenerateResponse>;

  return (
    Array.isArray(candidate.hooks) &&
    candidate.hooks.length >= 3 &&
    candidate.hooks.every((hook) => typeof hook === "string") &&
    Array.isArray(candidate.body) &&
    candidate.body.length > 0 &&
    candidate.body.every((item) => typeof item === "string") &&
    (candidate.platform === "linkedin" || candidate.platform === "x") &&
    (candidate.tone === "viral" ||
      candidate.tone === "educational" ||
      candidate.tone === "storytelling" ||
      candidate.tone === "contrarian") &&
    (candidate.model === undefined || isModelId(candidate.model))
  );
}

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

  if (!copied) {
    throw new Error("Clipboard unavailable");
  }
}

export function Studio({
  embedded = false,
  model: modelProp,
  onModelChange,
}: {
  embedded?: boolean;
  model?: ModelId;
  onModelChange?: (model: ModelId) => void;
}) {
  const [internalModel, setInternalModel] = useState<ModelId>(DEFAULT_MODEL);
  const model = modelProp ?? internalModel;
  const changeModel = onModelChange ?? setInternalModel;
  const [topic, setTopic] = useState("");
  const [platform, setPlatform] = useState<Platform>("linkedin");
  const [tone, setTone] = useState<Tone>("viral");
  const [result, setResult] = useState<GenerateResponse | null>(null);
  const [body, setBody] = useState<string[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const history = useSyncExternalStore(
    subscribeHistory,
    getHistorySnapshot,
    getServerHistorySnapshot,
  );
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [selectedHook, setSelectedHook] = useState<number | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [progressStep, setProgressStep] = useState(0);
  const [toast, setToast] = useState<Toast | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const outputRef = useRef<HTMLDivElement>(null);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!isLoading) return;

    const timer = setInterval(() => {
      setProgressStep((step) => Math.min(step + 1, STATUS_MESSAGES.length - 1));
    }, 1500);

    return () => clearInterval(timer);
  }, [isLoading]);

  const draft = useMemo<GenerateResponse | null>(() => {
    if (!result) return null;

    return { ...result, body };
  }, [result, body]);

  const closeHistory = useCallback(() => setHistoryOpen(false), []);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  function showToast(message: string) {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);

    setToast({ id: Date.now(), message });
    toastTimerRef.current = setTimeout(() => setToast(null), 2400);
  }

  async function copyText(text: string, key: string, message: string) {
    try {
      await writeToClipboard(text);
      setCopiedKey(key);
      showToast(message);

      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      showToast("Could not copy. Select the text and copy manually.");
    }
  }

  function selectHook(index: number) {
    if (!result?.hooks[index]) return;

    if (selectedHook === index) {
      const originalOpening = openingLine(result.body[0] ?? "");

      setSelectedHook(null);
      setBody((previous) =>
        previous.length === 0
          ? previous
          : [
              replaceOpeningLine(previous[0] ?? "", originalOpening),
              ...previous.slice(1),
            ],
      );
      showToast("Original opener restored");
      return;
    }

    const hook = result.hooks[index];

    setSelectedHook(index);
    setBody((previous) =>
      previous.length === 0
        ? previous
        : [replaceOpeningLine(previous[0] ?? "", hook), ...previous.slice(1)],
    );
    showToast(`Hook ${index + 1} is now your opening line`);
  }

  function updateBody(index: number, value: string) {
    setBody((previous) =>
      previous.map((item, itemIndex) => (itemIndex === index ? value : item)),
    );
  }

  function saveDraft() {
    if (!result) return;

    const saved = createSavedDraft({ topic, result, body });
    const next = [saved, ...history].slice(0, HISTORY_LIMIT);

    writeHistory(next);
    showToast("Draft saved to history");
  }

  function loadSavedDraft(saved: SavedDraft) {
    setTopic(saved.topic);
    setPlatform(saved.platform);
    setTone(saved.tone);
    setResult({
      hooks: saved.hooks,
      body: saved.body,
      platform: saved.platform,
      tone: saved.tone,
      ...(saved.model ? { model: saved.model } : {}),
    });
    setBody(saved.body);
    setSelectedHook(null);
    setError(null);
    setFormError(null);
    setShowPreview(false);
    setHistoryOpen(false);
    showToast("Draft loaded");

    if (window.matchMedia("(max-width: 1023px)").matches) {
      window.setTimeout(() => {
        outputRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }, 120);
    }
  }

  function copySavedDraft(saved: SavedDraft) {
    copyText(
      draftToText({
        hooks: saved.hooks,
        body: saved.body,
        platform: saved.platform,
        tone: saved.tone,
      }),
      `history-${saved.id}`,
      "Saved draft copied",
    );
  }

  function deleteSavedDraft(id: string) {
    const next = history.filter((saved) => saved.id !== id);

    writeHistory(next);
    showToast("Draft deleted");
  }

  function shareToX() {
    if (!result) return;

    const text = Array.from(body[0] ?? "")
      .slice(0, MAX_TWEET_LENGTH)
      .join("");
    const url = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;

    window.open(url, "_blank", "noopener,noreferrer");
  }

  function shareToLinkedIn() {
    if (!result) return;

    copyText(
      draftToText({ ...result, body }),
      "linkedin-share",
      "Draft copied. Paste it into LinkedIn.",
    );
    window.open(
      "https://www.linkedin.com/feed/?shareActive=true",
      "_blank",
      "noopener,noreferrer",
    );
  }

  async function generate() {
    if (isLoading) return;

    if (topic.trim().length < 5) {
      setFormError("Give me a little more context so the draft has a real angle.");
      textareaRef.current?.focus();
      return;
    }

    setFormError(null);
    setError(null);
    setCopiedKey(null);
    setSelectedHook(null);
    setShowPreview(false);
    setProgressStep(0);
    setIsLoading(true);

    try {
      const response = await fetch("/api/generate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...userKeyHeaders(),
        },
        body: JSON.stringify({ topic, platform, tone, model }),
      });

      let payload: unknown;

      try {
        payload = await response.json();
      } catch {
        throw new Error("The server returned an unreadable response.");
      }

      if (!response.ok) {
        const message =
          payload &&
          typeof payload === "object" &&
          "error" in payload &&
          typeof payload.error === "string"
            ? payload.error
            : "Something went wrong while creating your draft.";

        throw new Error(message);
      }

      if (!isGenerateResponse(payload)) {
        throw new Error("The draft came back incomplete. Please try again.");
      }

      setResult(payload);
      setBody(payload.body);

      if (window.matchMedia("(max-width: 1023px)").matches) {
        window.setTimeout(() => {
          outputRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "start",
          });
        }, 120);
      }
    } catch (caughtError) {
      const message =
        caughtError instanceof TypeError
          ? "Could not reach the server. Check your connection and try again."
          : caughtError instanceof Error
            ? caughtError.message
            : "Something went wrong while creating your draft.";

      setError(message);
    } finally {
      setProgressStep(0);
      setIsLoading(false);
    }
  }

  return (
    <div className="relative min-h-screen overflow-x-clip bg-[#f7f7f4] text-zinc-950 transition-colors duration-300 dark:bg-[#08090b] dark:text-zinc-50">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div className="canvas-grid absolute inset-0 opacity-70 dark:opacity-40" />
        <div className="absolute -top-[260px] left-1/2 h-[620px] w-[960px] -translate-x-1/2 rounded-full bg-indigo-400/[0.08] blur-[120px] dark:bg-indigo-500/[0.08]" />
        <div className="absolute -right-[180px] top-1/3 h-[420px] w-[420px] rounded-full bg-fuchsia-300/[0.07] blur-[100px] dark:bg-fuchsia-500/[0.04]" />
        <div className="absolute -left-[220px] top-[55%] h-[360px] w-[360px] rounded-full bg-sky-300/[0.06] blur-[100px] dark:bg-sky-500/[0.03]" />
      </div>

      <header className="sticky top-0 z-40 border-b border-zinc-200/60 bg-[#f7f7f4]/80 backdrop-blur-xl transition-colors duration-300 dark:border-white/[0.06] dark:bg-[#08090b]/80">
        <div className="mx-auto flex h-[68px] max-w-[1440px] items-center justify-between px-5 2xl:px-8">
          {embedded ? (
            <div className="flex items-center gap-2.5">
              <span className="flex size-8 items-center justify-center rounded-lg border border-indigo-200/70 bg-indigo-50 text-indigo-500 dark:border-indigo-400/20 dark:bg-indigo-400/10 dark:text-indigo-400">
                <WandSparkles className="size-4" strokeWidth={1.9} />
              </span>
              <div>
                <p className="text-[14.5px] font-semibold tracking-[-0.02em] text-zinc-950 dark:text-white">
                  Social Studio
                </p>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  LinkedIn posts &amp; X threads
                </p>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2.5">
              <BrandMark className="size-8 shadow-[0_6px_18px_-8px_rgba(99,102,241,0.75)]" />
              <div className="flex items-baseline gap-1.5">
                <span className="text-[18px] font-semibold tracking-[-0.035em] text-zinc-950 dark:text-white">
                  OmniMind
                </span>
                <span className="rounded-[5px] border border-indigo-200/80 bg-indigo-50 px-1.5 py-0.5 text-[10.5px] font-bold uppercase tracking-[0.1em] text-indigo-600 dark:border-indigo-400/20 dark:bg-indigo-400/10 dark:text-indigo-300">
                  AI
                </span>
              </div>
            </div>
          )}

          {embedded ? null : (
            <div className="absolute left-1/2 hidden -translate-x-1/2 items-center gap-1.5 rounded-full border border-zinc-200/70 bg-white/60 px-3 py-1.5 text-[12px] font-medium text-zinc-600 shadow-sm backdrop-blur md:flex dark:border-white/[0.07] dark:bg-white/[0.03] dark:text-zinc-300">
              <Sparkles className="size-3.5 text-indigo-500 dark:text-indigo-400" strokeWidth={2} />
              Content studio
              <span className="mx-0.5 h-3 w-px bg-zinc-200 dark:bg-white/10" />
              <span className="flex items-center gap-1">
                <LinkedInIcon className="size-3 text-[#0A66C2]" />
                <XIcon className="size-3" />
              </span>
            </div>
          )}

          <div className="flex items-center gap-2">
            {embedded ? null : (
              <span className="hidden items-center gap-1.5 rounded-full border border-zinc-200/70 bg-white/60 px-2.5 py-1.5 text-[12px] font-medium text-zinc-600 shadow-sm backdrop-blur sm:flex dark:border-white/[0.07] dark:bg-white/[0.03] dark:text-zinc-300">
                <span className="relative flex size-1.5">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                  <span className="relative inline-flex size-1.5 rounded-full bg-emerald-500" />
                </span>
                {getModel(model).shortLabel}
              </span>
            )}
            <button
              className="relative flex h-9 items-center gap-1.5 rounded-lg border border-zinc-200/70 bg-white/60 px-2.5 text-[12.5px] font-semibold text-zinc-600 shadow-sm backdrop-blur transition hover:border-zinc-300 hover:text-zinc-900 dark:border-white/[0.07] dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:border-white/[0.16] dark:hover:text-white"
              onClick={() => setHistoryOpen(true)}
              type="button"
            >
              <History className="size-4" strokeWidth={1.9} />
              <span className="hidden sm:inline">History</span>
              {history.length > 0 ? (
                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-indigo-500 px-1.5 text-[11px] font-bold text-white dark:bg-indigo-400 dark:text-zinc-950">
                  {history.length}
                </span>
              ) : null}
            </button>
            {embedded ? null : <ThemeToggle />}
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-[1440px] px-5 pb-10 2xl:px-8">
        <section className="mx-auto max-w-2xl pb-8 pt-10 text-center sm:pb-10 sm:pt-14">
          <div className="animate-fade-up inline-flex items-center gap-1.5 rounded-full border border-zinc-200/80 bg-white/70 px-3 py-1.5 text-[12px] font-semibold uppercase tracking-[0.11em] text-zinc-600 shadow-sm backdrop-blur dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-300">
            <span className="size-1.5 rounded-full bg-gradient-to-r from-indigo-500 to-fuchsia-500" />
            Three hooks. Every time.
          </div>

          <h1 className="animate-fade-up animation-delay-100 mt-5 text-balance text-[38px] font-semibold leading-[1.04] tracking-[-0.055em] text-zinc-950 sm:text-[50px] lg:text-[56px] dark:text-white">
            Hooks that stop the scroll.
            <span className="mt-1 block bg-gradient-to-r from-indigo-600 via-violet-600 to-fuchsia-500 bg-clip-text text-transparent dark:from-indigo-400 dark:via-violet-400 dark:to-fuchsia-400">
              Drafts that sound like you.
            </span>
          </h1>

          <p className="animate-fade-up animation-delay-200 mx-auto mt-4 max-w-xl text-balance text-[15px] leading-relaxed text-zinc-600 sm:text-[16px] dark:text-zinc-300">
            Turn a rough idea into three sharp hooks and a platform-native
            LinkedIn post or X thread. No robotic filler. No blank page.
          </p>
        </section>

        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)] xl:grid-cols-[minmax(0,426px)_minmax(0,1fr)] xl:gap-6">
          <InputPanel
            error={formError}
            isLoading={isLoading}
            model={model}
            onGenerate={generate}
            onModelChange={changeModel}
            onPlatformChange={setPlatform}
            onToneChange={setTone}
            onTopicChange={(value) => {
              setTopic(value);
              if (formError) setFormError(null);
            }}
            platform={platform}
            statusMessage={STATUS_MESSAGES[progressStep]}
            textareaRef={textareaRef}
            tone={tone}
            topic={topic}
          />

          <div className="min-w-0 scroll-mt-24" ref={outputRef}>
            <OutputPanel
              copiedKey={copiedKey}
              error={error}
              isLoading={isLoading}
              onCopy={copyText}
              onPreviewChange={setShowPreview}
              onRegenerate={generate}
              onSaveDraft={saveDraft}
              onSelectHook={selectHook}
              onShareLinkedIn={shareToLinkedIn}
              onShareX={shareToX}
              onUpdateBody={updateBody}
              progressStep={progressStep}
              result={draft}
              selectedHook={selectedHook}
              showPreview={showPreview}
              statusMessage={STATUS_MESSAGES[progressStep]}
              steps={STATUS_MESSAGES}
            />
          </div>
        </div>

        <footer className="mt-7 flex flex-col items-center justify-between gap-2 border-t border-zinc-200/60 pt-5 text-[12px] text-zinc-500 sm:flex-row dark:border-white/[0.06] dark:text-zinc-400">
          <p>OmniMind · All-in-One AI Workspace</p>
          <p className="flex items-center gap-1.5">
            Built with Next.js · Multi-model AI
            <span className="size-1 rounded-full bg-zinc-300 dark:bg-zinc-700" />
            Made for humans
          </p>
        </footer>
      </main>

      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-5 z-50 flex justify-center px-4"
        role="status"
      >
        {toast ? (
          <div
            className="animate-toast-in flex items-center gap-2 rounded-full border border-zinc-200/80 bg-white/95 py-2 pl-2 pr-4 text-[13px] font-medium text-zinc-700 shadow-[0_16px_40px_-16px_rgba(24,24,27,0.3)] backdrop-blur-xl dark:border-white/[0.1] dark:bg-[#17181e]/95 dark:text-zinc-200 dark:shadow-[0_16px_40px_-16px_rgba(0,0,0,0.9)]"
            key={toast.id}
          >
            <span className="flex size-5 items-center justify-center rounded-full bg-emerald-500 text-white">
              <Check className="size-3" strokeWidth={3} />
            </span>
            {toast.message}
          </div>
        ) : null}
      </div>

      <HistoryDrawer
        copiedKey={copiedKey}
        drafts={history}
        onClose={closeHistory}
        onCopy={copySavedDraft}
        onDelete={deleteSavedDraft}
        onLoad={loadSavedDraft}
        open={historyOpen}
      />
    </div>
  );
}
