import { NextResponse } from "next/server";
import {
  isBoardroomRoleId,
  MAX_BOARDROOM_CASE,
  MAX_BOARDROOM_TOPIC,
  boardroomRole,
  type BoardroomRoleId,
} from "@/lib/boardroom";
import { DEFAULT_MODEL, isModelId, type ModelId } from "@/lib/models";
import {
  BOARDROOM_SPECS,
  buildBoardroomPrompt,
} from "@/lib/server/boardroom";
import { createChatStream, ModelRequestError } from "@/lib/server/ai";
import { languageDirective } from "@/lib/server/language-hint";
import { resolveSmartRoute } from "@/lib/server/smart-routing";
import { readUserKeys, type UserApiKeys } from "@/lib/server/user-keys";

export const maxDuration = 60;

const MAX_BODY_BYTES = 48_000;
const ROLE_TIMEOUT_MS = 50_000;

type BoardroomRequest = {
  topic?: unknown;
  role?: unknown;
  visionary?: unknown;
  skeptic?: unknown;
  model?: unknown;
};

type StartedStream = {
  iterator: AsyncIterator<string>;
  first: string;
  modelId: ModelId;
  route: string;
};

function errorResponse(message: string, status: number, code: string) {
  return NextResponse.json({ error: message, code }, { status });
}

function isTransient(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);

  return message.includes("UNAVAILABLE") || message.includes('"code":503');
}

function handleRouteError(error: unknown) {
  console.error(
    "[OmniMind] Boardroom request failed:",
    error instanceof Error ? error.message : error,
  );

  if (error instanceof ModelRequestError) {
    return errorResponse(error.message, error.status, error.code);
  }

  if (isTransient(error)) {
    return errorResponse(
      "The board is busy right now. Try again in a few seconds.",
      503,
      "model_busy",
    );
  }

  return errorResponse(
    "The boardroom could not finish this role. Check the selected model's API key and try again.",
    502,
    "boardroom_failed",
  );
}

async function startRoleStream({
  role,
  topic,
  visionary,
  skeptic,
  modelId,
  userKeys,
  signal,
}: {
  role: BoardroomRoleId;
  topic: string;
  visionary?: string;
  skeptic?: string;
  modelId: ModelId;
  userKeys: UserApiKeys;
  signal: AbortSignal;
}): Promise<StartedStream> {
  const spec = BOARDROOM_SPECS[role];
  const route = modelId === "omnimind" ? resolveSmartRoute(topic) : null;
  const candidates: ModelId[] = route ? route.order : [modelId];
  const language = languageDirective(topic);
  const system = language ? `${spec.system}\n\n${language}` : spec.system;
  const prompt = buildBoardroomPrompt({ role, topic, visionary, skeptic });
  let lastError: unknown = null;

  for (const candidate of candidates) {
    if (signal.aborted) break;

    const attempts = candidate === "openrouter" ? 2 : 1;

    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      if (signal.aborted) break;

      try {
        const iterable = await createChatStream({
          modelId: candidate,
          system,
          messages: [{ role: "user", content: prompt }],
          temperature: spec.temperature,
          maxTokens: spec.maxTokens,
          userKeys,
          signal,
        });
        const iterator = iterable[Symbol.asyncIterator]();
        const first = await iterator.next();

        if (first.done || !first.value) {
          await iterator.return?.(undefined);
          lastError = new ModelRequestError(
            `${boardroomRole(role).name} returned an empty response. Please try again.`,
            502,
            "empty_response",
          );
          continue;
        }

        return {
          iterator,
          first: first.value,
          modelId: candidate,
          route: route ? route.kind : `direct-${candidate}`,
        };
      } catch (error) {
        lastError = error;

        const isAuthError =
          error instanceof ModelRequestError &&
          (error.code === "missing_key" || error.code === "model_auth");

        if (isAuthError || attempt >= attempts || signal.aborted) break;

        console.warn(
          `[OmniMind] Boardroom ${role} / ${candidate} failed, retrying:`,
          error instanceof Error ? error.message : error,
        );
      }
    }

    if (route && !signal.aborted) {
      console.warn(
        `[OmniMind] Boardroom ${role}: ${candidate} failed, trying the next provider.`,
      );
    }
  }

  if (signal.aborted) {
    throw new ModelRequestError("The boardroom request was cancelled.", 499, "aborted");
  }

  throw lastError instanceof Error
    ? lastError
    : new ModelRequestError(
        "Every provider is busy right now. Try again in a few seconds.",
        503,
        "model_busy",
      );
}

export async function POST(request: Request) {
  const contentLength = Number(request.headers.get("content-length") || "0");

  if (contentLength > MAX_BODY_BYTES) {
    return errorResponse("That request is too large.", 413, "payload_too_large");
  }

  let payload: BoardroomRequest;

  try {
    payload = (await request.json()) as BoardroomRequest;
  } catch {
    return errorResponse(
      "Send a JSON body with a topic and a boardroom role.",
      400,
      "bad_json",
    );
  }

  const role = payload.role;
  const topic = typeof payload.topic === "string" ? payload.topic.trim() : "";
  const visionary =
    typeof payload.visionary === "string" ? payload.visionary.trim() : "";
  const skeptic =
    typeof payload.skeptic === "string" ? payload.skeptic.trim() : "";
  const modelId: ModelId = isModelId(payload.model)
    ? payload.model
    : DEFAULT_MODEL;

  if (!isBoardroomRoleId(role)) {
    return errorResponse(
      "Choose the Visionary CEO, the Risk Analyst, or the Chief Strategist.",
      400,
      "bad_role",
    );
  }

  if (topic.length < 5) {
    return errorResponse(
      "Describe the dilemma or idea with a little more detail.",
      400,
      "topic_too_short",
    );
  }

  if (topic.length > MAX_BOARDROOM_TOPIC) {
    return errorResponse(
      `Keep the dilemma under ${MAX_BOARDROOM_TOPIC} characters.`,
      400,
      "topic_too_long",
    );
  }

  if (visionary.length > MAX_BOARDROOM_CASE) {
    return errorResponse(
      "The Visionary CEO's case is too large to pass to the strategist.",
      400,
      "case_too_long",
    );
  }

  if (skeptic.length > MAX_BOARDROOM_CASE) {
    return errorResponse(
      "The Risk Analyst's case is too large to pass to the strategist.",
      400,
      "case_too_long",
    );
  }

  if (role === "strategist" && !visionary && !skeptic) {
    return errorResponse(
      "The strategist needs at least one case before delivering a verdict.",
      400,
      "missing_cases",
    );
  }

  const signal = AbortSignal.any([
    request.signal,
    AbortSignal.timeout(ROLE_TIMEOUT_MS),
  ]);

  try {
    const started = await startRoleStream({
      role,
      topic,
      visionary,
      skeptic,
      modelId,
      userKeys: readUserKeys(request),
      signal,
    });
    const encoder = new TextEncoder();

    const readable = new ReadableStream<Uint8Array>({
      async start(controller) {
        try {
          controller.enqueue(encoder.encode(started.first));

          while (true) {
            const { value, done } = await started.iterator.next();

            if (done) break;
            if (value) controller.enqueue(encoder.encode(value));
          }

          controller.close();
        } catch (error) {
          console.error(
            `[OmniMind] Boardroom ${role} stream failed:`,
            error instanceof Error ? error.message : error,
          );

          try {
            controller.error(
              error instanceof ModelRequestError
                ? error
                : new ModelRequestError(
                    "The boardroom role stopped responding mid-answer. Please try again.",
                    502,
                    "stream_failed",
                  ),
            );
          } catch {
            // The client already closed the stream.
          }
        }
      },
      cancel() {
        void started.iterator.return?.(undefined);
      },
    });

    return new Response(readable, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-cache, no-store, no-transform",
        "X-Accel-Buffering": "no",
        "X-OmniMind-Model": started.modelId,
        "X-OmniMind-Role": role,
        "X-OmniMind-Route": started.route,
      },
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
