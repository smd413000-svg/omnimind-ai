import { NextResponse } from "next/server";
import {
  CAMERA_MOVEMENTS,
  MAX_VIDEO_PROMPT_LENGTH,
  type CameraMovementId,
} from "@/lib/video";
import { enhanceCinemaPrompt } from "@/lib/server/video-prompt";
import { readUserKeys } from "@/lib/server/user-keys";

export const maxDuration = 45;

const MAX_BODY_BYTES = 16_000;

function isCamera(value: unknown): value is CameraMovementId {
  return (
    typeof value === "string" &&
    CAMERA_MOVEMENTS.some((option) => option.id === value)
  );
}

export async function POST(request: Request) {
  const contentLength = Number(request.headers.get("content-length") || "0");

  if (contentLength > MAX_BODY_BYTES) {
    return NextResponse.json(
      { error: "That request is too large.", code: "payload_too_large" },
      { status: 413 },
    );
  }

  let payload: unknown;

  try {
    payload = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Send a JSON body with a prompt and camera move.", code: "bad_json" },
      { status: 400 },
    );
  }

  const body = (payload ?? {}) as Record<string, unknown>;
  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  const camera = isCamera(body.camera) ? body.camera : "smooth-pan";

  if (prompt.length < 2) {
    return NextResponse.json(
      { error: "Describe the scene first, then enhance it.", code: "bad_prompt" },
      { status: 400 },
    );
  }

  if (prompt.length > MAX_VIDEO_PROMPT_LENGTH) {
    return NextResponse.json(
      {
        error: `Keep the prompt under ${MAX_VIDEO_PROMPT_LENGTH} characters.`,
        code: "prompt_too_long",
      },
      { status: 400 },
    );
  }

  const enhanced = await enhanceCinemaPrompt({
    prompt,
    camera,
    signal: request.signal,
    userKeys: readUserKeys(request),
  });

  return NextResponse.json(
    {
      prompt: enhanced.prompt,
      model: enhanced.model,
      fallback: enhanced.fallback,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
