import { NextResponse } from "next/server";
import {
  clampVoiceSpeed,
  isVoicePresetId,
  MAX_CLONE_TEXT,
  MAX_VOICE_REFERENCE_BYTES,
  MAX_VOICE_TEXT,
  referenceExtension,
} from "@/lib/voice";
import {
  generateVoice,
  VoiceRequestError,
  type VoiceReference,
} from "@/lib/server/voice";
import { readUserKeys } from "@/lib/server/user-keys";

export const maxDuration = 120;

const MAX_BODY_BYTES = 12_000_000;
const DATA_URL_PATTERN =
  /^data:(audio\/[a-zA-Z0-9.+-]+|video\/webm);base64,([A-Za-z0-9+/=\s]+)$/;

function errorResponse(
  message: string,
  status: number,
  code: string,
  headers?: Record<string, string>,
) {
  return NextResponse.json({ error: message, code }, { status, headers });
}

function parseReference(value: unknown): VoiceReference | null {
  if (!value || typeof value !== "object") return null;

  const record = value as {
    name?: unknown;
    dataUrl?: unknown;
  };
  const dataUrl = typeof record.dataUrl === "string" ? record.dataUrl.trim() : "";
  const match = DATA_URL_PATTERN.exec(dataUrl);

  if (!match) return null;

  const mimeType = match[1].toLowerCase();
  const base64 = match[2].replace(/\s+/g, "");
  const estimatedBytes = Math.floor((base64.length * 3) / 4);

  if (estimatedBytes <= 0 || estimatedBytes > MAX_VOICE_REFERENCE_BYTES) {
    return null;
  }

  const bytes = new Uint8Array(Buffer.from(base64, "base64"));

  return {
    bytes,
    mimeType,
    filename: `reference.${referenceExtension(mimeType)}`,
  };
}

export async function POST(request: Request) {
  const declaredLength = Number(request.headers.get("content-length") ?? "");

  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return errorResponse(
      "That reference clip is too large. Choose an audio file under 8 MB.",
      413,
      "payload_too_large",
    );
  }

  let payload: unknown;

  try {
    payload = await request.json();
  } catch {
    return errorResponse(
      "Send a JSON body with a script and voice settings.",
      400,
      "bad_json",
    );
  }

  const body = (payload ?? {}) as Record<string, unknown>;
  const mode = body.mode === "clone" ? "clone" : "preset";
  const text = typeof body.text === "string" ? body.text.trim() : "";
  const maxText = mode === "clone" ? MAX_CLONE_TEXT : MAX_VOICE_TEXT;

  if (!text) {
    return errorResponse(
      "Write the script you want spoken, then generate.",
      400,
      "bad_text",
    );
  }

  if (text.length > maxText) {
    return errorResponse(
      `Keep the ${mode === "clone" ? "clone script" : "voiceover"} under ${maxText} characters.`,
      400,
      "text_too_long",
    );
  }

  const speed = clampVoiceSpeed(body.speed);
  let reference: VoiceReference | null = null;

  if (mode === "clone") {
    reference = parseReference(body.reference);

    if (!reference) {
      return errorResponse(
        "Add a reference clip (WAV, MP3, M4A, or WebM up to 8 MB) and try again.",
        400,
        "bad_reference",
      );
    }
  }

  const preset = isVoicePresetId(body.preset) ? body.preset : "aria";
  const userKeys = readUserKeys(request);

  try {
    const voice = await generateVoice({
      mode,
      text,
      preset,
      speed,
      reference: reference ?? undefined,
      signal: request.signal,
      hfToken: userKeys.hf,
    });
    const audioBytes = new Uint8Array(voice.bytes.byteLength);

    audioBytes.set(voice.bytes);

    return new Response(new Blob([audioBytes], { type: voice.contentType }), {
      headers: {
        "Content-Type": voice.contentType,
        "Content-Length": String(voice.bytes.byteLength),
        "Cache-Control": "no-store",
        "X-OmniMind-Voice-Provider": voice.provider,
        "X-OmniMind-Voice-Model": voice.model,
        "X-OmniMind-Voice-Preset": mode === "clone" ? "clone" : preset,
      },
    });
  } catch (error) {
    console.error(
      "[OmniMind] Voice request failed:",
      error instanceof Error ? error.message : error,
    );

    if (error instanceof VoiceRequestError) {
      return errorResponse(error.message, error.status, error.code);
    }

    return errorResponse(
      "The free voice queue is busy right now. Try again in a few seconds, or add your own Hugging Face token in Settings.",
      503,
      "voice_busy",
      { "Retry-After": "10" },
    );
  }
}
