import type { VoicePresetId } from "@/lib/voice";

export type VoiceProvider = "kokoro" | "edge-tts" | "chatterbox";

export type GeneratedVoice = {
  bytes: Uint8Array;
  contentType: string;
  provider: VoiceProvider;
  model: string;
};

export type VoiceReference = {
  bytes: Uint8Array;
  mimeType: string;
  filename: string;
};

export type GenerateVoiceOptions = {
  mode: "preset" | "clone";
  text: string;
  preset?: VoicePresetId;
  speed: number;
  reference?: VoiceReference;
  signal?: AbortSignal;
  hfToken?: string;
};

export class VoiceRequestError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 502, code = "voice_failed") {
    super(message);
    this.name = "VoiceRequestError";
    this.status = status;
    this.code = code;
  }
}

class UpstreamError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "UpstreamError";
    this.status = status;
  }
}

const KOKORO_HOST = "https://remsky-kokoro-tts-zero.hf.space";
const EDGE_HOST = "https://innoai-edge-tts-text-to-speech.hf.space";
const CHATTERBOX_HOST = "https://resembleai-chatterbox.hf.space";
const CHATTERBOX_MULTILINGUAL_HOST =
  "https://resembleai-chatterbox-multilingual-tts.hf.space";

const SPACE_CALL_TIMEOUT_MS = 25_000;
const PRESET_TIMEOUT_MS = 90_000;
const CLONE_TIMEOUT_MS = 130_000;

const KOKORO_VOICES: Record<VoicePresetId, string> = {
  aria: "af_heart",
  orion: "am_onyx",
  nova: "af_nova",
  atlas: "am_michael",
};

const EDGE_VOICES: Record<VoicePresetId, string> = {
  aria: "en-US-AriaNeural - en-US (Female)",
  orion: "en-US-BrianNeural - en-US (Male)",
  nova: "en-US-AvaNeural - en-US (Female)",
  atlas: "en-US-AndrewNeural - en-US (Male)",
};

function getHfToken() {
  return process.env.HF_TOKEN?.trim() || "";
}

function authHeaders(token?: string): Record<string, string> {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function withTimeout(signal: AbortSignal | undefined, timeoutMs: number) {
  const timeout = AbortSignal.timeout(timeoutMs);

  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) {
    throw new UpstreamError(499, "The voice request was cancelled.");
  }
}

async function safeText(response: Response) {
  try {
    return (await response.text()).slice(0, 500).replace(/\s+/g, " ").trim();
  } catch {
    return "";
  }
}

function toUpstreamError(error: unknown, fallback: string) {
  if (error instanceof UpstreamError) return error;

  if (error instanceof Error) {
    if (error.name === "AbortError" || error.name === "TimeoutError") {
      return new UpstreamError(504, "The free voice Space timed out.");
    }

    return new UpstreamError(502, error.message || fallback);
  }

  return new UpstreamError(502, fallback);
}

type FileData = {
  url?: string;
  path?: string;
  mime_type?: string | null;
  orig_name?: string | null;
};

function findAudioFile(value: unknown): FileData | null {
  if (!value) return null;

  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findAudioFile(item);
      if (found) return found;
    }
    return null;
  }

  if (typeof value === "object") {
    const record = value as Record<string, unknown>;

    if (typeof record.url === "string" && /^https?:\/\//.test(record.url)) {
      const path =
        typeof record.path === "string" ? record.path : record.url;
      const looksLikeAudio = /\.(wav|mp3|ogg|m4a|flac|aac|opus)(\?|$)/i.test(
        path,
      );
      const isGradioFile = Boolean(record.meta);

      if (looksLikeAudio || isGradioFile) {
        return {
          url: record.url,
          path,
          mime_type:
            typeof record.mime_type === "string" ? record.mime_type : null,
          orig_name:
            typeof record.orig_name === "string" ? record.orig_name : null,
        };
      }
    }

    for (const item of Object.values(record)) {
      const found = findAudioFile(item);
      if (found) return found;
    }
  }

  return null;
}

function parseGradioStream(text: string) {
  let eventName = "";
  let errorMessage = "";
  let result: unknown[] | null = null;

  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith("event:")) {
      eventName = line.slice(6).trim();
      continue;
    }

    if (!line.startsWith("data:")) continue;

    const raw = line.slice(5).trim();

    if (!raw || raw === "null") {
      if (eventName === "error" && !errorMessage) {
        errorMessage =
          "The free voice Space reported an error. It may be out of GPU quota.";
      }
      continue;
    }

    let parsed: unknown;

    try {
      parsed = JSON.parse(raw);
    } catch {
      continue;
    }

    if (eventName === "error") {
      const detail =
        typeof parsed === "string"
          ? parsed
          : (parsed as { error?: unknown })?.error;
      errorMessage =
        typeof detail === "string"
          ? detail.slice(0, 300)
          : JSON.stringify(parsed).slice(0, 300);
      continue;
    }

    if (Array.isArray(parsed)) result = parsed;
  }

  if (!result) {
    throw new UpstreamError(
      502,
      errorMessage || "The free voice Space returned no audio.",
    );
  }

  return result;
}

function delay(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }

    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);

    function onAbort() {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    }

    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

async function submitGradioCall(
  host: string,
  apiName: string,
  data: unknown[],
  timeoutMs: number,
  signal: AbortSignal | undefined,
  token: string | undefined,
) {
  const route = apiName.replace(/^\/+/, "");
  let callResponse: Response;

  try {
    callResponse = await fetch(`${host}/gradio_api/call/${route}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders(token) },
      body: JSON.stringify({ data }),
      cache: "no-store",
      signal: withTimeout(signal, SPACE_CALL_TIMEOUT_MS),
    });
  } catch (error) {
    throw toUpstreamError(error, "The free voice Space could not be reached.");
  }

  if (!callResponse.ok) {
    throw new UpstreamError(
      callResponse.status,
      (await safeText(callResponse)) ||
        "The free voice Space rejected the request.",
    );
  }

  const queue = (await callResponse.json()) as { event_id?: string };

  if (!queue.event_id) {
    throw new UpstreamError(502, "The free voice Space did not queue the job.");
  }

  let streamResponse: Response;

  try {
    streamResponse = await fetch(
      `${host}/gradio_api/call/${route}/${queue.event_id}`,
      {
        headers: {
          Accept: "text/event-stream",
          ...authHeaders(token),
        },
        cache: "no-store",
        signal: withTimeout(signal, timeoutMs),
      },
    );
  } catch (error) {
    throw toUpstreamError(error, "The free voice Space timed out.");
  }

  if (!streamResponse.ok) {
    throw new UpstreamError(
      streamResponse.status,
      (await safeText(streamResponse)) ||
        "The free voice Space could not stream the result.",
    );
  }

  return parseGradioStream(await streamResponse.text());
}

/** Retry once without the token when a stale or invalid key is rejected. */
async function callGradio(
  host: string,
  apiName: string,
  data: unknown[],
  timeoutMs: number,
  signal: AbortSignal | undefined,
  token: string | undefined,
) {
  try {
    return await submitGradioCall(host, apiName, data, timeoutMs, signal, token);
  } catch (error) {
    const upstream = toUpstreamError(error, "The free voice Space failed.");

    if (token && (upstream.status === 401 || upstream.status === 403)) {
      return submitGradioCall(host, apiName, data, timeoutMs, signal, undefined);
    }

    throw upstream;
  }
}

function sniffAudioType(bytes: Uint8Array, url: string, contentType: string) {
  if (contentType.startsWith("audio/")) return contentType;

  const magic = new TextDecoder("latin1").decode(bytes.slice(0, 12));

  if (magic.startsWith("RIFF")) return "audio/wav";
  if (magic.startsWith("ID3") || (bytes[0] === 0xff && bytes[1] === 0xfb)) {
    return "audio/mpeg";
  }
  if (magic.startsWith("OggS")) return "audio/ogg";
  if (magic.startsWith("fLaC")) return "audio/flac";
  if (magic.slice(4, 8) === "ftyp") return "audio/mp4";

  if (/\.mp3(\?|$)/i.test(url)) return "audio/mpeg";
  if (/\.ogg(\?|$)/i.test(url)) return "audio/ogg";
  if (/\.m4a(\?|$)/i.test(url)) return "audio/mp4";

  return "audio/wav";
}

async function fetchAudio(
  url: string,
  signal: AbortSignal | undefined,
  timeoutMs: number,
) {
  let response: Response;

  try {
    response = await fetch(url, {
      cache: "no-store",
      signal: withTimeout(signal, timeoutMs),
    });
  } catch (error) {
    throw toUpstreamError(error, "The generated audio could not be downloaded.");
  }

  if (!response.ok) {
    throw new UpstreamError(
      response.status,
      (await safeText(response)) || "The generated audio could not be downloaded.",
    );
  }

  const bytes = new Uint8Array(await response.arrayBuffer());
  const header = (response.headers.get("content-type") || "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  const contentType = sniffAudioType(bytes, url, header);

  if (bytes.byteLength < 512) {
    throw new UpstreamError(502, "The free voice Space returned empty audio.");
  }

  return { bytes, contentType };
}

function audioFromResult(
  result: unknown[],
  signal: AbortSignal | undefined,
  timeoutMs: number,
) {
  const file = findAudioFile(result);

  if (!file?.url) {
    throw new UpstreamError(502, "The free voice Space returned no audio.");
  }

  return fetchAudio(file.url, signal, timeoutMs);
}

async function uploadReference(
  host: string,
  reference: VoiceReference,
  signal: AbortSignal | undefined,
  token: string | undefined,
) {
  const form = new FormData();
  const bytes = new Uint8Array(reference.bytes.byteLength);

  bytes.set(reference.bytes);
  form.append(
    "files",
    new Blob([bytes], { type: reference.mimeType }),
    reference.filename,
  );

  let response: Response;

  try {
    response = await fetch(
      `${host}/gradio_api/upload?upload_id=${crypto.randomUUID()}`,
      {
        method: "POST",
        headers: authHeaders(token),
        body: form,
        cache: "no-store",
        signal: withTimeout(signal, SPACE_CALL_TIMEOUT_MS),
      },
    );
  } catch (error) {
    throw toUpstreamError(error, "The reference clip could not be uploaded.");
  }

  if (!response.ok) {
    throw new UpstreamError(
      response.status,
      (await safeText(response)) ||
        "The reference clip could not be uploaded.",
    );
  }

  const paths = (await response.json()) as unknown;

  if (!Array.isArray(paths) || typeof paths[0] !== "string") {
    throw new UpstreamError(
      502,
      "The free voice Space did not accept the reference clip.",
    );
  }

  return paths[0];
}

function fileData(path: string, filename: string) {
  return {
    path,
    orig_name: filename,
    meta: { _type: "gradio.FileData" },
  };
}

async function presetVoice(
  options: GenerateVoiceOptions,
  preset: VoicePresetId,
  token: string,
): Promise<GeneratedVoice> {
  const attempts: Array<{
    host: string;
    api: string;
    model: string;
    provider: VoiceProvider;
    data: unknown[];
    timeoutMs: number;
  }> = [
    {
      host: KOKORO_HOST,
      api: "generate_speech_from_ui",
      model: "Kokoro-82M",
      provider: "kokoro",
      data: [options.text, [KOKORO_VOICES[preset]], options.speed],
      timeoutMs: PRESET_TIMEOUT_MS,
    },
    {
      host: EDGE_HOST,
      api: "tts_interface",
      model: "Edge Neural TTS",
      provider: "edge-tts",
      data: [
        options.text,
        EDGE_VOICES[preset],
        Math.round((options.speed - 1) * 100),
        0,
      ],
      timeoutMs: PRESET_TIMEOUT_MS,
    },
  ];

  let lastError: UpstreamError | null = null;

  for (const attempt of attempts) {
    throwIfAborted(options.signal);

    try {
      const result = await callGradio(
        attempt.host,
        attempt.api,
        attempt.data,
        attempt.timeoutMs,
        options.signal,
        token,
      );
      const audio = await audioFromResult(
        result,
        options.signal,
        PRESET_TIMEOUT_MS,
      );

      return {
        ...audio,
        provider: attempt.provider,
        model: attempt.model,
      };
    } catch (error) {
      lastError = toUpstreamError(
        error,
        "The free voice Space did not return audio.",
      );
      console.warn(
        `[OmniMind] ${attempt.model} voice failed:`,
        lastError.message,
      );
    }
  }

  throw (
    lastError ??
    new UpstreamError(502, "The free voice Space did not return audio.")
  );
}

async function cloneVoice(
  options: GenerateVoiceOptions,
  reference: VoiceReference,
  token: string,
): Promise<GeneratedVoice> {
  const seed = Math.floor(Math.random() * 2_147_483_647);
  const attempts: Array<{
    host: string;
    api: string;
    model: string;
    build: (path: string) => unknown[];
  }> = [
    {
      host: CHATTERBOX_HOST,
      api: "generate_tts_audio",
      model: "Chatterbox (Resemble AI)",
      build: (path) => [
        options.text,
        fileData(path, reference.filename),
        0.5,
        0.8,
        seed,
        0.5,
        true,
      ],
    },
    {
      host: CHATTERBOX_MULTILINGUAL_HOST,
      api: "generate_tts_audio",
      model: "Chatterbox Multilingual",
      build: (path) => [
        options.text,
        "en",
        fileData(path, reference.filename),
        0.5,
        0.8,
        seed,
        0.5,
      ],
    },
  ];

  let lastError: UpstreamError | null = null;
  let uploadsFailed = 0;

  for (const attempt of attempts) {
    throwIfAborted(options.signal);

    try {
      const path = await uploadReference(
        attempt.host,
        reference,
        options.signal,
        token,
      );
      const result = await callGradio(
        attempt.host,
        attempt.api,
        attempt.build(path),
        CLONE_TIMEOUT_MS,
        options.signal,
        token,
      );
      const audio = await audioFromResult(result, options.signal, CLONE_TIMEOUT_MS);

      return {
        ...audio,
        provider: "chatterbox",
        model: attempt.model,
      };
    } catch (error) {
      const upstream = toUpstreamError(
        error,
        "The free cloning Space did not return audio.",
      );

      if (upstream.message.toLowerCase().includes("reference clip")) {
        uploadsFailed += 1;
      }

      lastError = upstream;
      console.warn(
        `[OmniMind] ${attempt.model} cloning failed:`,
        upstream.message,
      );
    }

    await delay(300, options.signal).catch(() => undefined);
  }

  if (uploadsFailed === attempts.length) {
    throw new VoiceRequestError(
      "That reference clip could not be used. Try a shorter WAV, MP3, or M4A sample.",
      422,
      "bad_reference",
    );
  }

  throw (
    lastError ??
    new UpstreamError(502, "The free cloning Space did not return audio.")
  );
}

export async function generateVoice(
  options: GenerateVoiceOptions,
): Promise<GeneratedVoice> {
  const token = options.hfToken?.trim() || getHfToken();

  throwIfAborted(options.signal);

  if (options.mode === "clone") {
    if (!options.reference) {
      throw new VoiceRequestError(
        "Add a reference clip before cloning a voice.",
        400,
        "bad_reference",
      );
    }

    return cloneVoice(options, options.reference, token);
  }

  const preset = options.preset ?? "aria";

  return presetVoice(options, preset, token);
}
