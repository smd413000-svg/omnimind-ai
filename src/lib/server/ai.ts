import { GoogleGenAI } from "@google/genai";
import type { Content, GenerateContentResponse, Part } from "@google/genai";
import { getModel, type ModelId } from "@/lib/models";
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

  constructor(message: string, status = 502, code = "model_failed") {
    super(message);
    this.name = "ModelRequestError";
    this.status = status;
    this.code = code;
  }
}

function getApiKey(modelId: ModelId, userKeys?: UserApiKeys) {
  const model = getModel(modelId);
  const userKey =
    modelId === "gemini"
      ? userKeys?.gemini
      : modelId === "groq"
        ? userKeys?.groq
        : undefined;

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
    );
  }

  if (status === 429) {
    return new ModelRequestError(
      "The selected model is rate-limited right now. Try again in a few seconds.",
      503,
      "model_rate_limit",
    );
  }

  if (status === 503) {
    return new ModelRequestError(
      "The selected model is busy right now. Try again in a few seconds.",
      503,
      "model_busy",
    );
  }

  return new ModelRequestError(
    "The selected model could not complete the request. Please try again.",
    502,
    "model_failed",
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

function attachmentPart(attachment: ChatAttachment): Part {
  if (attachment.kind === "text") {
    return {
      text: `The user attached a document named "${attachment.name}". Use its contents when answering.\n\n<document name="${attachment.name}">\n${attachment.text ?? ""}\n</document>`,
    };
  }

  return {
    inlineData: {
      mimeType: attachment.mimeType,
      data: attachment.base64 ?? "",
    },
  };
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

    parts.push(attachmentPart(attachment));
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

  const model = getModel(modelId);
  const apiKey = getApiKey(modelId, userKeys);

  if (modelId === "gemini") {
    const ai = new GoogleGenAI({ apiKey });
    const sources: WebSource[] = [];
    const seenSources = new Set<string>();

    let stream: AsyncGenerator<GenerateContentResponse>;

    try {
      stream = await ai.models.generateContentStream({
        model: model.apiModel,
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

  const response = await fetch(model.endpoint!, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      ...(modelId === "openrouter" ? { "X-Title": "OmniMind" } : {}),
    },
    body: JSON.stringify({
      model: model.apiModel,
      messages: [
        { role: "system", content: system },
        ...messages.map((message) => ({
          role: message.role,
          content: message.content,
        })),
      ],
      temperature,
      max_tokens: maxTokens,
      stream: true,
      ...(modelId === "groq" ? { reasoning_effort: "low" } : {}),
      ...(modelId === "openrouter"
        ? { reasoning: { effort: "none", exclude: true } }
        : {}),
    }),
    signal,
  });

  if (!response.ok || !response.body) {
    await logUpstreamFailure(`${model.provider} chat`, response);
    throw upstreamError(response.status);
  }

  return readOpenAiStream(response.body, `${model.provider} chat`);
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

  const model = getModel(modelId);
  const apiKey = getApiKey(modelId, userKeys);

  if (modelId === "gemini") {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: model.apiModel,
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

  const response = await fetch(model.endpoint!, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      ...(modelId === "openrouter" ? { "X-Title": "OmniMind" } : {}),
    },
    body: JSON.stringify({
      model: model.apiModel,
      messages: [
        { role: "system", content: system },
        { role: "user", content: prompt },
      ],
      temperature,
      max_tokens: maxTokens,
      stream: false,
      ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
      ...(modelId === "groq" ? { reasoning_effort: "low" } : {}),
      ...(modelId === "openrouter"
        ? { reasoning: { effort: "none", exclude: true } }
        : {}),
    }),
    signal,
  });

  if (!response.ok) {
    await logUpstreamFailure(`${model.provider} completion`, response);
    throw upstreamError(response.status);
  }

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
