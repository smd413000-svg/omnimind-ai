import { NextResponse } from "next/server";
import type { PersonaId } from "@/lib/chat";
import { getPersona } from "@/lib/chat";
import {
  DEFAULT_MODEL,
  isModelId,
  type ModelId,
} from "@/lib/models";
import {
  createChatStream,
  ModelRequestError,
  startSmartChatStream,
  type ChatTurn,
  type SmartChatStart,
  type WebSource,
} from "@/lib/server/ai";
import {
  AttachmentError,
  parseChatAttachment,
  type ChatAttachment,
} from "@/lib/server/chat-attachments";
import { languageDirective } from "@/lib/server/language-hint";
import { readUserKeys } from "@/lib/server/user-keys";
import { MAX_SKILLS_CONTEXT } from "@/lib/skill-limits";

export const maxDuration = 60;

const MAX_MESSAGES = 40;
const MAX_CONTENT_LENGTH = 16000;
const MAX_BODY_BYTES = 9 * 1024 * 1024;
const PERSONA_IDS: PersonaId[] = ["general", "engineer", "business", "research"];

type IncomingMessage = ChatTurn;

function errorResponse(message: string, status: number, code: string) {
  return NextResponse.json({ error: message, code }, { status });
}

function isTransient(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);

  return message.includes("UNAVAILABLE") || message.includes('"code":503');
}

function handleRouteError(error: unknown) {
  console.error(
    "[OmniMind] Chat request failed:",
    error instanceof Error ? error.message : error,
  );

  if (error instanceof ModelRequestError) {
    return errorResponse(error.message, error.status, error.code);
  }

  if (isTransient(error)) {
    return errorResponse(
      "The selected model is busy right now. Try again in a few seconds.",
      503,
      "model_busy",
    );
  }

  return errorResponse(
    "The assistant could not respond. Check your API keys in Settings and try again.",
    502,
    "chat_failed",
  );
}

function formatSources(sources: WebSource[]) {
  const lines = sources.slice(0, 6).map((source) => {
    const title =
      source.title.replace(/[[\]()]/g, " ").replace(/\s+/g, " ").trim() ||
      "Source";

    return `- [${title}](${source.url})`;
  });

  return `\n\n**Sources**\n${lines.join("\n")}\n`;
}

function parseMessages(value: unknown): IncomingMessage[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;

  const messages: IncomingMessage[] = [];

  for (const item of value) {
    if (!item || typeof item !== "object") return null;

    const candidate = item as Record<string, unknown>;
    const role = candidate.role;
    const content = candidate.content;

    if (role !== "user" && role !== "assistant") return null;
    if (typeof content !== "string") return null;

    const text = content.trim();
    if (!text || text.length > MAX_CONTENT_LENGTH) return null;

    messages.push({ role, content: text });
  }

  return messages.slice(-MAX_MESSAGES);
}

export async function POST(request: Request) {
  const declaredLength = Number(request.headers.get("content-length") ?? "");

  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return errorResponse(
      "That upload is too large. Attach a file smaller than 6 MB, or a shorter video.",
      413,
      "payload_too_large",
    );
  }

  let payload: unknown;

  try {
    payload = await request.json();
  } catch {
    return errorResponse("Send a JSON body with a messages array.", 400, "bad_json");
  }

  const body = (payload ?? {}) as {
    messages?: unknown;
    persona?: unknown;
    model?: unknown;
    attachment?: unknown;
    webSearch?: unknown;
    skills?: unknown;
  };
  const messages = parseMessages(body.messages);

  if (!messages) {
    return errorResponse(
      `Send between 1 and ${MAX_MESSAGES} valid messages.`,
      400,
      "bad_messages",
    );
  }

  let attachment: ChatAttachment | null;

  try {
    attachment = parseChatAttachment(body.attachment);
  } catch (error) {
    if (error instanceof AttachmentError) {
      return errorResponse(error.message, error.status, error.code);
    }

    return handleRouteError(error);
  }

  const webSearch = body.webSearch === true;
  const personaId = PERSONA_IDS.includes(body.persona as PersonaId)
    ? (body.persona as PersonaId)
    : "general";
  const persona = getPersona(personaId);
  const skills =
    typeof body.skills === "string"
      ? body.skills.trim().slice(0, MAX_SKILLS_CONTEXT)
      : "";
  const lastUserMessage =
    [...messages].reverse().find((message) => message.role === "user")?.content ??
    "";
  const language = languageDirective(lastUserMessage);
  const baseSystem = skills ? `${persona.system}\n\n${skills}` : persona.system;
  const videoGuidance =
    attachment?.kind === "video"
      ? `## Video analysis
The user attached a real video, delivered to you as evenly spaced keyframes in chronological order.
- Study the frames together: subjects, setting, action, camera movement, lighting, color grade, lens feel, pacing, and any text or brands.
- Answer the user's actual question about the video: summarize events, identify objects or people, explain what happens, or answer research questions. Be specific and reference the order of frames instead of inventing details you cannot see.
- Always finish with exactly one fenced code block tagged \`video-prompt\` containing a single-line, English, text-to-video prompt of at most 380 characters that recreates the video's style and action for a new generation. Put it last, with no text after the closing fence. Never translate the contents of that block.`
      : "";
  const system = [baseSystem, language, videoGuidance]
    .filter(Boolean)
    .join("\n\n");
  const requestedModel: ModelId = isModelId(body.model) ? body.model : DEFAULT_MODEL;
  // Only Gemini handles vision/documents and live search in this stack.
  const modelId: ModelId =
    attachment || webSearch ? "gemini" : requestedModel;
  const userKeys = readUserKeys(request);
  let sources: WebSource[] = [];

  try {
    const smart: SmartChatStart | null =
      modelId === "omnimind"
        ? await startSmartChatStream({
            text: lastUserMessage,
            system,
            messages,
            signal: request.signal,
            userKeys,
          })
        : null;
    const source = smart
      ? null
      : await createChatStream({
          modelId,
          system,
          messages,
          signal: request.signal,
          userKeys,
          attachment: attachment ?? undefined,
          webSearch,
          onSources: (next) => {
            sources = next;
          },
        });
    const iterator = source ? source[Symbol.asyncIterator]() : null;
    const encoder = new TextEncoder();

    const readable = new ReadableStream<Uint8Array>({
      async start(controller) {
        try {
          if (smart) {
            controller.enqueue(encoder.encode(smart.first));
          }

          while (true) {
            const { value, done } = smart
              ? await smart.iterator.next()
              : await iterator!.next();

            if (done) break;

            if (value) {
              controller.enqueue(encoder.encode(value));
            }
          }

          if (sources.length > 0) {
            controller.enqueue(encoder.encode(formatSources(sources)));
          }

          controller.close();
        } catch (error) {
          console.error(
            "[OmniMind] Chat stream failed:",
            error instanceof Error ? error.message : error,
          );

          try {
            controller.error(
              error instanceof ModelRequestError
                ? error
                : new ModelRequestError(
                    "The selected model stopped responding mid-answer. Please try again.",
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
        void (smart
          ? smart.iterator.return?.(undefined)
          : iterator?.return?.(undefined));
      },
    });

    return new Response(readable, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
        "X-OmniMind-Model": smart ? smart.modelId : modelId,
        "X-OmniMind-Route": smart ? smart.route : "direct",
        "X-OmniMind-Smart": smart ? "1" : "0",
        "X-OmniMind-Search": webSearch ? "1" : "0",
        "X-OmniMind-Attachment": attachment ? attachment.kind : "none",
      },
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
