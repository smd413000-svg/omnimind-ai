import { NextResponse } from "next/server";
import {
  buildCinemaPrompt,
  CAMERA_MOVEMENTS,
  MAX_ENHANCED_PROMPT_LENGTH,
  MAX_VIDEO_PROMPT_LENGTH,
  VIDEO_ASPECTS,
  VIDEO_DURATION_SECONDS,
  VIDEO_MAX_DURATION_SECONDS,
  VIDEO_MIN_DURATION_SECONDS,
  VIDEO_NEGATIVE_PROMPT,
  type CameraMovementId,
  type VideoAspectId,
} from "@/lib/video";
import { enhanceCinemaPrompt } from "@/lib/server/video-prompt";
import { generateVideo, VideoRequestError } from "@/lib/server/video";
import { readUserKeys } from "@/lib/server/user-keys";

export const maxDuration = 180;

const MAX_BODY_BYTES = 32_000;

function errorResponse(
  message: string,
  status: number,
  code: string,
  extra?: Record<string, unknown>,
) {
  return NextResponse.json({ error: message, code, ...extra }, { status });
}

function isCamera(value: unknown): value is CameraMovementId {
  return (
    typeof value === "string" &&
    CAMERA_MOVEMENTS.some((option) => option.id === value)
  );
}

function isAspect(value: unknown): value is VideoAspectId {
  return (
    typeof value === "string" &&
    VIDEO_ASPECTS.some((option) => option.id === value)
  );
}

export async function POST(request: Request) {
  const contentLength = Number(request.headers.get("content-length") || "0");

  if (contentLength > MAX_BODY_BYTES) {
    return errorResponse(
      "That request is too large. Keep the scene prompt short.",
      413,
      "payload_too_large",
    );
  }

  let payload: unknown;

  try {
    payload = await request.json();
  } catch {
    return errorResponse(
      "Send a JSON body with a prompt, camera move, and aspect ratio.",
      400,
      "bad_json",
    );
  }

  const body = (payload ?? {}) as Record<string, unknown>;
  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  const camera = isCamera(body.camera) ? body.camera : "smooth-pan";
  const aspect = isAspect(body.aspect) ? body.aspect : "landscape";

  if (prompt.length < 2) {
    return errorResponse(
      "Describe the scene you want to direct, then generate.",
      400,
      "bad_prompt",
    );
  }

  if (prompt.length > MAX_VIDEO_PROMPT_LENGTH) {
    return errorResponse(
      `Keep the prompt under ${MAX_VIDEO_PROMPT_LENGTH} characters.`,
      400,
      "prompt_too_long",
    );
  }

  const rawDuration =
    typeof body.duration === "number" ? body.duration : VIDEO_DURATION_SECONDS;
  const duration = Math.min(
    VIDEO_MAX_DURATION_SECONDS,
    Math.max(
      VIDEO_MIN_DURATION_SECONDS,
      Math.round(
        (Number.isFinite(rawDuration) ? rawDuration : VIDEO_DURATION_SECONDS) * 10,
      ) / 10,
    ),
  );

  const rawSeed = typeof body.seed === "number" ? Math.floor(body.seed) : NaN;
  const seed =
    Number.isFinite(rawSeed) && rawSeed >= 0
      ? rawSeed % 2_147_483_647
      : Math.floor(Math.random() * 2_147_483_647);

  const ratio =
    VIDEO_ASPECTS.find((option) => option.id === aspect) ?? VIDEO_ASPECTS[0];
  const userKeys = readUserKeys(request);

  const clientPrompt =
    typeof body.enhancedPrompt === "string"
      ? body.enhancedPrompt.trim().slice(0, MAX_ENHANCED_PROMPT_LENGTH)
      : "";

  let directorPrompt: string;
  let enhancer = "Local director";

  if (clientPrompt.length >= 40) {
    directorPrompt = clientPrompt;
    enhancer = "Pre-enhanced";
  } else if (body.enhance === true) {
    const enhanced = await enhanceCinemaPrompt({
      prompt,
      camera,
      signal: request.signal,
      userKeys,
    });

    directorPrompt = enhanced.prompt;
    enhancer = enhanced.model;
  } else {
    directorPrompt = buildCinemaPrompt(prompt, camera);
  }

  try {
    const video = await generateVideo({
      prompt: directorPrompt,
      negativePrompt: VIDEO_NEGATIVE_PROMPT,
      width: ratio.width,
      height: ratio.height,
      duration,
      seed,
      signal: request.signal,
      hfToken: userKeys.hf,
    });

    const videoBytes = new Uint8Array(video.bytes.byteLength);

    videoBytes.set(video.bytes);

    return new Response(new Blob([videoBytes], { type: video.contentType }), {
      headers: {
        "Content-Type": video.contentType,
        "Content-Length": String(video.bytes.byteLength),
        "Cache-Control": "no-store",
        "X-OmniMind-Video-Provider": video.provider,
        "X-OmniMind-Video-Model": video.model,
        "X-OmniMind-Video-Duration": String(video.duration),
        "X-OmniMind-Video-Aspect": aspect,
        "X-OmniMind-Video-Camera": camera,
        "X-OmniMind-Video-Enhanced": enhancer,
      },
    });
  } catch (error) {
    console.error(
      "[OmniMind] Video request failed:",
      error instanceof Error ? error.message : error,
    );

    if (error instanceof VideoRequestError) {
      return errorResponse(error.message, error.status, error.code, {
        directorPrompt,
        camera,
        aspect,
        enhancedBy: enhancer,
      });
    }

    return errorResponse(
      "Video generation failed. Your Cinema Director Prompt is ready below — try again in a moment.",
      502,
      "video_failed",
      { directorPrompt, camera, aspect, enhancedBy: enhancer },
    );
  }
}
