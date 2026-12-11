"use client";

import { useState } from "react";
import {
  BadgeCheck,
  Eye,
  EyeOff,
  KeyRound,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { cn } from "@/lib/cn";
import {
  getUserKeys,
  saveUserKeys,
  useUserKeys,
  type UserApiKeyId,
  type UserApiKeys,
} from "@/lib/user-keys";
import { Modal } from "./modal";

type UnlimitedModalProps = {
  open: boolean;
  onClose: () => void;
  onOpenSettings: () => void;
};

const FIELDS: {
  id: Extract<UserApiKeyId, "gemini" | "groq">;
  label: string;
  placeholder: string;
  hint: string;
  docs: string;
  docsLabel: string;
}[] = [
  {
    id: "gemini",
    label: "Google Gemini",
    placeholder: "AIzaSy...",
    hint: "Recommended · powers chat, research, and smart routing.",
    docs: "https://aistudio.google.com/apikey",
    docsLabel: "Get a free Gemini key",
  },
  {
    id: "groq",
    label: "Groq",
    placeholder: "gsk_...",
    hint: "Ultra-fast · great for coding and logic.",
    docs: "https://console.groq.com/keys",
    docsLabel: "Get a free Groq key",
  },
];

export function UnlimitedModal({
  open,
  onClose,
  onOpenSettings,
}: UnlimitedModalProps) {
  const savedKeys = useUserKeys();
  const [draft, setDraft] = useState<UserApiKeys>(() => getUserKeys());
  const [visible, setVisible] = useState<
    Partial<Record<UserApiKeyId, boolean>>
  >({});
  const [saved, setSaved] = useState(false);

  const hasSavedKeys = Boolean(
    savedKeys.gemini || savedKeys.groq || savedKeys.hf,
  );

  function update(id: UserApiKeyId, value: string) {
    setDraft((current) => ({ ...current, [id]: value }));
    setSaved(false);
  }

  function save() {
    saveUserKeys(draft);
    setSaved(true);
  }

  return (
    <Modal
      description="Paste a free Google Gemini or Groq API key to pause the daily limits. Keys stay 100% in this browser and are sent only with your requests."
      onClose={onClose}
      open={open}
      title="Unlimited Mode"
    >
      <div className="flex flex-col gap-4">
        <div
          className={cn(
            "flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-[12px] leading-relaxed",
            hasSavedKeys
              ? "border-emerald-200/80 bg-emerald-50/70 text-emerald-800 dark:border-emerald-400/20 dark:bg-emerald-400/[0.07] dark:text-emerald-200"
              : "border-indigo-200/70 bg-indigo-50/50 text-indigo-900 dark:border-indigo-400/20 dark:bg-indigo-400/[0.06] dark:text-indigo-100",
          )}
        >
          {hasSavedKeys ? (
            <BadgeCheck className="mt-0.5 size-4 shrink-0" strokeWidth={2} />
          ) : (
            <Sparkles className="mt-0.5 size-4 shrink-0" strokeWidth={2} />
          )}
          <p>
            {hasSavedKeys
              ? "Unlimited mode is active on this device. Free daily limits are paused."
              : "One key is enough to unlock unlimited chats, images, videos, voices, and AI Team runs."}
          </p>
        </div>

        {FIELDS.map((field) => (
          <label className="block" key={field.id}>
            <span className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[12.5px] font-semibold text-zinc-800 dark:text-zinc-100">
                <KeyRound className="size-3.5 text-zinc-400" strokeWidth={1.9} />
                {field.label}
              </span>
              <a
                className="text-[10.5px] font-medium text-cyan-600 underline-offset-2 hover:underline dark:text-cyan-300"
                href={field.docs}
                rel="noreferrer"
                target="_blank"
              >
                {field.docsLabel}
              </a>
            </span>
            <span className="relative mt-1.5 block">
              <input
                autoComplete="off"
                className="h-10 w-full rounded-lg border border-zinc-200/90 bg-white px-3 pr-10 text-[12.5px] text-zinc-900 shadow-sm outline-none transition placeholder:text-zinc-400 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-white dark:placeholder:text-zinc-500 dark:focus:border-cyan-400/60"
                onChange={(event) => update(field.id, event.target.value)}
                placeholder={field.placeholder}
                spellCheck={false}
                type={visible[field.id] ? "text" : "password"}
                value={draft[field.id]}
              />
              <button
                aria-label={visible[field.id] ? "Hide key" : "Show key"}
                className="absolute right-1.5 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-white/[0.08] dark:hover:text-white"
                onClick={() =>
                  setVisible((current) => ({
                    ...current,
                    [field.id]: !current[field.id],
                  }))
                }
                type="button"
              >
                {visible[field.id] ? (
                  <EyeOff className="size-3.5" strokeWidth={1.9} />
                ) : (
                  <Eye className="size-3.5" strokeWidth={1.9} />
                )}
              </button>
            </span>
            <span className="mt-1 block text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
              {field.hint}
            </span>
          </label>
        ))}

        <div className="flex items-center gap-1.5 rounded-lg bg-zinc-100/70 px-3 py-2 text-[10.5px] leading-relaxed text-zinc-500 dark:bg-white/[0.04] dark:text-zinc-400">
          <ShieldCheck className="size-3.5 shrink-0" strokeWidth={1.9} />
          Stored only in this browser&apos;s localStorage. OmniMind never saves
          or logs your keys on the server.
        </div>

        {saved ? (
          <p
            className="rounded-lg border border-emerald-200/70 bg-emerald-50 px-3 py-2 text-[11.5px] font-medium text-emerald-700 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-200"
            role="status"
          >
            Keys saved. Unlimited usage is now active.
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-zinc-950 px-4 text-[13px] font-semibold text-white shadow-[0_10px_24px_-14px_rgba(24,24,27,0.7)] transition hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
            onClick={save}
            type="button"
          >
            <Zap className="size-3.5" strokeWidth={2.2} />
            Save &amp; unlock unlimited
          </button>
          <button
            className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-zinc-200/80 bg-white px-3 text-[12.5px] font-semibold text-zinc-600 transition hover:border-zinc-300 hover:text-zinc-900 dark:border-white/[0.09] dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:border-white/[0.16] dark:hover:text-white"
            onClick={() => {
              onClose();
              onOpenSettings();
            }}
            type="button"
          >
            <KeyRound className="size-3.5" strokeWidth={1.9} />
            All keys
          </button>
        </div>
      </div>
    </Modal>
  );
}
