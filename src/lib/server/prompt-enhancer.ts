import type { ModelId } from "@/lib/models";
import { completeModelText, ModelRequestError } from "./ai";
import type { UserApiKeys } from "./user-keys";

export type EnhancedChatPrompt = {
  text: string;
  model: string;
  fallback: boolean;
};

/** Fastest configured free models first, so the rewrite lands in a second or two. */
const FAST_ORDER: ModelId[] = ["groq", "gemini", "openrouter"];
const ENHANCE_TIMEOUT_MS = 12_000;
const MAX_OUTPUT_LENGTH = 1800;

const SYSTEM_PROMPT = `You are OmniMind's Magic Prompt Enhancer. You turn a rough, messy idea into a structured, expert-level prompt that another AI model can execute in a single pass.

## How to rewrite
- Detect the user's language. If the idea is written in Bengali script, write the upgraded prompt in Bengali. If it is Banglish (Bengali written with Latin letters), infer the intent and write the upgraded prompt in English.
- Preserve the user's real intent and every specific detail: names, numbers, stack, audience, tone, constraints, deadlines, and desired format. Never invent facts or requirements.
- Use a tight structure with bold section labels, for example:
  **Role:** the expert the AI should act as.
  **Task:** what to produce, in one precise sentence.
  **Context:** relevant background, audience, constraints, and must-haves.
  **Output:** the exact format, length, and quality bar.
- Omit any section that does not apply. Add a section only when it genuinely improves the result.
- If the idea is very short, expand it sensibly without changing its goal.
- Write 60-160 words. No preamble, no explanation of what you changed, and no markdown fences around the whole answer.
- Output only the upgraded prompt.`;

function withDeadline<T>(
  promise: Promise<T>,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;

      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      fn();
    };
    const timer = setTimeout(
      () => finish(() => reject(new Error("The prompt enhancer timed out."))),
      timeoutMs,
    );
    const onAbort = () =>
      finish(() => reject(new Error("The prompt enhancement was cancelled.")));

    if (signal?.aborted) {
      onAbort();
      return;
    }

    signal?.addEventListener("abort", onAbort, { once: true });

    promise.then(
      (value) => finish(() => resolve(value)),
      (error: unknown) => finish(() => reject(error)),
    );
  });
}

function cleanPrompt(value: string) {
  let text = value.trim();

  text = text
    .replace(/^```[a-z]*\s*/i, "")
    .replace(/```\s*$/i, "")
    .replace(/^\s*(?:upgraded\s+|enhanced\s+)?prompt\s*:\s*/i, "")
    .trim();
  text = text
    .replace(/^["'“”‘’]+/, "")
    .replace(/["'“”‘’]+$/, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return text.slice(0, MAX_OUTPUT_LENGTH).trim();
}

function localUpgrade(text: string) {
  const clean = text.trim().replace(/\s+/g, " ").slice(0, 900);

  return [
    `**Task:** ${clean}`,
    "",
    "**Output:** Deliver a precise, expert-level answer. State any assumptions, give concrete steps or examples, and call out the key risks or tradeoffs.",
  ].join("\n");
}

/**
 * Rewrites a rough chat idea into a structured expert prompt using the fastest
 * free text models. Falls back to a tidy local template so the button never
 * leaves the user with a broken input box.
 */
export async function enhanceChatPrompt({
  text,
  model,
  signal,
  userKeys,
}: {
  text: string;
  model?: ModelId;
  signal?: AbortSignal;
  userKeys?: UserApiKeys;
}): Promise<EnhancedChatPrompt> {
  const order =
    model && model !== "omnimind"
      ? [model, ...FAST_ORDER.filter((id) => id !== model)]
      : FAST_ORDER;

  for (const modelId of order) {
    if (signal?.aborted) break;

    try {
      const result = await withDeadline(
        completeModelText({
          modelId,
          system: SYSTEM_PROMPT,
          prompt: `Rough idea:\n"""\n${text}\n"""\n\nWrite the upgraded prompt now.`,
          temperature: 0.45,
          maxTokens: 700,
          signal,
          userKeys,
        }),
        ENHANCE_TIMEOUT_MS,
        signal,
      );
      const cleaned = cleanPrompt(result);

      if (cleaned.length >= 12) {
        return {
          text: cleaned,
          model:
            modelId === "gemini"
              ? "Gemini"
              : modelId === "groq"
                ? "Groq"
                : "OpenRouter",
          fallback: false,
        };
      }
    } catch (error) {
      if (signal?.aborted) break;

      const message =
        error instanceof ModelRequestError || error instanceof Error
          ? error.message
          : "unknown error";

      console.warn(`[OmniMind] Magic Prompt Enhancer (${modelId}) failed:`, message);
    }
  }

  return {
    text: localUpgrade(text),
    model: "Local formatter",
    fallback: true,
  };
}
