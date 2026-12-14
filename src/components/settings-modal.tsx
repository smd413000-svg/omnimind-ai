"use client";

import { useState } from "react";
import {
  BadgeCheck,
  ChevronDown,
  Eye,
  EyeOff,
  KeyRound,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from "lucide-react";
import { cn } from "@/lib/cn";
import {
  clearUserKeys,
  EMPTY_USER_KEYS,
  getUserKeys,
  saveUserKeys,
  useUserKeys,
  type UserApiKeyId,
  type UserApiKeys,
} from "@/lib/user-keys";
import {
  CUSTOM_PROVIDERS,
  customProvider,
  isCustomProviderId,
  sanitizeCustomModelId,
} from "@/lib/custom-model-shared";
import {
  EMPTY_CUSTOM_MODEL,
  clearCustomModel,
  getCustomModel,
  saveCustomModel,
  type CustomModelConfig,
} from "@/lib/custom-model";
import { Modal } from "./modal";

type SettingsModalProps = {
  open: boolean;
  onClose: () => void;
  onOpenPricing: () => void;
};

const FIELDS: {
  id: UserApiKeyId;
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
    hint: "Powers OmniMind-1 general and research routes.",
    docs: "https://aistudio.google.com/app/apikey",
    docsLabel: "Get a free Gemini key",
  },
  {
    id: "groq",
    label: "Groq",
    placeholder: "gsk_...",
    hint: "Powers GPT-OSS 120B, Qwen 3.8, and the ultra-fast coding route.",
    docs: "https://console.groq.com/keys",
    docsLabel: "Get a free Groq key",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    placeholder: "sk-or-v1-...",
    hint: "Powers OpenRouter Free, Muse Ember, and Nemotron models.",
    docs: "https://openrouter.ai/keys",
    docsLabel: "Get a free OpenRouter key",
  },
  {
    id: "hf",
    label: "Hugging Face",
    placeholder: "hf_...",
    hint: "Adds priority access for Image, Video, and Voice Studio.",
    docs: "https://huggingface.co/settings/tokens",
    docsLabel: "Get a free HF token",
  },
  {
    id: "pollinations",
    label: "Pollinations",
    placeholder: "pk_...",
    hint: "Unlocks Nano Banana 3 and FLUX.3 image models, full resolution, and no logo.",
    docs: "https://pollinations.ai",
    docsLabel: "Get a Pollinations key",
  },
];

export function SettingsModal({
  open,
  onClose,
  onOpenPricing,
}: SettingsModalProps) {
  const savedKeys = useUserKeys();
  const [draft, setDraft] = useState<UserApiKeys>(() => getUserKeys());
  const [draftCustom, setDraftCustom] = useState<CustomModelConfig>(() =>
    getCustomModel(),
  );
  const [visible, setVisible] = useState<Partial<Record<UserApiKeyId, boolean>>>(
    {},
  );
  const [saved, setSaved] = useState(false);
  const [cleared, setCleared] = useState(false);

  const hasDraftKeys = Boolean(
    draft.gemini ||
      draft.groq ||
      draft.hf ||
      draft.openrouter ||
      draft.pollinations ||
      draft.custom,
  );
  const hasSavedKeys = Boolean(
    savedKeys.gemini ||
      savedKeys.groq ||
      savedKeys.hf ||
      savedKeys.openrouter ||
      savedKeys.pollinations ||
      savedKeys.custom,
  );
  const selectedProvider = customProvider(draftCustom.provider);

  function update(id: UserApiKeyId, value: string) {
    setDraft((current) => ({ ...current, [id]: value }));
    setSaved(false);
    setCleared(false);
  }

  function save() {
    saveUserKeys(draft);
    saveCustomModel(draftCustom);
    setSaved(true);
  }

  function clear() {
    clearUserKeys();
    clearCustomModel();
    setDraft(EMPTY_USER_KEYS);
    setDraftCustom(EMPTY_CUSTOM_MODEL);
    setSaved(false);
    setCleared(true);
  }

  return (
    <Modal
      description="Use your own free API keys to unlock unlimited chats, images, and videos. Keys stay in this browser and are sent only with your requests."
      onClose={onClose}
      open={open}
      title="Settings / API keys"
    >
      <div className="flex flex-col gap-4">
        <div
          className={cn(
            "flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-[12px] leading-relaxed",
            hasSavedKeys
              ? "border-emerald-200/80 bg-emerald-50/70 text-emerald-800 dark:border-emerald-400/20 dark:bg-emerald-400/[0.07] dark:text-emerald-200"
              : "border-cyan-200/70 bg-cyan-50/60 text-cyan-900 dark:border-cyan-400/20 dark:bg-cyan-400/[0.06] dark:text-cyan-100",
          )}
        >
          {hasSavedKeys ? (
            <BadgeCheck className="mt-0.5 size-4 shrink-0" strokeWidth={2} />
          ) : (
            <Sparkles className="mt-0.5 size-4 shrink-0" strokeWidth={2} />
          )}
          <p>
            {hasSavedKeys
              ? "BYOK Unlimited is active on this device. Free daily limits are paused."
              : "Add at least one key to unlock BYOK Unlimited at $0/mo. One key is enough to remove the daily limits."}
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

        <div className="rounded-xl border border-zinc-200/90 bg-zinc-50/60 p-3.5 dark:border-white/[0.08] dark:bg-white/[0.02]">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-zinc-800 dark:text-zinc-100">
                <SlidersHorizontal
                  className="size-3.5 text-zinc-400"
                  strokeWidth={1.9}
                />
                Custom Frontier Model
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                Use your own key for Claude / GPT-6 / Any Model. Pick it in the
                model menu after saving.
              </p>
            </div>
            <span className="shrink-0 rounded-full border border-indigo-200/80 bg-white/80 px-1.5 py-0.5 text-[8.5px] font-bold uppercase tracking-[0.09em] text-indigo-500 dark:border-indigo-400/25 dark:bg-white/[0.06] dark:text-indigo-300">
              BYOK
            </span>
          </div>

          <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,140px)_minmax(0,1fr)]">
            <label className="block">
              <span className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-200">
                Provider
              </span>
              <span className="relative mt-1.5 block">
                <select
                  className="h-10 w-full appearance-none rounded-lg border border-zinc-200/90 bg-white px-3 pr-8 text-[12.5px] text-zinc-900 shadow-sm outline-none transition focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 dark:border-white/[0.1] dark:bg-[#14151b] dark:text-white dark:focus:border-cyan-400/60"
                  onChange={(event) => {
                    const value = event.target.value;

                    if (!isCustomProviderId(value)) return;

                    setDraftCustom((current) => ({
                      ...current,
                      provider: value,
                    }));
                    setSaved(false);
                  }}
                  value={draftCustom.provider}
                >
                  {CUSTOM_PROVIDERS.map((provider) => (
                    <option key={provider.id} value={provider.id}>
                      {provider.label}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-2.5 top-1/2 size-3.5 -translate-y-1/2 text-zinc-400"
                  strokeWidth={2}
                />
              </span>
            </label>

            <label className="block">
              <span className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-200">
                Model ID
              </span>
              <input
                autoComplete="off"
                className="mt-1.5 h-10 w-full rounded-lg border border-zinc-200/90 bg-white px-3 text-[12.5px] text-zinc-900 shadow-sm outline-none transition placeholder:text-zinc-400 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-white dark:placeholder:text-zinc-500 dark:focus:border-cyan-400/60"
                maxLength={120}
                onChange={(event) => {
                  const value = sanitizeCustomModelId(event.target.value);

                  setDraftCustom((current) => ({ ...current, model: value }));
                  setSaved(false);
                  setCleared(false);
                }}
                placeholder={selectedProvider.placeholder}
                spellCheck={false}
                type="text"
                value={draftCustom.model}
              />
            </label>
          </div>

          <label className="mt-3 block">
            <span className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-700 dark:text-zinc-200">
                <KeyRound className="size-3 text-zinc-400" strokeWidth={1.9} />
                {selectedProvider.label} API key
              </span>
              <span className="text-[10px] text-zinc-400 dark:text-zinc-500">
                Used only for this custom model
              </span>
            </span>
            <span className="relative mt-1.5 block">
              <input
                autoComplete="off"
                className="h-10 w-full rounded-lg border border-zinc-200/90 bg-white px-3 pr-10 text-[12.5px] text-zinc-900 shadow-sm outline-none transition placeholder:text-zinc-400 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-white dark:placeholder:text-zinc-500 dark:focus:border-cyan-400/60"
                onChange={(event) => update("custom", event.target.value)}
                placeholder={
                  draftCustom.provider === "openrouter"
                    ? "sk-or-v1-..."
                    : draftCustom.provider === "openai"
                      ? "sk-..."
                      : "sk-ant-..."
                }
                spellCheck={false}
                type={visible.custom ? "text" : "password"}
                value={draft.custom}
              />
              <button
                aria-label={visible.custom ? "Hide key" : "Show key"}
                className="absolute right-1.5 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-white/[0.08] dark:hover:text-white"
                onClick={() =>
                  setVisible((current) => ({
                    ...current,
                    custom: !current.custom,
                  }))
                }
                type="button"
              >
                {visible.custom ? (
                  <EyeOff className="size-3.5" strokeWidth={1.9} />
                ) : (
                  <Eye className="size-3.5" strokeWidth={1.9} />
                )}
              </button>
            </span>
            <span className="mt-1 block text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
              {selectedProvider.hint}{" "}
              {draftCustom.model
                ? `Selected: ${selectedProvider.label} · ${draftCustom.model}`
                : "Enter a model ID to enable the Custom option."}
            </span>
          </label>
        </div>

        <div className="flex items-center gap-1.5 rounded-lg bg-zinc-100/70 px-3 py-2 text-[10.5px] leading-relaxed text-zinc-500 dark:bg-white/[0.04] dark:text-zinc-400">
          <ShieldCheck className="size-3.5 shrink-0" strokeWidth={1.9} />
          Stored only in this browser&apos;s localStorage. OmniMind passes them
          in request headers and never saves or logs them.
        </div>

        {saved || cleared ? (
          <p
            className={cn(
              "rounded-lg border px-3 py-2 text-[11.5px] font-medium",
              saved
                ? "border-emerald-200/70 bg-emerald-50 text-emerald-700 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-200"
                : "border-zinc-200/70 bg-zinc-50 text-zinc-600 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-300",
            )}
            role="status"
          >
            {saved
              ? "Keys saved. Unlimited usage is now active."
              : "Keys cleared. Free daily limits apply again."}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-zinc-950 px-4 text-[13px] font-semibold text-white shadow-[0_10px_24px_-14px_rgba(24,24,27,0.7)] transition hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
            onClick={save}
            type="button"
          >
            <KeyRound className="size-3.5" strokeWidth={2} />
            Save keys
          </button>
          {hasSavedKeys || hasDraftKeys ? (
            <button
              className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-zinc-200/80 bg-white px-3 text-[12.5px] font-semibold text-zinc-600 transition hover:border-red-200 hover:text-red-600 dark:border-white/[0.09] dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:border-red-400/30 dark:hover:text-red-300"
              onClick={clear}
              type="button"
            >
              <Trash2 className="size-3.5" strokeWidth={1.9} />
              Clear
            </button>
          ) : null}
        </div>

        <button
          className="group flex items-center justify-between gap-3 rounded-xl border border-indigo-200/70 bg-gradient-to-r from-indigo-50 via-white to-cyan-50/60 px-3.5 py-2.5 text-left transition hover:border-indigo-300 dark:border-indigo-400/20 dark:from-indigo-400/[0.07] dark:via-transparent dark:to-cyan-400/[0.05]"
          onClick={onOpenPricing}
          type="button"
        >
          <span>
            <span className="block text-[12px] font-semibold text-zinc-800 dark:text-zinc-100">
              Want more without keys?
            </span>
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Compare Free, BYOK Unlimited, and OmniMind Pro.
            </span>
          </span>
          <span className="text-[11px] font-bold text-indigo-600 transition group-hover:translate-x-0.5 dark:text-indigo-300">
            Pricing →
          </span>
        </button>
      </div>
    </Modal>
  );
}
