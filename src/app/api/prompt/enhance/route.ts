import { NextResponse } from "next/server";
import { DEFAULT_MODEL, isModelId, type ModelId } from "@/lib/models";
import { enhanceChatPrompt } from "@/lib/server/prompt-enhancer";
import { readUserKeys } from "@/lib/server/user-keys";

export const maxDuration = 40;

const MAX_BODY_BYTES = 32_000;
const MAX_PROMPT_LENGTH = 2000;
const MIN_PROMPT_LENGTH = 3;

function errorResponse(message: string, status: number, code: string) {
  return NextResponse.json({ error: message, code }, { status });
}

export async function POST(request: Request) {
  const contentLength = Number(request.headers.get("content-length") || "0");

  if (contentLength > MAX_BODY_BYTES) {
    return errorResponse("That request is too large.", 413, "payload_too_large");
  }

  let payload: unknown;

  try {
    payload = await request.json();
  } catch {
    return errorResponse(
      "Send a JSON body with the prompt to enhance.",
      400,
      "bad_json",
    );
  }

  const body = (payload ?? {}) as { text?: unknown; model?: unknown };
  const text = typeof body.text === "string" ? body.text.trim() : "";
  const modelId: ModelId = isModelId(body.model) ? body.model : DEFAULT_MODEL;

  if (text.length < MIN_PROMPT_LENGTH) {
    return errorResponse(
      "Type a rough idea first, then let the enhancer upgrade it.",
      400,
      "prompt_too_short",
    );
  }

  if (text.length > MAX_PROMPT_LENGTH) {
    return errorResponse(
      `Keep the idea under ${MAX_PROMPT_LENGTH} characters so it can be upgraded cleanly.`,
      400,
      "prompt_too_long",
    );
  }

  try {
    const enhanced = await enhanceChatPrompt({
      text,
      model: modelId,
      signal: request.signal,
      userKeys: readUserKeys(request),
    });

    return NextResponse.json(
      {
        text: enhanced.text,
        model: enhanced.model,
        fallback: enhanced.fallback,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error(
      "[OmniMind] Magic Prompt Enhancer failed:",
      error instanceof Error ? error.message : error,
    );

    return errorResponse(
      "The enhancer could not rewrite that idea. Your text is unchanged — try again in a moment.",
      502,
      "enhance_failed",
    );
  }
}
