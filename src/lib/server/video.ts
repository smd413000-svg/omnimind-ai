export type VideoProvider = "huggingface-space";

export type GeneratedVideo = {
  bytes: Uint8Array;
  contentType: string;
  provider: VideoProvider;
  model: string;
  duration: number;
};

export type GenerateVideoOptions = {
  prompt: string;
  negativePrompt: string;
  width: number;
  height: number;
  duration: number;
  seed: number;
  signal?: AbortSignal;
  hfToken?: string;
};

export class VideoRequestError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 502, code = "video_failed") {
    super(message);
    this.name = "VideoRequestError";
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

const CALL_TIMEOUT_MS = 20_000;
const STREAM_TIMEOUT_MS = 85_000;
const DOWNLOAD_TIMEOUT_MS = 30_000;
const MAX_VIDEO_BYTES = 60 * 1024 * 1024;

type VideoSpace = {
  id: string;
  api: string;
  model: string;
  build: (options: GenerateVideoOptions) => unknown[];
};

/**
 * Free, public ZeroGPU Spaces that run LTX-Video on Hugging Face hardware.
 * The official Space is tried first; the community Space covers cold starts
 * and temporary GPU quota limits. No paid inference credits are required.
 */
const VIDEO_SPACES: VideoSpace[] = [
  {
    id: "Lightricks/ltx-video-distilled",
    api: "text_to_video",
    model: "LTX Video 0.9.8",
    build: (options) => [
      options.prompt,
      options.negativePrompt,
      null,
      null,
      options.height,
      options.width,
      "text-to-video",
      options.duration,
      9,
      options.seed,
      true,
      3,
      true,
    ],
  },
  {
    id: "DeepRat/LTX-Video-ZeroGPU-Optimized",
    api: "text_to_video",
    model: "LTX Video · ZeroGPU",
    build: (options) => [
      options.prompt,
      options.negativePrompt,
      null,
      null,
      options.height,
      options.width,
      "text-to-video",
      options.duration,
      9,
      options.seed,
      true,
      3,
      true,
      false,
    ],
  },
];

function getHfToken() {
  return process.env.HF_TOKEN?.trim() || "";
}

function spaceHost(spaceId: string) {
  return `https://${spaceId.toLowerCase().replace(/[./_]/g, "-")}.hf.space`;
}

function withTimeout(signal: AbortSignal | undefined, timeoutMs: number) {
  const timeout = AbortSignal.timeout(timeoutMs);

  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) {
    throw new UpstreamError(499, "The video request was cancelled.");
  }
}

async function safeText(response: Response) {
  try {
    return (await response.text()).slice(0, 600).replace(/\s+/g, " ").trim();
  } catch {
    return "";
  }
}

function toUpstreamError(error: unknown, fallback = "The video provider failed.") {
  if (error instanceof UpstreamError) return error;

  if (error instanceof Error) {
    if (error.name === "AbortError" || error.name === "TimeoutError") {
      return new UpstreamError(504, "The free video GPU timed out.");
    }

    return new UpstreamError(502, error.message || fallback);
  }

  return new UpstreamError(502, fallback);
}

function isBusyError(error: UpstreamError) {
  const message = error.message.toLowerCase();

  return (
    [402, 429, 503].includes(error.status) ||
    message.includes("quota") ||
    message.includes("gpu") ||
    message.includes("busy") ||
    message.includes("queue") ||
    message.includes("not enough") ||
    message.includes("exceeded") ||
    message.includes("capacity")
  );
}

function looksLikeMp4(bytes: Uint8Array) {
  if (bytes.byteLength < 12) return false;

  const marker = String.fromCharCode(
    bytes[4],
    bytes[5],
    bytes[6],
    bytes[7],
  );

  return marker === "ftyp";
}

function collectVideoUrls(value: unknown, urls: string[]) {
  if (!value) return;

  if (Array.isArray(value)) {
    for (const item of value) collectVideoUrls(item, urls);
    return;
  }

  if (typeof value !== "object") return;

  const record = value as Record<string, unknown>;
  const url = record.url;

  if (
    typeof url === "string" &&
    url.startsWith("http") &&
    /\.(mp4|webm|mov)(\?|$)/i.test(url)
  ) {
    urls.push(url);
  }

  for (const item of Object.values(record)) {
    collectVideoUrls(item, urls);
  }
}

function parseVideoStream(text: string) {
  const urls: string[] = [];
  let eventName = "";
  let errorMessage = "";

  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith("event:")) {
      eventName = line.slice(6).trim();
      continue;
    }

    if (!line.startsWith("data:")) continue;

    const raw = line.slice(5).trim();

    if (!raw) continue;

    if (raw === "null") {
      if (eventName === "error") {
        errorMessage =
          "The free Hugging Face video Space reported an error. Its GPU may be at capacity.";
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
      errorMessage =
        typeof parsed === "string"
          ? parsed
          : JSON.stringify(parsed).slice(0, 300);
      continue;
    }

    collectVideoUrls(parsed, urls);
  }

  if (urls.length === 0) {
    throw new UpstreamError(
      502,
      errorMessage || "The Hugging Face Space returned no video.",
    );
  }

  return urls[urls.length - 1];
}

async function fetchVideoBytes(url: string, signal?: AbortSignal) {
  let response: Response;

  try {
    response = await fetch(url, {
      cache: "no-store",
      headers: { Accept: "video/mp4,video/webm,*/*" },
      signal: withTimeout(signal, DOWNLOAD_TIMEOUT_MS),
    });
  } catch (error) {
    throw toUpstreamError(error, "The generated video could not be downloaded.");
  }

  if (!response.ok) {
    throw new UpstreamError(
      response.status,
      (await safeText(response)) || "The generated video could not be downloaded.",
    );
  }

  const contentType = (response.headers.get("content-type") || "").toLowerCase();
  const bytes = new Uint8Array(await response.arrayBuffer());

  if (bytes.byteLength < 2_000) {
    throw new UpstreamError(502, "The video provider returned an empty clip.");
  }

  if (bytes.byteLength > MAX_VIDEO_BYTES) {
    throw new UpstreamError(502, "The video provider returned an oversized clip.");
  }

  if (
    !contentType.startsWith("video/") &&
    contentType !== "application/octet-stream" &&
    !looksLikeMp4(bytes)
  ) {
    throw new UpstreamError(502, "The video provider returned a non-video response.");
  }

  return {
    bytes,
    contentType: contentType.startsWith("video/")
      ? contentType
      : looksLikeMp4(bytes)
        ? "video/mp4"
        : "video/webm",
  };
}

async function callVideoSpace(
  space: VideoSpace,
  options: GenerateVideoOptions,
): Promise<GeneratedVideo> {
  const host = spaceHost(space.id);
  const token = options.hfToken?.trim() || getHfToken();
  const authHeaders: Record<string, string> = token
    ? { Authorization: `Bearer ${token}` }
    : {};
  let callResponse: Response;

  try {
    callResponse = await fetch(`${host}/gradio_api/call/${space.api}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...authHeaders,
      },
      body: JSON.stringify({ data: space.build(options) }),
      cache: "no-store",
      signal: withTimeout(options.signal, CALL_TIMEOUT_MS),
    });
  } catch (error) {
    throw toUpstreamError(error, "The free video Space could not be reached.");
  }

  if (!callResponse.ok) {
    throw new UpstreamError(
      callResponse.status,
      (await safeText(callResponse)) ||
        "The free video Space rejected the request.",
    );
  }

  const queue = (await callResponse.json()) as { event_id?: string };

  if (!queue.event_id) {
    throw new UpstreamError(502, "The free video Space did not queue the clip.");
  }

  let streamResponse: Response;

  try {
    streamResponse = await fetch(
      `${host}/gradio_api/call/${space.api}/${queue.event_id}`,
      {
        headers: { Accept: "text/event-stream", ...authHeaders },
        cache: "no-store",
        signal: withTimeout(options.signal, STREAM_TIMEOUT_MS),
      },
    );
  } catch (error) {
    throw toUpstreamError(
      error,
      "The free video GPU did not finish the clip in time.",
    );
  }

  if (!streamResponse.ok) {
    throw new UpstreamError(
      streamResponse.status,
      (await safeText(streamResponse)) ||
        "The free video Space could not stream the result.",
    );
  }

  const videoUrl = parseVideoStream(await streamResponse.text());

  const video = await fetchVideoBytes(videoUrl, options.signal);

  return {
    ...video,
    provider: "huggingface-space",
    model: space.model,
    duration: options.duration,
  };
}

export async function generateVideo(
  options: GenerateVideoOptions,
): Promise<GeneratedVideo> {
  throwIfAborted(options.signal);

  let lastError: UpstreamError | null = null;

  for (const space of VIDEO_SPACES) {
    throwIfAborted(options.signal);

    try {
      return await callVideoSpace(space, options);
    } catch (error) {
      lastError = toUpstreamError(
        error,
        "The free LTX-Video Space did not return a clip.",
      );
      console.warn(
        `[OmniMind] ${space.model} Space failed:`,
        lastError.message,
      );
    }
  }

  if (options.signal?.aborted) {
    throw new VideoRequestError(
      "The video request was cancelled.",
      499,
      "aborted",
    );
  }

  if (lastError && isBusyError(lastError)) {
    throw new VideoRequestError(
      "The free video GPU is busy right now. Your Cinema Director Prompt is ready below — copy it now, or try generating again in a minute.",
      503,
      "gpu_busy",
    );
  }

  throw new VideoRequestError(
    "The free video GPU could not render that clip. Your Cinema Director Prompt is saved below — try again in a moment or simplify the prompt.",
    502,
    "video_failed",
  );
}
