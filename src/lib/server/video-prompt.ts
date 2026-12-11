import type { CameraMovementId } from "@/lib/video";
import {
  buildCinemaPrompt,
  getCameraMovement,
  MAX_ENHANCED_PROMPT_LENGTH,
} from "@/lib/video";
import { completeModelText, ModelRequestError } from "./ai";
import type { ModelId } from "@/lib/models";
import type { UserApiKeys } from "./user-keys";

export type EnhancedVideoPrompt = {
  prompt: string;
  model: string;
  fallback: boolean;
};

const ENHANCE_TIMEOUT_MS = 10_000;

const ENHANCER_MODELS: ModelId[] = ["gemini", "groq", "openrouter"];

const SYSTEM_PROMPT =
  "You are a cinematographer and prompt engineer for the LTX-Video text-to-video model. " +
  "Rewrite the user's scene into one dense, photorealistic shot description the model can follow. " +
  "Always include: the subject and its motion, the environment, time of day, lighting and atmosphere, " +
  "a specific lens and depth of field, the color grade, and the exact camera movement. " +
  "Use concrete visual nouns and cinematic adjectives. " +
  "Write 55-85 words as a single paragraph. " +
  "Output only the prompt: no quotes, no markdown, no lists, no headings, no explanation, " +
  "and never mention AI, prompts, or the user.";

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
  const withoutFence = value
    .replace(/```[a-z]*\s*/gi, "")
    .replace(/```/g, "")
    .replace(/^\s*(final\s+)?prompt\s*:\s*/i, "")
    .trim();

  const firstParagraph = withoutFence.split(/\n{2,}/)[0] ?? withoutFence;
  const singleLine = firstParagraph.replace(/\s+/g, " ").trim();
  const unquoted = singleLine
    .replace(/^["'“”‘’]+/, "")
    .replace(/["'“”‘’]+$/, "")
    .trim();

  return unquoted.slice(0, MAX_ENHANCED_PROMPT_LENGTH).trim();
}

/**
 * Expands a short scene idea into a rich, cinematic video prompt using the
 * fastest configured text models. Falls back to the local director prompt so a
 * provider outage never blocks video generation.
 */
export async function enhanceCinemaPrompt({
  prompt,
  camera,
  signal,
  userKeys,
}: {
  prompt: string;
  camera: CameraMovementId;
  signal?: AbortSignal;
  userKeys?: UserApiKeys;
}): Promise<EnhancedVideoPrompt> {
  const movement = getCameraMovement(camera);
  const userPrompt =
    `Scene: ${prompt}\n` +
    `Camera movement: ${movement.label} — ${movement.instruction}\n` +
    "Write the final LTX-Video prompt.";

  for (const modelId of ENHANCER_MODELS) {
    if (signal?.aborted) break;

    try {
      const text = await withDeadline(
        completeModelText({
          modelId,
          system: SYSTEM_PROMPT,
          prompt: userPrompt,
          temperature: 0.75,
          maxTokens: 320,
          signal,
          userKeys,
        }),
        ENHANCE_TIMEOUT_MS,
        signal,
      );
      const cleaned = cleanPrompt(text);

      if (cleaned.length >= 40) {
        return {
          prompt: cleaned,
          model: modelId === "gemini" ? "Gemini" : modelId === "groq" ? "Groq" : "OpenRouter",
          fallback: false,
        };
      }
    } catch (error) {
      if (signal?.aborted) break;

      const message =
        error instanceof ModelRequestError || error instanceof Error
          ? error.message
          : "unknown error";

      console.warn(`[OmniMind] Prompt enhancer (${modelId}) failed:`, message);
    }
  }

  const clean = prompt.trim().replace(/\s+/g, " ").slice(0, 340);

  return {
    prompt: buildCinemaPrompt(clean, camera),
    model: "Local director",
    fallback: true,
  };
}
