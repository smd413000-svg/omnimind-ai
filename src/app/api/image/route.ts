import { NextResponse } from "next/server";
import {
  generateImage,
  ImageRequestError,
} from "@/lib/server/image";
import {
  DEFAULT_IMAGE_MODEL_ID,
  isImageModelId,
} from "@/lib/image-models";
import { readUserKeys } from "@/lib/server/user-keys";

export const maxDuration = 120;

const MAX_PROMPT_LENGTH = 1200;
const MAX_REFERENCE_LENGTH = 14_000_000;
const MAX_BODY_BYTES = 16_000_000;
const MIN_DIMENSION = 256;
const MAX_DIMENSION = 1536;
const DEFAULT_DIMENSION = 1024;

function errorResponse(message: string, status: number, code: string) {
  return NextResponse.json({ error: message, code }, { status });
}

function clampDimension(value: unknown, fallback: number) {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;

  const rounded = Math.round(value / 8) * 8;

  return Math.min(MAX_DIMENSION, Math.max(MIN_DIMENSION, rounded));
}

export async function POST(request: Request) {
  const contentLength = Number(request.headers.get("content-length") || "0");

  if (contentLength > MAX_BODY_BYTES) {
    return errorResponse(
      "That reference image is too large. Choose an image under 12 MB.",
      413,
      "payload_too_large",
    );
  }

  let payload: unknown;

  try {
    payload = await request.json();
  } catch {
    return errorResponse(
      "Send a JSON body with a prompt and optional reference image.",
      400,
      "bad_json",
    );
  }

  const body = (payload ?? {}) as Record<string, unknown>;
  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";

  if (prompt.length < 2) {
    return errorResponse(
      "Describe the image you want, then generate.",
      400,
      "bad_prompt",
    );
  }

  if (prompt.length > MAX_PROMPT_LENGTH) {
    return errorResponse(
      `Keep the prompt under ${MAX_PROMPT_LENGTH} characters.`,
      400,
      "prompt_too_long",
    );
  }

  const width = clampDimension(body.width, DEFAULT_DIMENSION);
  const height = clampDimension(body.height, DEFAULT_DIMENSION);

  const referenceImage =
    typeof body.referenceImage === "string" && body.referenceImage.length > 0
      ? body.referenceImage
      : undefined;

  if (referenceImage) {
    if (!/^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(referenceImage)) {
      return errorResponse(
        "Upload a PNG, JPG, WebP, or GIF reference image.",
        400,
        "bad_reference",
      );
    }

    if (referenceImage.length > MAX_REFERENCE_LENGTH) {
      return errorResponse(
        "That reference image is too large. Choose an image under 12 MB.",
        413,
        "reference_too_large",
      );
    }
  }

  const rawStrength = typeof body.strength === "number" ? body.strength : 0.6;
  const strength = Math.min(
    1,
    Math.max(0, Number.isFinite(rawStrength) ? rawStrength : 0.6),
  );

  const rawSeed = typeof body.seed === "number" ? Math.floor(body.seed) : NaN;
  const seed =
    Number.isFinite(rawSeed) && rawSeed >= 0
      ? rawSeed % 2_147_483_647
      : Math.floor(Math.random() * 2_147_483_647);

  const negativePrompt =
    typeof body.negativePrompt === "string"
      ? body.negativePrompt.trim().slice(0, 400)
      : undefined;

  const model = isImageModelId(body.model)
    ? body.model
    : DEFAULT_IMAGE_MODEL_ID;
  const userKeys = readUserKeys(request);

  try {
    const image = await generateImage({
      prompt,
      negativePrompt,
      width,
      height,
      seed,
      referenceImage,
      strength,
      signal: request.signal,
      model,
      hfToken: userKeys.hf,
      pollinationsKey: userKeys.pollinations,
    });

    const imageBytes = new Uint8Array(image.bytes.byteLength);

    imageBytes.set(image.bytes);

    return new Response(new Blob([imageBytes], { type: image.contentType }), {
      headers: {
        "Content-Type": image.contentType,
        "Content-Length": String(image.bytes.byteLength),
        "Cache-Control": "no-store",
        "X-OmniMind-Image-Provider": image.provider,
        "X-OmniMind-Image-Model": image.model,
        "X-OmniMind-Image-Watermark": image.watermarkFree ? "none" : "possible",
      },
    });
  } catch (error) {
    console.error(
      "[OmniMind] Image request failed:",
      error instanceof Error ? error.message : error,
    );

    if (error instanceof ImageRequestError) {
      return errorResponse(error.message, error.status, error.code);
    }

    return errorResponse(
      "Image generation failed. Please try again.",
      502,
      "image_failed",
    );
  }
}
