"use client";

import { useMemo, useState } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import hljs from "highlight.js/lib/common";
import { Check, Copy, Play } from "lucide-react";
import { LivePreview } from "./live-preview";

const HTML_LANGUAGES = new Set(["html", "htm", "xhtml"]);

function isRunnableHtml(code: string, language?: string) {
  if (!language || !HTML_LANGUAGES.has(language.toLowerCase())) return false;

  return /<(html|body|script|style|main|section|div|canvas|svg|button|input|form)\b/i.test(
    code,
  );
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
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

  if (!copied) throw new Error("Clipboard unavailable");
}

function CodeBlock({ code, language }: { code: string; language?: string }) {
  const [copied, setCopied] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const runnable = useMemo(() => isRunnableHtml(code, language), [code, language]);

  const highlighted = useMemo(() => {
    try {
      if (language && hljs.getLanguage(language)) {
        return hljs.highlight(code, {
          language,
          ignoreIllegals: true,
        }).value;
      }

      return hljs.highlightAuto(code).value;
    } catch {
      return escapeHtml(code);
    }
  }, [code, language]);

  async function copyCode() {
    try {
      await writeToClipboard(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Selecting the code manually still works.
    }
  }

  return (
    <>
      <div className="group/code my-4 overflow-hidden rounded-xl border border-zinc-200/80 bg-zinc-50/80 dark:border-white/[0.08] dark:bg-[#0b0c10]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200/70 bg-white/60 px-3 py-1.5 dark:border-white/[0.06] dark:bg-white/[0.03]">
          <span className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-zinc-500 dark:text-zinc-400">
            {language || "code"}
          </span>
          <div className="flex shrink-0 items-center gap-1.5">
            {runnable ? (
              <button
                className="flex h-7 items-center gap-1.5 rounded-md bg-indigo-600 px-2.5 text-[11.5px] font-semibold text-white shadow-[0_6px_16px_-8px_rgba(79,70,229,0.9)] transition hover:bg-indigo-500 dark:bg-indigo-500 dark:hover:bg-indigo-400"
                onClick={() => setPreviewOpen(true)}
                title="Run this HTML in a sandboxed live preview"
                type="button"
              >
                <Play className="size-3 fill-current" strokeWidth={2.2} />
                Run Live Preview
              </button>
            ) : null}
            <button
              className="flex h-7 items-center gap-1.5 rounded-md border border-transparent px-2 text-[11.5px] font-medium text-zinc-500 transition hover:border-zinc-200 hover:bg-white hover:text-zinc-900 dark:text-zinc-400 dark:hover:border-white/10 dark:hover:bg-white/[0.06] dark:hover:text-white"
              onClick={copyCode}
              type="button"
            >
              {copied ? (
                <Check
                  className="size-3.5 text-emerald-500"
                  strokeWidth={2.4}
                />
              ) : (
                <Copy className="size-3.5" strokeWidth={1.9} />
              )}
              {copied ? "Copied" : "Copy code"}
            </button>
          </div>
        </div>
        <pre className="overflow-x-auto px-4 py-3.5 text-[13px] leading-relaxed">
          <code
            className="hljs font-mono"
            dangerouslySetInnerHTML={{ __html: highlighted }}
          />
        </pre>
      </div>

      {runnable && previewOpen ? (
        <LivePreview
          html={code}
          onClose={() => setPreviewOpen(false)}
        />
      ) : null}
    </>
  );
}

const components: Components = {
  pre: ({ children }) => <>{children}</>,
  code: ({ className, children }) => {
    const language = /language-([\w-]+)/.exec(className || "")?.[1];
    const code = String(children).replace(/\n$/, "");

    if (language || code.includes("\n")) {
      return <CodeBlock code={code} language={language} />;
    }

    return <code className={className}>{children}</code>;
  },
  a: ({ children, href }) => (
    <a href={href} rel="noreferrer noopener" target="_blank">
      {children}
    </a>
  ),
  table: ({ children }) => (
    <div className="markdown-table">
      <table>{children}</table>
    </div>
  ),
};

export function Markdown({ content }: { content: string }) {
  return (
    <div className="markdown">
      <ReactMarkdown components={components} remarkPlugins={[remarkGfm]}>
        {content}
      </ReactMarkdown>
    </div>
  );
}
