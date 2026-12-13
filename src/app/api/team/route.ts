import { NextResponse } from "next/server";
import {
  DEFAULT_MODEL,
  isModelId,
  type ModelId,
} from "@/lib/models";
import {
  isTeamAgentId,
  MAX_TEAM_CONTEXT,
  MAX_TEAM_GOAL,
  teamAgent,
  type TeamAgentId,
} from "@/lib/team";
import { completeModelText, ModelRequestError } from "@/lib/server/ai";
import { languageDirective } from "@/lib/server/language-hint";
import { resolveSmartRoute } from "@/lib/server/smart-routing";
import { readUserKeys } from "@/lib/server/user-keys";
import { MAX_SKILLS_CONTEXT } from "@/lib/skill-limits";

export const maxDuration = 90;

type TeamRequest = {
  agent?: unknown;
  goal?: unknown;
  context?: unknown;
  model?: unknown;
  skills?: unknown;
};

const TEMPERATURES: Record<TeamAgentId, number> = {
  strategist: 0.6,
  copywriter: 0.85,
  builder: 0.35,
  director: 0.7,
};

const MAX_TOKENS: Record<TeamAgentId, number> = {
  strategist: 1600,
  copywriter: 1800,
  builder: 5000,
  director: 700,
};

const ATTEMPT_TIMEOUTS: Record<TeamAgentId, number> = {
  strategist: 40_000,
  copywriter: 45_000,
  builder: 70_000,
  director: 30_000,
};

function errorResponse(message: string, status: number, code: string) {
  return NextResponse.json({ error: message, code }, { status });
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () =>
        reject(
          new ModelRequestError(
            "The selected model took too long to respond. Please try again or pick another model.",
            504,
            "timeout",
          ),
        ),
      ms,
    );
  });

  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function isTransient(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);

  return message.includes("UNAVAILABLE") || message.includes('"code":503');
}

export async function POST(request: Request) {
  let payload: TeamRequest;

  try {
    payload = (await request.json()) as TeamRequest;
  } catch {
    return errorResponse("The request body was not valid JSON.", 400, "bad_request");
  }

  const agentId = payload.agent;
  const goal = typeof payload.goal === "string" ? payload.goal.trim() : "";
  const context =
    typeof payload.context === "string" ? payload.context.trim() : "";
  const modelId: ModelId = isModelId(payload.model)
    ? payload.model
    : DEFAULT_MODEL;
  const skills =
    typeof payload.skills === "string"
      ? payload.skills.trim().slice(0, MAX_SKILLS_CONTEXT)
      : "";

  if (!isTeamAgentId(agentId)) {
    return errorResponse("Choose a valid AI Team member.", 400, "bad_agent");
  }

  if (goal.length < 5) {
    return errorResponse(
      "Describe the project goal with a little more detail.",
      400,
      "goal_too_short",
    );
  }

  if (goal.length > MAX_TEAM_GOAL) {
    return errorResponse(
      `Keep the project goal under ${MAX_TEAM_GOAL} characters.`,
      400,
      "goal_too_long",
    );
  }

  if (context.length > MAX_TEAM_CONTEXT) {
    return errorResponse(
      "The team context is too large. Try a shorter project goal.",
      400,
      "context_too_long",
    );
  }

  const agent = teamAgent(agentId);
  const language = languageDirective(goal);
  const baseSystem = skills ? `${agent.system}\n\n${skills}` : agent.system;
  const system = language ? `${baseSystem}\n\n${language}` : baseSystem;
  const prompt = [
    `Project goal:\n${goal}`,
    context
      ? `Work already delivered by the team:\n\n${context}`
      : "This is the first step. No earlier team output exists yet.",
    `You are the ${agent.name}. Deliver your part now, following your role instructions exactly.`,
  ].join("\n\n");

  const userKeys = readUserKeys(request);
  const route = modelId === "omnimind" ? resolveSmartRoute(goal) : null;
  const candidates: ModelId[] = route ? route.order : [modelId];
  let lastError: unknown = null;

  for (const candidate of candidates) {
    if (request.signal.aborted) break;

    const attempts = candidate === "openrouter" ? 2 : 1;

    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      try {
        const text = await withTimeout(
          completeModelText({
            modelId: candidate,
            userKeys,
            system,
            prompt,
            temperature: TEMPERATURES[agent.id],
            maxTokens: MAX_TOKENS[agent.id],
            signal: AbortSignal.any([
              request.signal,
              AbortSignal.timeout(ATTEMPT_TIMEOUTS[agent.id]),
            ]),
          }),
          ATTEMPT_TIMEOUTS[agent.id] + 5_000,
        );

        if (!text.trim()) {
          throw new ModelRequestError(
            `${agent.name} returned an empty response. Please try again.`,
            502,
            "empty_response",
          );
        }

        return NextResponse.json({
          agent: agent.id,
          text: text.trim(),
          model: candidate,
        });
      } catch (error) {
        lastError = error;

        const isAuthError =
          error instanceof ModelRequestError &&
          (error.code === "missing_key" || error.code === "model_auth");

        if (isAuthError || attempt >= attempts || request.signal.aborted) break;

        console.warn(
          `[OmniMind] Team ${agent.id} / ${candidate} failed, retrying:`,
          error instanceof Error ? error.message : error,
        );
      }
    }

    if (route) {
      console.warn(
        `[OmniMind] Team ${agent.id}: ${candidate} failed, trying the next provider.`,
      );
    }
  }

  console.error(
    `[OmniMind] Team ${agent.id} failed:`,
    lastError instanceof Error ? lastError.message : lastError,
  );

  if (lastError instanceof ModelRequestError) {
    return errorResponse(lastError.message, lastError.status, lastError.code);
  }

  if (isTransient(lastError)) {
    return errorResponse(
      "The selected model is busy right now. Try again in a few seconds.",
      503,
      "model_busy",
    );
  }

  return errorResponse(
    `${agent.name} could not finish. Check the selected model's API key and try again.`,
    502,
    "team_agent_failed",
  );
}
