import {
  getImageModel,
  type ImageModelId,
} from "@/lib/image-models";

export type ImageProvider =
  | "huggingface"
  | "huggingface-space"
  | "pollinations";

export type GeneratedImage = {
  bytes: Uint8Array;
  contentType: string;
  provider: ImageProvider;
  model: string;
  watermarkFree: boolean;
};

export type GenerateImageOptions = {
  prompt: string;
  negativePrompt?: string;
  width: number;
  height: number;
  seed: number;
  referenceImage?: string;
  strength: number;
  signal?: AbortSignal;
  hfToken?: string;
  /** December 2026 Pollinations model id. Defaults to `flux`. */
  model?: ImageModelId;
  /** Visitor-supplied Pollinations key used only for this request. */
  pollinationsKey?: string;
};

export class ImageRequestError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 502, code = "image_failed") {
    super(message);
    this.name = "ImageRequestError";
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

const HF_ROUTER = "https://router.huggingface.co";
const HF_FAL_MODEL = "fal-ai/flux/schnell";
const HF_FAL_TIMEOUT_MS = 45_000;
const SPACE_CALL_TIMEOUT_MS = 30_000;
const SPACE_IMAGE_TIMEOUT_MS = 45_000;

const KONTEXT_SPACE = "black-forest-labs/FLUX.1-Kontext-Dev";
const PIX2PIX_SPACE = "timbrooks/instruct-pix2pix";

type TextSpace = {
  id: string;
  api: string;
  model: string;
  timeoutMs: number;
  build: (options: GenerateImageOptions) => unknown[];
};

/**
 * Free, public Hugging Face Spaces that run FLUX on ZeroGPU.
 * The official Space is tried first; the others cover cold starts and
 * temporary GPU quota limits.
 */
const TEXT_SPACES: TextSpace[] = [
  {
    id: "black-forest-labs/FLUX.1-schnell",
    api: "infer",
    model: "FLUX.1-schnell",
    timeoutMs: 30_000,
    build: (options) => [
      options.prompt,
      options.seed,
      false,
      options.width,
      options.height,
      4,
    ],
  },
  {
    id: "black-forest-labs/FLUX.1-dev",
    api: "infer",
    model: "FLUX.1-dev",
    timeoutMs: 60_000,
    build: (options) => [
      options.prompt,
      options.seed,
      false,
      options.width,
      options.height,
      3.5,
      28,
    ],
  },
];

type ReferenceImage = {
  mimeType: string;
  base64: string;
};

// If the account has no Inference Provider credits, remember it for a while
// so every generation does not pay the failed round-trip.
let hfProvidersDisabledUntil = 0;
let hfProvidersDisabledFor = "";

function getHfToken() {
  return process.env.HF_TOKEN?.trim() || "";
}

function parseDataUrl(value: string): ReferenceImage | null {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(
    value.trim(),
  );

  if (!match) return null;

  return {
    mimeType: match[1].toLowerCase(),
    base64: match[2].replace(/\s+/g, ""),
  };
}

function withTimeout(signal: AbortSignal | undefined, timeoutMs: number) {
  const timeout = AbortSignal.timeout(timeoutMs);

  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) {
    throw new UpstreamError(499, "The image request was cancelled.");
  }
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

async function safeText(response: Response) {
  try {
    return (await response.text()).slice(0, 600).replace(/\s+/g, " ").trim();
  } catch {
    return "";
  }
}

function toUpstreamError(
  error: unknown,
  fallback = "The image provider failed.",
) {
  if (error instanceof UpstreamError) return error;

  if (error instanceof Error) {
    if (error.name === "AbortError" || error.name === "TimeoutError") {
      return new UpstreamError(504, "The image provider timed out.");
    }

    return new UpstreamError(502, error.message || fallback);
  }

  return new UpstreamError(502, fallback);
}

async function fetchImageBytes(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  signal?: AbortSignal,
) {
  let response: Response;

  try {
    response = await fetch(url, {
      ...init,
      cache: "no-store",
      signal: withTimeout(signal, timeoutMs),
    });
  } catch (error) {
    throw toUpstreamError(error, "The image provider could not be reached.");
  }

  const contentType = (response.headers.get("content-type") || "").toLowerCase();

  if (!response.ok) {
    const detail = await safeText(response);
    throw new UpstreamError(
      response.status,
      detail || `The image provider returned status ${response.status}.`,
    );
  }

  if (!contentType.startsWith("image/")) {
    const detail = await safeText(response);
    throw new UpstreamError(
      502,
      detail || "The image provider returned a non-image response.",
    );
  }

  const bytes = new Uint8Array(await response.arrayBuffer());

  if (bytes.byteLength < 512) {
    throw new UpstreamError(502, "The image provider returned an empty image.");
  }

  return { bytes, contentType };
}

function canUseHfProviders(token: string) {
  return hfProvidersDisabledFor !== token || Date.now() >= hfProvidersDisabledUntil;
}

function markHfProvidersUnavailable(token: string, error: UpstreamError) {
  if ([401, 402, 403, 404, 410].includes(error.status)) {
    hfProvidersDisabledFor = token;
    hfProvidersDisabledUntil = Date.now() + 15 * 60 * 1000;
  }
}

/**
 * Hugging Face Inference Providers route FLUX through fal-ai. This path needs
 * pre-paid credits, so it is attempted first for accounts that have them and
 * skipped for 15 minutes after a billing/auth rejection.
 */
async function huggingFaceInferenceTextToImage(
  options: GenerateImageOptions,
  token: string,
) {
  const submitUrl = `${HF_ROUTER}/fal-ai/${HF_FAL_MODEL}?_subdomain=queue`;
  const payload = {
    prompt: options.prompt,
    image_size: { width: options.width, height: options.height },
    num_inference_steps: 4,
    num_images: 1,
    enable_safety_checker: false,
    seed: options.seed,
  };

  const response = await fetch(submitUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
    cache: "no-store",
    signal: withTimeout(options.signal, 20_000),
  });

  if (!response.ok) {
    const detail = await safeText(response);
    throw new UpstreamError(
      response.status,
      detail || `Hugging Face returned status ${response.status}.`,
    );
  }

  const queue = (await response.json()) as {
    request_id?: string;
    status?: string;
    response_url?: string;
  };

  if (!queue.response_url) {
    throw new UpstreamError(502, "Hugging Face did not queue the image.");
  }

  const parsed = new URL(queue.response_url);
  const base = `${parsed.protocol}//${parsed.host}${
    parsed.host === "router.huggingface.co" ? "/fal-ai" : ""
  }`;
  const modelId = parsed.pathname;
  const query = new URL(submitUrl).search;
  const statusUrl = `${base}${modelId}/status${query}`;
  const resultUrl = `${base}${modelId}${query}`;

  let status = queue.status ?? "IN_QUEUE";
  const deadline = Date.now() + HF_FAL_TIMEOUT_MS;

  while (status !== "COMPLETED") {
    throwIfAborted(options.signal);

    if (Date.now() > deadline) {
      throw new UpstreamError(504, "Hugging Face image generation timed out.");
    }

    await delay(900, options.signal);

    const statusResponse = await fetch(statusUrl, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: withTimeout(options.signal, 15_000),
    });

    if (!statusResponse.ok) {
      throw new UpstreamError(
        statusResponse.status,
        await safeText(statusResponse),
      );
    }

    const statusBody = (await statusResponse.json()) as { status?: string };
    status = statusBody.status ?? status;

    if (status === "FAILED") {
      throw new UpstreamError(502, "Hugging Face could not generate that image.");
    }
  }

  const resultResponse = await fetch(resultUrl, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
    signal: withTimeout(options.signal, 20_000),
  });

  if (!resultResponse.ok) {
    throw new UpstreamError(
      resultResponse.status,
      await safeText(resultResponse),
    );
  }

  const result = (await resultResponse.json()) as {
    images?: Array<{ url?: string }>;
  };
  const imageUrl = result.images?.[0]?.url;

  if (!imageUrl) {
    throw new UpstreamError(502, "Hugging Face returned no image.");
  }

  return fetchImageBytes(imageUrl, {}, SPACE_IMAGE_TIMEOUT_MS, options.signal);
}

function spaceHost(spaceId: string) {
  return `https://${spaceId.toLowerCase().replace(/[./_]/g, "-")}.hf.space`;
}

function collectFileUrls(value: unknown, urls: string[]) {
  if (!value) return;

  if (Array.isArray(value)) {
    for (const item of value) collectFileUrls(item, urls);
    return;
  }

  if (typeof value === "object") {
    const record = value as Record<string, unknown>;

    if (typeof record.url === "string" && record.url.startsWith("http")) {
      urls.push(record.url);
    }

    for (const item of Object.values(record)) {
      collectFileUrls(item, urls);
    }
  }
}

function parseGradioStream(text: string) {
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
          "The Hugging Face Space reported an error. It may be out of free GPU quota — try again shortly.";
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

    collectFileUrls(parsed, urls);
  }

  if (urls.length === 0) {
    throw new UpstreamError(
      502,
      errorMessage || "The Hugging Face Space returned no image.",
    );
  }

  return urls[urls.length - 1];
}

async function callGradio(
  host: string,
  apiName: string,
  data: unknown[],
  timeoutMs: number,
  signal?: AbortSignal,
) {
  const route = apiName.replace(/^\/+/, "");
  let callResponse: Response;

  try {
    callResponse = await fetch(`${host}/gradio_api/call/${route}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data }),
      cache: "no-store",
      signal: withTimeout(signal, SPACE_CALL_TIMEOUT_MS),
    });
  } catch (error) {
    throw toUpstreamError(error, "The Hugging Face Space could not be reached.");
  }

  if (!callResponse.ok) {
    throw new UpstreamError(
      callResponse.status,
      (await safeText(callResponse)) ||
        "The Hugging Face Space rejected the request.",
    );
  }

  const queue = (await callResponse.json()) as { event_id?: string };

  if (!queue.event_id) {
    throw new UpstreamError(502, "The Hugging Face Space did not queue the image.");
  }

  let streamResponse: Response;

  try {
    streamResponse = await fetch(
      `${host}/gradio_api/call/${route}/${queue.event_id}`,
      {
        headers: { Accept: "text/event-stream" },
        cache: "no-store",
        signal: withTimeout(signal, timeoutMs),
      },
    );
  } catch (error) {
    throw toUpstreamError(error, "The Hugging Face Space timed out.");
  }

  if (!streamResponse.ok) {
    throw new UpstreamError(
      streamResponse.status,
      (await safeText(streamResponse)) ||
        "The Hugging Face Space could not stream the result.",
    );
  }

  const imageUrl = parseGradioStream(await streamResponse.text());

  return new URL(imageUrl, host).toString();
}

async function fetchSpaceImage(url: string, signal?: AbortSignal) {
  return fetchImageBytes(url, {}, SPACE_IMAGE_TIMEOUT_MS, signal);
}

async function textToImageWithSpaces(
  options: GenerateImageOptions,
): Promise<GeneratedImage> {
  let lastError: UpstreamError | null = null;

  for (const space of TEXT_SPACES) {
    throwIfAborted(options.signal);

    try {
      const host = spaceHost(space.id);
      const imageUrl = await callGradio(
        host,
        space.api,
        space.build(options),
        space.timeoutMs,
        options.signal,
      );
      const image = await fetchSpaceImage(imageUrl, options.signal);

      return {
        ...image,
        provider: "huggingface-space",
        model: space.model,
        watermarkFree: true,
      };
    } catch (error) {
      lastError = toUpstreamError(
        error,
        "The free FLUX Space did not return an image.",
      );
      console.warn(
        `[OmniMind] ${space.model} Space failed:`,
        lastError.message,
      );
    }
  }

  throw (
    lastError ??
    new UpstreamError(502, "The free FLUX Space did not return an image.")
  );
}

function fileData(path: string) {
  return {
    path,
    orig_name: "reference",
    meta: { _type: "gradio.FileData" },
  };
}

async function uploadToSpace(
  host: string,
  bytes: Uint8Array,
  mimeType: string,
  signal?: AbortSignal,
) {
  const extension = mimeType.includes("png")
    ? "png"
    : mimeType.includes("webp")
      ? "webp"
      : "jpg";
  const form = new FormData();
  const blobBytes = new Uint8Array(bytes.byteLength);

  blobBytes.set(bytes);

  form.append(
    "files",
    new Blob([blobBytes], { type: mimeType }),
    `reference.${extension}`,
  );

  let response: Response;

  try {
    response = await fetch(
      `${host}/gradio_api/upload?upload_id=${crypto.randomUUID()}`,
      {
        method: "POST",
        body: form,
        cache: "no-store",
        signal: withTimeout(signal, SPACE_CALL_TIMEOUT_MS),
      },
    );
  } catch (error) {
    throw toUpstreamError(error, "The reference image could not be uploaded.");
  }

  if (!response.ok) {
    throw new UpstreamError(
      response.status,
      (await safeText(response)) || "The reference image could not be uploaded.",
    );
  }

  const paths = (await response.json()) as unknown;

  if (!Array.isArray(paths) || typeof paths[0] !== "string") {
    throw new UpstreamError(
      502,
      "The Hugging Face Space did not accept the reference image.",
    );
  }

  return paths[0];
}

async function imageToImageWithSpaces(
  options: GenerateImageOptions,
  reference: ReferenceImage,
): Promise<GeneratedImage> {
  const bytes = Uint8Array.from(Buffer.from(reference.base64, "base64"));

  const attempts = [
    {
      id: KONTEXT_SPACE,
      api: "infer",
      model: "FLUX.1 Kontext",
      build: (path: string) => [
        fileData(path),
        options.prompt,
        options.seed,
        false,
        Number((1.5 + options.strength * 2).toFixed(2)),
        24,
      ],
    },
    {
      id: PIX2PIX_SPACE,
      api: "generate",
      model: "Instruct-Pix2Pix",
      build: (path: string) => [
        fileData(path),
        options.prompt,
        24,
        false,
        options.seed,
        false,
        7.5,
        Number((2.2 - options.strength * 1.4).toFixed(2)),
      ],
    },
  ];

  let lastError: UpstreamError | null = null;

  for (const attempt of attempts) {
    throwIfAborted(options.signal);

    try {
      const host = spaceHost(attempt.id);
      const path = await uploadToSpace(
        host,
        bytes,
        reference.mimeType,
        options.signal,
      );
      const imageUrl = await callGradio(
        host,
        attempt.api,
        attempt.build(path),
        55_000,
        options.signal,
      );
      const image = await fetchSpaceImage(imageUrl, options.signal);

      return {
        ...image,
        provider: "huggingface-space",
        model: attempt.model,
        watermarkFree: true,
      };
    } catch (error) {
      lastError = toUpstreamError(
        error,
        "The free FLUX editing Space did not return an image.",
      );
      console.warn(
        `[OmniMind] ${attempt.model} Space failed:`,
        lastError.message,
      );
    }
  }

  throw (
    lastError ??
    new UpstreamError(502, "The free FLUX editing Space did not return an image.")
  );
}

async function textToImage(options: GenerateImageOptions) {
  const token = options.hfToken?.trim() || getHfToken();

  if (token && canUseHfProviders(token)) {
    try {
      const image = await huggingFaceInferenceTextToImage(options, token);

      hfProvidersDisabledUntil = 0;

      return {
        ...image,
        provider: "huggingface" as const,
        model: "FLUX.1-schnell (HF Inference)",
        watermarkFree: true,
      };
    } catch (error) {
      const upstream = toUpstreamError(error);

      markHfProvidersUnavailable(token, upstream);
      console.warn(
        "[OmniMind] Hugging Face Inference Providers failed:",
        upstream.message,
      );
    }
  }

  return textToImageWithSpaces(options);
}

async function pollinationsImage(
  options: GenerateImageOptions,
): Promise<GeneratedImage> {
  const encoded = encodeURIComponent(options.prompt);
  const model = getImageModel(options.model);
  const key =
    options.pollinationsKey?.trim() || process.env.POLLINATIONS_API_KEY?.trim();

  if (model.requiresPollinationsKey && !key) {
    throw new ImageRequestError(
      `${model.label} needs a Pollinations API key. Add one in Settings, or pick a free 2026 model.`,
      400,
      "model_needs_key",
    );
  }

  if (key) {
    try {
      const params = new URLSearchParams({
        model: model.id,
        nologo: "true",
        width: String(options.width),
        height: String(options.height),
        seed: String(options.seed),
      });
      const image = await fetchImageBytes(
        `https://gen.pollinations.ai/image/${encoded}?${params.toString()}`,
        {
          headers: {
            Accept: "image/jpeg,image/png",
            Authorization: `Bearer ${key}`,
          },
        },
        60_000,
        options.signal,
      );

      return {
        ...image,
        provider: "pollinations",
        model: `${model.short} via Pollinations`,
        watermarkFree: true,
      };
    } catch (error) {
      if (model.requiresPollinationsKey) {
        throw error instanceof UpstreamError
          ? error
          : new UpstreamError(502, "The Pollinations model failed.");
      }

      console.warn(
        "[OmniMind] Pollinations key endpoint failed. Using the free fallback:",
        error instanceof Error ? error.message : error,
      );
    }
  }

  // The classic free endpoint adds a small logo and caps the image around
  // 768 px, so it is the last resort for the flagship model.
  const scale = Math.min(1, 768 / Math.max(options.width, options.height));
  const width = Math.max(256, Math.round((options.width * scale) / 8) * 8);
  const height = Math.max(256, Math.round((options.height * scale) / 8) * 8);
  const params = new URLSearchParams({
    width: String(width),
    height: String(height),
    nologo: "true",
    model: model.id,
    seed: String(options.seed),
  });
  const image = await fetchImageBytes(
    `https://image.pollinations.ai/prompt/${encoded}?${params.toString()}`,
    { headers: { Accept: "image/jpeg,image/png" } },
    60_000,
    options.signal,
  );

  return {
    ...image,
    provider: "pollinations",
    model: `${model.short} via Pollinations (free)`,
    watermarkFree: false,
  };
}

export async function generateImage(
  options: GenerateImageOptions,
): Promise<GeneratedImage> {
  const reference = options.referenceImage
    ? parseDataUrl(options.referenceImage)
    : null;

  if (options.referenceImage && !reference) {
    throw new ImageRequestError(
      "Upload a valid PNG, JPG, WebP, or GIF reference image.",
      400,
      "bad_reference",
    );
  }

  const model = getImageModel(options.model);
  const pollinationsKey =
    options.pollinationsKey?.trim() ||
    process.env.POLLINATIONS_API_KEY?.trim();

  if (model.requiresPollinationsKey && !pollinationsKey) {
    throw new ImageRequestError(
      `${model.label} needs a Pollinations API key. Add one in Settings, or pick a free 2026 model.`,
      400,
      "model_needs_key",
    );
  }

  throwIfAborted(options.signal);

  const request = { ...options, model: model.id };

  // A keyed request or a non-flagship model goes straight to Pollinations so
  // the selected 2026 model is actually the one that renders.
  if (pollinationsKey || model.id !== "flux") {
    try {
      return await pollinationsImage(request);
    } catch (error) {
      if (error instanceof ImageRequestError) throw error;

      if (options.signal?.aborted) {
        throw new ImageRequestError(
          "The image request was cancelled.",
          499,
          "aborted",
        );
      }

      console.warn(
        "[OmniMind] Selected image model failed. Trying the free FLUX pipeline:",
        error instanceof Error ? error.message : error,
      );
    }
  }

  try {
    return reference
      ? await imageToImageWithSpaces(options, reference)
      : await textToImage(options);
  } catch (error) {
    if (options.signal?.aborted) {
      throw new ImageRequestError(
        "The image request was cancelled.",
        499,
        "aborted",
      );
    }

    console.warn(
      "[OmniMind] Free FLUX Spaces failed. Using Pollinations:",
      error instanceof Error ? error.message : error,
    );
  }

  try {
    return await pollinationsImage({ ...request, model: "flux" });
  } catch (error) {
    if (error instanceof ImageRequestError) throw error;

    console.error(
      "[OmniMind] Pollinations image generation failed:",
      error instanceof Error ? error.message : error,
    );
  }

  throw new ImageRequestError(
    "Image generation is unavailable right now. The free FLUX Space may be busy — wait a few seconds and try again.",
    502,
    "image_failed",
  );
}
