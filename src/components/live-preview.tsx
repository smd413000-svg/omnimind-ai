"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Code2,
  Download,
  Maximize2,
  Minimize2,
  MonitorPlay,
  Play,
  RotateCw,
  X,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { withOmniMindBadge } from "@/lib/omnimind-badge";
import { isProActive } from "@/lib/pro";

type PreviewTab = "preview" | "code";

const SANDBOX_TOKENS = [
  "allow-scripts",
  "allow-forms",
  "allow-modals",
  "allow-popups",
  "allow-pointer-lock",
  "allow-downloads",
].join(" ");

export function LivePreview({
  html,
  onClose,
}: {
  html: string;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<PreviewTab>("preview");
  const [reloadKey, setReloadKey] = useState(0);
  const [isFullScreen, setIsFullScreen] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const onCloseRef = useRef(onClose);
  const isFullScreenRef = useRef(isFullScreen);

  const focusPreview = useCallback(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;

    iframe.focus();
    try {
      iframe.contentWindow?.focus();
    } catch {
      // Cross-origin access can be blocked; focusing the iframe itself still routes keys.
    }
  }, []);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    isFullScreenRef.current = isFullScreen;
  }, [isFullScreen]);

  useEffect(() => {
    if (tab !== "preview") return;

    focusPreview();
    const timeout = window.setTimeout(focusPreview, 80);

    return () => window.clearTimeout(timeout);
  }, [focusPreview, reloadKey, tab]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;

      if (isFullScreenRef.current) {
        setIsFullScreen(false);
        focusPreview();
        return;
      }

      onCloseRef.current();
    }

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [focusPreview]);

  function downloadHtml() {
    const blob = new Blob([isProActive() ? html : withOmniMindBadge(html)], {
      type: "text/html;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");

    anchor.href = url;
    anchor.download = `omnimind-app-${Date.now()}.html`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  return (
    <div
      aria-labelledby="live-preview-title"
      aria-modal="true"
      className={cn(
        "animate-overlay-in fixed inset-0 z-[70] flex items-center justify-center bg-zinc-950/65 backdrop-blur-sm",
        isFullScreen ? "p-0" : "p-0 sm:p-4",
      )}
      onClick={onClose}
      role="dialog"
    >
      <div
        className={cn(
          "animate-fade-up flex h-dvh w-full flex-col overflow-hidden border-zinc-200/80 bg-[#fbfbf9] shadow-[0_40px_120px_-40px_rgba(0,0,0,0.65)] dark:border-white/[0.1] dark:bg-[#0d0e12]",
          isFullScreen
            ? "max-w-none rounded-none border-0"
            : "sm:h-[min(90dvh,900px)] sm:max-w-6xl sm:rounded-2xl sm:border",
        )}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex shrink-0 flex-wrap items-center gap-3 border-b border-zinc-200/70 bg-white/80 px-3 py-2.5 backdrop-blur dark:border-white/[0.07] dark:bg-white/[0.03] sm:px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-indigo-200/80 bg-indigo-50 text-indigo-600 dark:border-indigo-400/25 dark:bg-indigo-400/10 dark:text-indigo-300">
              <MonitorPlay className="size-4" strokeWidth={1.9} />
            </span>
            <div className="min-w-0">
              <h2
                className="truncate text-[14px] font-semibold tracking-[-0.02em] text-zinc-900 dark:text-zinc-100"
                id="live-preview-title"
              >
                Live preview
              </h2>
              <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                Click the app to enable keyboard controls
              </p>
            </div>
          </div>

          <div
            aria-label="Preview mode"
            className="flex shrink-0 items-center gap-0.5 rounded-lg border border-zinc-200/80 bg-zinc-100/70 p-0.5 dark:border-white/[0.08] dark:bg-white/[0.04]"
            role="tablist"
          >
            <button
              aria-selected={tab === "preview"}
              className={cn(
                "flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[11.5px] font-semibold transition",
                tab === "preview"
                  ? "bg-white text-zinc-900 shadow-sm dark:bg-white/[0.1] dark:text-white"
                  : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white",
              )}
              onClick={() => setTab("preview")}
              role="tab"
              type="button"
            >
              <Play className="size-3 fill-current" strokeWidth={2.2} />
              Preview
            </button>
            <button
              aria-selected={tab === "code"}
              className={cn(
                "flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[11.5px] font-semibold transition",
                tab === "code"
                  ? "bg-white text-zinc-900 shadow-sm dark:bg-white/[0.1] dark:text-white"
                  : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white",
              )}
              onClick={() => setTab("code")}
              role="tab"
              type="button"
            >
              <Code2 className="size-3.5" strokeWidth={2} />
              Code
            </button>
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-1.5">
            <button
              aria-label="Restart preview"
              className="flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200/80 bg-white/70 px-2.5 text-[11.5px] font-semibold text-zinc-600 transition hover:border-zinc-300 hover:text-zinc-900 active:scale-95 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-400 dark:hover:border-white/[0.16] dark:hover:text-white"
              onClick={() => {
                setTab("preview");
                setReloadKey((value) => value + 1);
              }}
              title="Restart the app from the beginning"
              type="button"
            >
              <RotateCw className="size-3.5" strokeWidth={2} />
              Restart
            </button>
            <button
              aria-label={isFullScreen ? "Exit full screen" : "Enter full screen"}
              aria-pressed={isFullScreen}
              className="flex size-8 items-center justify-center rounded-lg border border-zinc-200/80 bg-white/70 text-zinc-500 transition hover:border-zinc-300 hover:text-zinc-900 active:scale-95 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-400 dark:hover:border-white/[0.16] dark:hover:text-white"
              onClick={() => {
                setIsFullScreen((value) => !value);
                focusPreview();
              }}
              title={isFullScreen ? "Exit full screen" : "Full screen"}
              type="button"
            >
              {isFullScreen ? (
                <Minimize2 className="size-3.5" strokeWidth={2} />
              ) : (
                <Maximize2 className="size-3.5" strokeWidth={2} />
              )}
            </button>
            <button
              className="flex h-8 items-center gap-1.5 rounded-lg bg-zinc-950 px-2.5 text-[11.5px] font-semibold text-white transition hover:bg-zinc-800 active:scale-95 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
              onClick={downloadHtml}
              type="button"
            >
              <Download className="size-3.5" strokeWidth={2.1} />
              <span className="hidden sm:inline">Download HTML</span>
              <span className="sm:hidden">Download</span>
            </button>
            <button
              aria-label="Close live preview"
              className="flex size-8 items-center justify-center rounded-lg border border-zinc-200/80 bg-white/70 text-zinc-500 transition hover:border-zinc-300 hover:text-zinc-900 active:scale-95 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-400 dark:hover:border-white/[0.16] dark:hover:text-white"
              onClick={onClose}
              ref={closeButtonRef}
              title="Close"
              type="button"
            >
              <X className="size-4" strokeWidth={2} />
            </button>
          </div>
        </header>

        <div className="relative min-h-0 flex-1" onClick={focusPreview}>
          {tab === "preview" ? (
            <iframe
              className="h-full w-full border-0 bg-white"
              key={reloadKey}
              onLoad={() => focusPreview()}
              ref={iframeRef}
              sandbox={SANDBOX_TOKENS}
              srcDoc={html}
              title="Live app preview"
            />
          ) : (
            <pre className="h-full overflow-auto bg-[#0b0c10] px-4 py-4 text-[12.5px] leading-relaxed text-zinc-200">
              <code className="font-mono">{html}</code>
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}
