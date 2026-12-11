import { NextResponse } from "next/server";
import type { GenerateResponse, Platform, Tone } from "@/lib/content";
import { MAX_TOPIC_LENGTH, MAX_TWEET_LENGTH } from "@/lib/content";
import {
  DEFAULT_MODEL,
  isModelId,
  type ModelId,
} from "@/lib/models";
import { SYSTEM_PROMPT, buildUserPrompt } from "@/lib/prompt";
import { completeModelText, ModelRequestError } from "@/lib/server/ai";
import { resolveSmartRoute } from "@/lib/server/smart-routing";
import { readUserKeys } from "@/lib/server/user-keys";

export const maxDuration = 60;

const VALID_PLATFORMS: Platform[] = ["linkedin", "x"];
const VALID_TONES: Tone[] = [
  "viral",
  "educational",
  "storytelling",
  "contrarian",
];

type GenerateRequest = {
  topic?: unknown;
  platform?: unknown;
  tone?: unknown;
  model?: unknown;
};

const responseSchema = {
  type: "object",
  properties: {
    hooks: {
      type: "array",
      description:
        "Exactly three distinct, standalone opening hooks between 6 and 16 words each.",
      items: { type: "string" },
      minItems: 3,
      maxItems: 3,
    },
    body: {
      type: "array",
      description:
        "One full LinkedIn post for LinkedIn, or 6 to 9 individual tweets for X. Each X tweet must be under 280 characters.",
      items: { type: "string" },
      minItems: 1,
      maxItems: 9,
    },
  },
  required: ["hooks", "body"],
  additionalProperties: false,
};

function errorResponse(message: string, status: number, code: string) {
  return NextResponse.json({ error: message, code }, { status });
}

function isTransient(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);

  return message.includes("UNAVAILABLE") || message.includes('"code":503');
}

function handleRouteError(error: unknown) {
  console.error(
    "[OmniMind] Generation failed:",
    error instanceof Error ? error.message : error,
  );

  if (error instanceof ModelRequestError) {
    return errorResponse(error.message, error.status, error.code);
  }

  if (isTransient(error)) {
    return errorResponse(
      "The selected model is busy right now. Try again in a few seconds.",
      503,
      "model_busy",
    );
  }

  return errorResponse(
    "We couldn't finish that draft. Check the selected model's API key and try again in a moment.",
    502,
    "generation_failed",
  );
}

function cleanText(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .trim()
    .replace(/^["“”']|["“”']$/g, "")
    .trim();
}

function extractTextItems(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((item) => {
      if (typeof item === "string") {
        return cleanText(item) ? [cleanText(item)] : [];
      }

      if (item && typeof item === "object") {
        const record = item as Record<string, unknown>;
        const text = [
          record.text,
          record.content,
          record.hook,
          record.tweet,
          record.post,
        ].find((candidate) => typeof candidate === "string");

        return typeof text === "string" && cleanText(text)
          ? [cleanText(text)]
          : [];
      }

      return [];
    });
  }

  if (typeof value === "string") {
    const text = cleanText(value);
    return text ? [text] : [];
  }

  return [];
}

function extractHooks(value: unknown): string[] {
  if (typeof value === "string") {
    return value
      .split(/\r?\n/)
      .map((line) =>
        cleanText(line)
          .replace(/^(?:[-*•]|\d+[.)])\s*/, "")
          .trim(),
      )
      .filter(Boolean);
  }

  return extractTextItems(value)
    .map((hook) => hook.replace(/^(?:[-*•]|\d+[.)])\s*/, "").trim())
    .filter(Boolean);
}

function extractBody(value: unknown, platform: Platform): string[] {
  if (typeof value === "string") {
    const text = cleanText(value);
    if (!text) return [];

    if (platform === "linkedin") return [text];

    const paragraphs = text
      .split(/\n{2,}/)
      .map(cleanText)
      .filter(Boolean);

    return paragraphs.length > 1 ? paragraphs : [text];
  }

  return extractTextItems(value);
}

function parseModelJson(
  raw: string,
  platform: Platform,
): { hooks: string[]; body: string[] } {
  const withoutFence = raw
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  let parsed: unknown;

  try {
    parsed = JSON.parse(withoutFence);
  } catch {
    const start = withoutFence.indexOf("{");
    const end = withoutFence.lastIndexOf("}");

    if (start === -1 || end === -1) {
      throw new Error("The model returned content that was not valid JSON.");
    }

    parsed = JSON.parse(withoutFence.slice(start, end + 1));
  }

  if (!parsed || typeof parsed !== "object") {
    throw new Error("The model returned an unexpected response.");
  }

  const candidate = parsed as { hooks?: unknown; body?: unknown };
  const hooks = extractHooks(candidate.hooks);
  const body = extractBody(candidate.body, platform);

  if (hooks.length < 3) {
    throw new Error("The model did not return three complete hooks.");
  }

  if (body.length === 0) {
    throw new Error("The model did not return a post body.");
  }

  return {
    hooks: hooks.slice(0, 3),
    body,
  };
}

function normalizeBody(platform: Platform, body: string[]): string[] {
  if (platform === "linkedin") {
    return [body.join("\n\n")];
  }

  return body.map((tweet) =>
    tweet
      .replace(/^(?:tweet\s*)?\d+\s*[/.)-]\s*/i, "")
      .replace(/^tweet\s*\d+\s*[:.-]\s*/i, "")
      .trim(),
  );
}

export async function POST(request: Request) {
  let payload: GenerateRequest;

  try {
    payload = (await request.json()) as GenerateRequest;
  } catch {
    return errorResponse("The request body was not valid JSON.", 400, "bad_request");
  }

  const topic = typeof payload.topic === "string" ? payload.topic.trim() : "";
  const platform = payload.platform as Platform;
  const tone = payload.tone as Tone;
  const modelId: ModelId = isModelId(payload.model)
    ? payload.model
    : DEFAULT_MODEL;

  if (topic.length < 5) {
    return errorResponse(
      "Add a few more details so the model has something to work with.",
      400,
      "topic_too_short",
    );
  }

  if (topic.length > MAX_TOPIC_LENGTH) {
    return errorResponse(
      `Keep your idea under ${MAX_TOPIC_LENGTH} characters.`,
      400,
      "topic_too_long",
    );
  }

  if (!VALID_PLATFORMS.includes(platform)) {
    return errorResponse("Choose LinkedIn or X as the platform.", 400, "bad_platform");
  }

  if (!VALID_TONES.includes(tone)) {
    return errorResponse("Choose a valid writing tone.", 400, "bad_tone");
  }

  try {
    const userKeys = readUserKeys(request);
    const route = modelId === "omnimind" ? resolveSmartRoute(topic) : null;
    const candidates: ModelId[] = route ? route.order : [modelId];
    let parsed: { hooks: string[]; body: string[] } | null = null;
    let servedModel: ModelId = candidates[0];
    let lastError: unknown = null;

    for (const candidate of candidates) {
      if (request.signal.aborted) break;

      const attempts = candidate === "openrouter" ? 2 : 1;

      for (let attempt = 1; attempt <= attempts; attempt += 1) {
        try {
          const raw = await completeModelText({
            modelId: candidate,
            userKeys,
            system: SYSTEM_PROMPT,
            prompt: buildUserPrompt({ topic, platform, tone }),
            temperature: 0.9,
            maxTokens: 2048,
            signal: request.signal,
            responseSchema,
            jsonMode: true,
          });

          if (!raw.trim()) {
            throw new Error(
              "The selected model returned an empty response. Please try again.",
            );
          }

          parsed = parseModelJson(raw, platform);
          servedModel = candidate;
          break;
        } catch (error) {
          lastError = error;

          const isAuthError =
            error instanceof ModelRequestError &&
            (error.code === "missing_key" || error.code === "model_auth");

          if (isAuthError || attempt >= attempts || request.signal.aborted) {
            break;
          }

          console.warn(
            `[OmniMind] ${candidate} attempt ${attempt} failed, retrying:`,
            error instanceof Error ? error.message : error,
          );
        }
      }

      if (parsed) break;

      if (route) {
        console.warn(
          `[OmniMind] OmniMind-1 ${route.kind} route: ${candidate} failed, trying the next provider.`,
        );
      }
    }

    if (!parsed) {
      throw lastError instanceof Error
        ? lastError
        : new Error("The selected model did not return a usable draft.");
    }

    const body = normalizeBody(platform, parsed.body);

    if (platform === "x" && body.some((tweet) => tweet.length > MAX_TWEET_LENGTH)) {
      console.warn("The selected model returned an X thread with an over-limit tweet.");
    }

    const result: GenerateResponse = {
      hooks: parsed.hooks,
      body,
      platform,
      tone,
      model: servedModel,
    };

    return NextResponse.json(result);
  } catch (error) {
    return handleRouteError(error);
  }
}
