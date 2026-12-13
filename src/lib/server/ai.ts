import { GoogleGenAI } from "@google/genai";
import type { Content, GenerateContentResponse, Part } from "@google/genai";
import { getModel, type ModelId } from "@/lib/models";
import { customProvider } from "@/lib/custom-model-shared";
import type { ChatAttachment } from "./chat-attachments";
import { resolveSmartRoute, type SmartRouteKind } from "./smart-routing";
import type { UserApiKeys } from "./user-keys";

export type ChatTurn = {
  role: "user" | "assistant";
  content: string;
};

export type WebSource = {
  title: string;
  url: string;
};

type ModelRequest = {
  modelId: ModelId;
  system: string;
  messages: ChatTurn[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  userKeys?: UserApiKeys;
  attachment?: ChatAttachment;
  webSearch?: boolean;
  onSources?: (sources: WebSource[]) => void;
};

type CompletionRequest = Omit<ModelRequest, "messages"> & {
  prompt: string;
  responseSchema?: unknown;
  jsonMode?: boolean;
};

export class ModelRequestError extends Error {
  status: number;
  code: string;
  /** Raw provider status, kept so callers can retry on transient outages. */
  upstreamStatus?: number;

  constructor(
    message: string,
    status = 502,
    code = "model_failed",
    upstreamStatus?: number,
  ) {
    super(message);
    this.name = "ModelRequestError";
    this.status = status;
    this.code = code;
    this.upstreamStatus = upstreamStatus;
  }
}

const GROQ_MODELS: ModelId[] = ["groq", "qwen"];
const OPENROUTER_MODELS: ModelId[] = [
  "openrouter",
  "muse",
  "nemotron",
  "nemotron-vl",
];

function getUserKey(modelId: ModelId, userKeys?: UserApiKeys) {
  if (modelId === "gemini") return userKeys?.gemini;
  if (GROQ_MODELS.includes(modelId)) return userKeys?.groq;
  if (OPENROUTER_MODELS.includes(modelId)) return userKeys?.openrouter;
  if (modelId === "custom") return userKeys?.custom;

  return undefined;
}

function getApiKey(modelId: ModelId, userKeys?: UserApiKeys) {
  const model = getModel(modelId);
  const userKey = getUserKey(modelId, userKeys);

  if (userKey) return userKey;

  const apiKey = model.apiKeyEnv
    ? process.env[model.apiKeyEnv]?.trim()
    : undefined;

  if (!apiKey) {
    throw new ModelRequestError(
      `${model.apiKeyEnv ?? "The model API key"} is missing. Add your key in Settings / API Keys or set it in .env.local.`,
      500,
      "missing_key",
    );
  }

  return apiKey;
}

function upstreamError(status: number) {
  if (status === 401 || status === 403) {
    return new ModelRequestError(
      "The selected model rejected its API key. Check the key in Settings / API Keys or .env.local.",
      502,
      "model_auth",
      status,
    );
  }

  if (status === 429) {
    return new ModelRequestError(
      "The selected model is rate-limited right now. Try again in a few seconds.",
      503,
      "model_rate_limit",
      status,
    );
  }

  if (status === 503) {
    return new ModelRequestError(
      "The selected model is busy right now. Try again in a few seconds.",
      503,
      "model_busy",
      status,
    );
  }

  return new ModelRequestError(
    "The selected model could not complete the request. Please try again.",
    502,
    "model_failed",
    status,
  );
}

async function logUpstreamFailure(label: string, response: Response) {
  try {
    const detail = (await response.text()).slice(0, 600);
    console.error(`[OmniMind] ${label} returned ${response.status}: ${detail}`);
  } catch {
    console.error(`[OmniMind] ${label} returned ${response.status}`);
  }
}

function mapGeminiError(error: unknown, webSearch: boolean): ModelRequestError {
  if (error instanceof ModelRequestError) return error;

  const candidate = error as { status?: unknown; message?: unknown };
  const status =
    typeof candidate?.status === "number" ? candidate.status : undefined;
  const message =
    typeof candidate?.message === "string" ? candidate.message : String(error);

  console.error(
    `[OmniMind] Gemini request failed${webSearch ? " (search)" : ""}:`,
    message.slice(0, 600),
  );

  if (status === 429 || message.includes("RESOURCE_EXHAUSTED")) {
    if (webSearch) {
      return new ModelRequestError(
        "Live web search hit the Gemini search quota for this key. Turn off Web Search, or add your own Gemini key in Settings.",
        503,
        "search_unavailable",
      );
    }

    return new ModelRequestError(
      "Gemini is rate-limited right now. Try again in a few seconds.",
      503,
      "model_rate_limit",
    );
  }

  if (status === 401 || status === 403) {
    return new ModelRequestError(
      "Gemini rejected its API key. Check the key in Settings / API Keys or .env.local.",
      502,
      "model_auth",
    );
  }

  if (status === 503 || message.includes("UNAVAILABLE")) {
    return new ModelRequestError(
      "Gemini is busy right now. Try again in a few seconds.",
      503,
      "model_busy",
    );
  }

  return new ModelRequestError(
    "Gemini could not complete the request. Please try again.",
    502,
    "model_failed",
  );
}

async function* readGeminiStream(
  stream: AsyncGenerator<GenerateContentResponse>,
  onChunk?: (chunk: GenerateContentResponse) => void,
  mapError?: (error: unknown) => ModelRequestError,
): AsyncGenerator<string> {
  try {
    for await (const chunk of stream) {
      onChunk?.(chunk);
      if (chunk.text) yield chunk.text;
    }
  } catch (error) {
    throw mapError ? mapError(error) : error;
  }
}

function attachmentParts(attachment: ChatAttachment): Part[] {
  if (attachment.kind === "text") {
    return [
      {
        text: `The user attached a document named "${attachment.name}". Use its contents when answering.\n\n<document name="${attachment.name}">\n${attachment.text ?? ""}\n</document>`,
      },
    ];
  }

  if (attachment.kind === "video") {
    const header = `The user attached a video named "${attachment.name}"${
      attachment.duration
        ? ` (about ${attachment.duration.toFixed(1)} seconds long)`
        : ""
    }. The ${attachment.frames?.length ?? 0} images below are evenly spaced keyframes from that video, in chronological order. Treat them as the actual video content.`;

    return [
      { text: header },
      ...(attachment.frames ?? []).map((frame) => ({
        inlineData: {
          mimeType: frame.mimeType,
          data: frame.base64,
        },
      })),
    ];
  }

  return [
    {
      inlineData: {
        mimeType: attachment.mimeType,
        data: attachment.base64 ?? "",
      },
    },
  ];
}

function buildGeminiContents(
  messages: ChatTurn[],
  attachment?: ChatAttachment,
): Content[] {
  const contents: Content[] = messages.map((message) => ({
    role: message.role === "assistant" ? "model" : "user",
    parts: [{ text: message.content }],
  }));

  if (!attachment) return contents;

  for (let index = contents.length - 1; index >= 0; index -= 1) {
    if (contents[index].role !== "user") continue;

    const parts = contents[index].parts ?? [];

    if (attachment.kind !== "text") {
      parts.push({ text: `Attached file: ${attachment.name}` });
    }

    parts.push(...attachmentParts(attachment));
    contents[index] = { ...contents[index], parts };
    break;
  }

  return contents;
}

function collectGroundingSources(
  chunk: GenerateContentResponse,
  sources: WebSource[],
  seen: Set<string>,
) {
  const chunks = chunk.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!chunks) return false;

  let changed = false;

  for (const item of chunks) {
    const web = item.web;
    const url = web?.uri?.trim();

    if (!url || seen.has(url)) continue;

    seen.add(url);
    sources.push({ url, title: web?.title?.trim() || url });
    changed = true;
  }

  return changed;
}

async function* readOpenAiStream(
  body: ReadableStream<Uint8Array>,
  label: string,
): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  function parseLine(line: string) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith(":")) return "";
    if (!trimmed.startsWith("data:")) return "";

    const data = trimmed.slice(5).trim();
    if (!data || data === "[DONE]") return "";

    try {
      const payload = JSON.parse(data) as {
        error?: { message?: unknown } | string;
        choices?: Array<{
          delta?: { content?: unknown };
          text?: unknown;
          message?: { content?: unknown };
        }>;
      };

      if (payload.error) {
        const detail =
          typeof payload.error === "string"
            ? payload.error
            : typeof payload.error.message === "string"
              ? payload.error.message
              : "unknown error";
        throw new ModelRequestError(
          `The selected model stopped responding: ${detail.slice(0, 180)}`,
          502,
          "stream_failed",
        );
      }

      const choice = payload.choices?.[0];
      const content =
        choice?.delta?.content ?? choice?.text ?? choice?.message?.content;

      return typeof content === "string" ? content : "";
    } catch (error) {
      if (error instanceof ModelRequestError) throw error;
      return "";
    }
  }

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      let newline = buffer.indexOf("\n");
      while (newline !== -1) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        const text = parseLine(line);
        if (text) yield text;
        newline = buffer.indexOf("\n");
      }
    }

    buffer += decoder.decode();

    if (buffer.trim()) {
      const text = parseLine(buffer);
      if (text) yield text;
    }
  } catch (error) {
    console.error(
      `[OmniMind] ${label} stream failed:`,
      error instanceof Error ? error.message : error,
    );
    throw error instanceof ModelRequestError
      ? error
      : new ModelRequestError(
          "The selected model stopped responding mid-answer. Please try again.",
          502,
          "stream_failed",
        );
  } finally {
    try {
      await reader.cancel();
    } catch {
      // The stream already closed.
    }
  }
}

type SharedRequest = {
  system: string;
  messages: ChatTurn[];
  temperature: number;
  maxTokens: number;
  signal?: AbortSignal;
};

type GeminiChatOptions = SharedRequest & {
  apiKey: string;
  attachment?: ChatAttachment;
  webSearch?: boolean;
  onSources?: (sources: WebSource[]) => void;
};

type OpenAiCompatOptions = SharedRequest & {
  endpoint: string;
  apiKey: string;
  apiModel: string;
  providerLabel: string;
  reasoning: "groq" | "openrouter" | null;
  openRouterTitle?: boolean;
  jsonMode?: boolean;
};

type AnthropicOptions = SharedRequest & {
  apiKey: string;
  apiModel: string;
  providerLabel: string;
};

const TRANSIENT_UPSTREAM_STATUS = new Set([429, 500, 502, 503, 504]);

function isTransientFailure(error: unknown) {
  return (
    error instanceof ModelRequestError &&
    (error.code === "model_rate_limit" ||
      error.code === "model_busy" ||
      (typeof error.upstreamStatus === "number" &&
        TRANSIENT_UPSTREAM_STATUS.has(error.upstreamStatus)))
  );
}

async function createGeminiChatStream({
  apiKey,
  system,
  messages,
  temperature = 0.8,
  maxTokens = 4096,
  attachment,
  webSearch = false,
  onSources,
}: GeminiChatOptions): Promise<AsyncIterable<string>> {
  const ai = new GoogleGenAI({ apiKey });
  const sources: WebSource[] = [];
  const seenSources = new Set<string>();

  let stream: AsyncGenerator<GenerateContentResponse>;

  try {
    stream = await ai.models.generateContentStream({
      model: getModel("gemini").apiModel,
      contents: buildGeminiContents(messages, attachment),
      config: {
        systemInstruction: system,
        temperature,
        maxOutputTokens: maxTokens,
        ...(webSearch ? { tools: [{ googleSearch: {} }] } : {}),
        thinkingConfig: {
          thinkingBudget: 0,
        },
      },
    });
  } catch (error) {
    throw mapGeminiError(error, webSearch);
  }

  return readGeminiStream(
    stream,
    (chunk) => {
      if (!webSearch || !onSources) return;

      if (collectGroundingSources(chunk, sources, seenSources)) {
        onSources(sources.slice(0, 6));
      }
    },
    (error) => mapGeminiError(error, webSearch),
  );
}

async function requestOpenAiCompat(
  options: OpenAiCompatOptions,
  stream: boolean,
) {
  const response = await fetch(options.endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${options.apiKey}`,
      "Content-Type": "application/json",
      ...(options.openRouterTitle ? { "X-Title": "OmniMind" } : {}),
    },
    body: JSON.stringify({
      model: options.apiModel,
      messages: [
        { role: "system", content: options.system },
        ...options.messages.map((message) => ({
          role: message.role,
          content: message.content,
        })),
      ],
      temperature: options.temperature,
      max_tokens: options.maxTokens,
      stream,
      ...(options.reasoning === "groq" ? { reasoning_effort: "low" } : {}),
      ...(options.reasoning === "openrouter"
        ? { reasoning: { effort: "none", exclude: true } }
        : {}),
      ...(options.jsonMode
        ? { response_format: { type: "json_object" } }
        : {}),
    }),
    signal: options.signal,
  });

  if (!response.ok || (stream && !response.body)) {
    await logUpstreamFailure(
      `${options.providerLabel} ${stream ? "chat" : "completion"}`,
      response,
    );
    throw upstreamError(response.status);
  }

  return response;
}

async function createOpenAiCompatStream(
  options: OpenAiCompatOptions,
): Promise<AsyncIterable<string>> {
  const response = await requestOpenAiCompat(options, true);

  return readOpenAiStream(
    response.body as ReadableStream<Uint8Array>,
    `${options.providerLabel} chat`,
  );
}

async function* readAnthropicStream(
  body: ReadableStream<Uint8Array>,
  label: string,
): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  function parseLine(line: string) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("data:")) return "";

    const data = trimmed.slice(5).trim();
    if (!data || data === "[DONE]") return "";

    try {
      const payload = JSON.parse(data) as {
        type?: string;
        delta?: { type?: string; text?: unknown };
        error?: { message?: unknown } | string;
      };

      if (payload.type === "error" || payload.error) {
        const detail =
          typeof payload.error === "string"
            ? payload.error
            : typeof payload.error?.message === "string"
              ? payload.error.message
              : "unknown error";
        throw new ModelRequestError(
          `The selected model stopped responding: ${detail.slice(0, 180)}`,
          502,
          "stream_failed",
        );
      }

      if (
        payload.type === "content_block_delta" &&
        payload.delta?.type === "text_delta" &&
        typeof payload.delta.text === "string"
      ) {
        return payload.delta.text;
      }

      return "";
    } catch (error) {
      if (error instanceof ModelRequestError) throw error;
      return "";
    }
  }

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      let newline = buffer.indexOf("\n");
      while (newline !== -1) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        const text = parseLine(line);
        if (text) yield text;
        newline = buffer.indexOf("\n");
      }
    }

    buffer += decoder.decode();

    if (buffer.trim()) {
      const text = parseLine(buffer);
      if (text) yield text;
    }
  } catch (error) {
    console.error(
      `[OmniMind] ${label} stream failed:`,
      error instanceof Error ? error.message : error,
    );
    throw error instanceof ModelRequestError
      ? error
      : new ModelRequestError(
          "The selected model stopped responding mid-answer. Please try again.",
          502,
          "stream_failed",
        );
  } finally {
    try {
      await reader.cancel();
    } catch {
      // The stream already closed.
    }
  }
}

async function createAnthropicStream(
  options: AnthropicOptions,
): Promise<AsyncIterable<string>> {
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": options.apiKey,
      "anthropic-version": "2023-06-01",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: options.apiModel,
      system: options.system,
      messages: options.messages.map((message) => ({
        role: message.role,
        content: message.content,
      })),
      temperature: options.temperature,
      max_tokens: options.maxTokens,
      stream: true,
    }),
    signal: options.signal,
  });

  if (!response.ok || !response.body) {
    await logUpstreamFailure(
      `${options.providerLabel} chat`,
      response,
    );
    throw upstreamError(response.status);
  }

  return readAnthropicStream(
    response.body as ReadableStream<Uint8Array>,
    `${options.providerLabel} chat`,
  );
}

function resolveCustomModel(userKeys?: UserApiKeys) {
  const provider = customProvider(userKeys?.customProvider ?? "openrouter");
  const model = userKeys?.customModel?.trim();

  if (!model) {
    throw new ModelRequestError(
      "Choose a Custom Frontier Model ID in Settings / API Keys first.",
      400,
      "custom_not_configured",
    );
  }

  if (!userKeys?.custom) {
    throw new ModelRequestError(
      `Add your ${provider.label} API key in Settings / API Keys to use the custom model.`,
      500,
      "missing_key",
    );
  }

  return { provider, model, apiKey: userKeys.custom };
}

/**
 * OpenRouter free models can be rate-limited or briefly unavailable. Retry on
 * the auto free router, then fall back to Gemini so the visitor never sees a
 * hard error for a transient outage.
 */
async function createOpenRouterStreamWithFallback(
  options: OpenAiCompatOptions & {
    userKeys?: UserApiKeys;
    attachment?: ChatAttachment;
    webSearch?: boolean;
    onSources?: (sources: WebSource[]) => void;
  },
): Promise<AsyncIterable<string>> {
  const { apiModel, providerLabel, signal, userKeys, ...rest } = options;
  const attempts = [{ apiModel, label: providerLabel }];

  if (apiModel !== "openrouter/free") {
    attempts.push({ apiModel: "openrouter/free", label: "OpenRouter free" });
  }

  let lastError: unknown = null;

  for (let index = 0; index < attempts.length; index += 1) {
    const attempt = attempts[index];

    if (signal?.aborted) break;

    try {
      return await createOpenAiCompatStream({
        ...rest,
        apiModel: attempt.apiModel,
        providerLabel: attempt.label,
        reasoning: "openrouter",
        openRouterTitle: true,
      });
    } catch (error) {
      lastError = error;

      if (!isTransientFailure(error) || signal?.aborted) throw error;

      const next = index === 0 ? "openrouter/free" : "Gemini";
      console.warn(
        `[OmniMind] ${providerLabel} hit a transient error, retrying with ${next}:`,
        error instanceof Error ? error.message : error,
      );
    }
  }

  if (!signal?.aborted) {
    try {
      return await createGeminiChatStream({
        ...rest,
        apiKey: getApiKey("gemini", userKeys),
        attachment: options.attachment,
        webSearch: options.webSearch,
        onSources: options.onSources,
      });
    } catch (error) {
      console.warn(
        "[OmniMind] OpenRouter fallback to Gemini failed:",
        error instanceof Error ? error.message : error,
      );

      if (
        error instanceof ModelRequestError &&
        error.code !== "missing_key"
      ) {
        lastError = error;
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new ModelRequestError(
        "Every provider is busy right now. Try again in a few seconds.",
        503,
        "model_busy",
      );
}

export async function createChatStream({
  modelId,
  system,
  messages,
  temperature = 0.8,
  maxTokens = 4096,
  signal,
  userKeys,
  attachment,
  webSearch = false,
  onSources,
}: ModelRequest): Promise<AsyncIterable<string>> {
  if (modelId === "omnimind") {
    throw new ModelRequestError(
      "OmniMind-1 picks a provider automatically. Use the smart router.",
      400,
      "bad_model",
    );
  }

  const shared = { system, messages, temperature, maxTokens, signal };

  if (modelId === "gemini") {
    return createGeminiChatStream({
      ...shared,
      apiKey: getApiKey("gemini", userKeys),
      attachment,
      webSearch,
      onSources,
    });
  }

  if (modelId === "custom") {
    const custom = resolveCustomModel(userKeys);

    if (custom.provider.id === "anthropic") {
      return createAnthropicStream({
        ...shared,
        apiKey: custom.apiKey,
        apiModel: custom.model,
        providerLabel: custom.provider.label,
      });
    }

    if (custom.provider.id === "openrouter" && custom.model.endsWith(":free")) {
      return createOpenRouterStreamWithFallback({
        ...shared,
        endpoint: custom.provider.endpoint,
        apiKey: custom.apiKey,
        apiModel: custom.model,
        providerLabel: custom.provider.label,
        reasoning: "openrouter",
        openRouterTitle: true,
        userKeys,
        attachment,
        webSearch,
        onSources,
      });
    }

    return createOpenAiCompatStream({
      ...shared,
      endpoint: custom.provider.endpoint,
      apiKey: custom.apiKey,
      apiModel: custom.model,
      providerLabel: custom.provider.label,
      reasoning: null,
      openRouterTitle: custom.provider.id === "openrouter",
    });
  }

  const model = getModel(modelId);
  const apiKey = getApiKey(modelId, userKeys);
  const openRouter = OPENROUTER_MODELS.includes(modelId);
  const options: OpenAiCompatOptions = {
    ...shared,
    endpoint: model.endpoint as string,
    apiKey,
    apiModel: model.apiModel,
    providerLabel: model.provider,
    reasoning: GROQ_MODELS.includes(modelId) ? "groq" : openRouter ? "openrouter" : null,
    openRouterTitle: openRouter,
  };

  if (openRouter) {
    return createOpenRouterStreamWithFallback({
      ...options,
      userKeys,
      attachment,
      webSearch,
      onSources,
    });
  }

  return createOpenAiCompatStream(options);
}

async function completeGeminiText({
  apiKey,
  system,
  prompt,
  temperature,
  maxTokens,
  responseSchema,
}: {
  apiKey: string;
  system: string;
  prompt: string;
  temperature: number;
  maxTokens: number;
  responseSchema?: unknown;
}) {
  const ai = new GoogleGenAI({ apiKey });
  const response = await ai.models.generateContent({
    model: getModel("gemini").apiModel,
    contents: prompt,
    config: {
      systemInstruction: system,
      temperature,
      maxOutputTokens: maxTokens,
      ...(responseSchema
        ? {
            responseMimeType: "application/json",
            responseJsonSchema: responseSchema,
          }
        : {}),
      thinkingConfig: {
        thinkingBudget: 0,
      },
    },
  });

  return response.text ?? "";
}

async function completeOpenAiCompat(
  options: OpenAiCompatOptions,
): Promise<string> {
  const response = await requestOpenAiCompat(options, false);
  const payload = (await response.json()) as {
    choices?: Array<{
      message?: { content?: unknown };
      text?: unknown;
    }>;
  };
  const content =
    payload.choices?.[0]?.message?.content ?? payload.choices?.[0]?.text;

  if (typeof content !== "string" || !content.trim()) {
    throw new ModelRequestError(
      "The selected model returned an empty response. Please try again.",
      502,
      "empty_response",
    );
  }

  return content;
}

async function completeAnthropicText({
  apiKey,
  apiModel,
  providerLabel,
  system,
  prompt,
  temperature,
  maxTokens,
  signal,
}: {
  apiKey: string;
  apiModel: string;
  providerLabel: string;
  system: string;
  prompt: string;
  temperature: number;
  maxTokens: number;
  signal?: AbortSignal;
}) {
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: apiModel,
      system,
      messages: [{ role: "user", content: prompt }],
      temperature,
      max_tokens: maxTokens,
    }),
    signal,
  });

  if (!response.ok) {
    await logUpstreamFailure(`${providerLabel} completion`, response);
    throw upstreamError(response.status);
  }

  const payload = (await response.json()) as {
    content?: Array<{ type?: string; text?: unknown }>;
  };
  const content = (payload.content ?? [])
    .map((block) => (block.type === "text" && typeof block.text === "string" ? block.text : ""))
    .join("")
    .trim();

  if (!content) {
    throw new ModelRequestError(
      "The selected model returned an empty response. Please try again.",
      502,
      "empty_response",
    );
  }

  return content;
}

async function completeOpenRouterTextWithFallback(
  options: OpenAiCompatOptions & {
    userKeys?: UserApiKeys;
    responseSchema?: unknown;
  },
): Promise<string> {
  const { apiModel, providerLabel, signal, userKeys, ...rest } = options;
  const attempts = [{ apiModel, label: providerLabel }];

  if (apiModel !== "openrouter/free") {
    attempts.push({ apiModel: "openrouter/free", label: "OpenRouter free" });
  }

  let lastError: unknown = null;

  for (let index = 0; index < attempts.length; index += 1) {
    const attempt = attempts[index];

    if (signal?.aborted) break;

    try {
      return await completeOpenAiCompat({
        ...rest,
        apiModel: attempt.apiModel,
        providerLabel: attempt.label,
        reasoning: "openrouter",
        openRouterTitle: true,
      });
    } catch (error) {
      lastError = error;

      if (!isTransientFailure(error) || signal?.aborted) throw error;

      const next = index === 0 ? "openrouter/free" : "Gemini";
      console.warn(
        `[OmniMind] ${providerLabel} hit a transient error, retrying with ${next}:`,
        error instanceof Error ? error.message : error,
      );
    }
  }

  if (!signal?.aborted) {
    try {
      const text = await completeGeminiText({
        apiKey: getApiKey("gemini", userKeys),
        system: rest.system,
        prompt: rest.messages[rest.messages.length - 1]?.content ?? "",
        temperature: rest.temperature,
        maxTokens: rest.maxTokens,
        responseSchema: options.responseSchema,
      });

      if (text.trim()) return text;
    } catch (error) {
      console.warn(
        "[OmniMind] OpenRouter fallback to Gemini failed:",
        error instanceof Error ? error.message : error,
      );

      if (error instanceof ModelRequestError && error.code !== "missing_key") {
        lastError = error;
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new ModelRequestError(
        "Every provider is busy right now. Try again in a few seconds.",
        503,
        "model_busy",
      );
}

export async function completeModelText({
  modelId,
  system,
  prompt,
  temperature = 0.9,
  maxTokens = 2048,
  signal,
  responseSchema,
  jsonMode = false,
  userKeys,
}: CompletionRequest): Promise<string> {
  if (modelId === "omnimind") {
    throw new ModelRequestError(
      "OmniMind-1 picks a provider automatically. Use the smart router.",
      400,
      "bad_model",
    );
  }

  if (modelId === "gemini") {
    return completeGeminiText({
      apiKey: getApiKey("gemini", userKeys),
      system,
      prompt,
      temperature,
      maxTokens,
      responseSchema,
    });
  }

  const shared = {
    system,
    messages: [{ role: "user" as const, content: prompt }],
    temperature,
    maxTokens,
    signal,
  };

  if (modelId === "custom") {
    const custom = resolveCustomModel(userKeys);

    if (custom.provider.id === "anthropic") {
      return completeAnthropicText({
        apiKey: custom.apiKey,
        apiModel: custom.model,
        providerLabel: custom.provider.label,
        system,
        prompt,
        temperature,
        maxTokens,
        signal,
      });
    }

    if (custom.provider.id === "openrouter" && custom.model.endsWith(":free")) {
      return completeOpenRouterTextWithFallback({
        ...shared,
        endpoint: custom.provider.endpoint,
        apiKey: custom.apiKey,
        apiModel: custom.model,
        providerLabel: custom.provider.label,
        reasoning: "openrouter",
        openRouterTitle: true,
        userKeys,
        responseSchema,
      });
    }

    return completeOpenAiCompat({
      ...shared,
      endpoint: custom.provider.endpoint,
      apiKey: custom.apiKey,
      apiModel: custom.model,
      providerLabel: custom.provider.label,
      reasoning: null,
      openRouterTitle: custom.provider.id === "openrouter",
      jsonMode,
    });
  }

  const model = getModel(modelId);
  const apiKey = getApiKey(modelId, userKeys);
  const openRouter = OPENROUTER_MODELS.includes(modelId);
  const options: OpenAiCompatOptions = {
    ...shared,
    endpoint: model.endpoint as string,
    apiKey,
    apiModel: model.apiModel,
    providerLabel: model.provider,
    reasoning: GROQ_MODELS.includes(modelId)
      ? "groq"
      : openRouter
        ? "openrouter"
        : null,
    openRouterTitle: openRouter,
    jsonMode,
  };

  if (openRouter) {
    return completeOpenRouterTextWithFallback({
      ...options,
      userKeys,
      responseSchema,
    });
  }

  return completeOpenAiCompat(options);
}

export type SmartChatStart = {
  iterator: AsyncIterator<string>;
  first: string;
  modelId: ModelId;
  route: SmartRouteKind;
  routeLabel: string;
};

/**
 * OmniMind-1 smart router for streamed chat.
 *
 * Classifies the latest request, opens a stream on the best provider, and
 * transparently falls back to the next provider when the first provider fails
 * before producing any tokens.
 */
export async function startSmartChatStream({
  text,
  ...request
}: Omit<ModelRequest, "modelId"> & { text: string }): Promise<SmartChatStart> {
  const route = resolveSmartRoute(text);
  let lastError: unknown = null;

  for (const modelId of route.order) {
    if (request.signal?.aborted) break;

    try {
      const iterable = await createChatStream({ ...request, modelId });
      const iterator = iterable[Symbol.asyncIterator]();
      const first = await iterator.next();

      if (first.done || !first.value) {
        await iterator.return?.(undefined);
        lastError = new ModelRequestError(
          "The selected model returned an empty response. Please try again.",
          502,
          "empty_response",
        );
        continue;
      }

      return {
        iterator,
        first: first.value,
        modelId,
        route: route.kind,
        routeLabel: route.label,
      };
    } catch (error) {
      lastError = error;

      if (request.signal?.aborted) break;

      console.warn(
        `[OmniMind] OmniMind-1 ${route.kind} route: ${modelId} failed, trying the next provider:`,
        error instanceof Error ? error.message : error,
      );
    }
  }

  if (request.signal?.aborted) {
    throw new ModelRequestError("The request was cancelled.", 499, "aborted");
  }

  throw lastError instanceof Error
    ? lastError
    : new ModelRequestError(
        "Every provider is busy right now. Try again in a few seconds.",
        503,
        "model_busy",
      );
}
