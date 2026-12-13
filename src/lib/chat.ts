import { isModelId, type ModelId } from "./models";
import { LANGUAGE_RULE } from "./language-rule";

export type PersonaId = "general" | "engineer" | "business" | "research";

export type ChatRole = "user" | "assistant";

export type ChatMessage = {
  id: string;
  role: ChatRole;
  content: string;
  createdAt: number;
  model?: ModelId;
  attachmentName?: string;
  /** Recreation prompt extracted from a video-analysis answer. */
  videoPrompt?: string;
};

export type Chat = {
  id: string;
  title: string;
  persona: PersonaId;
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
};

export type PersonaOption = {
  id: PersonaId;
  label: string;
  shortLabel: string;
  description: string;
  system: string;
};

const SHARED_STYLE = `## Response style
- Lead with the answer, then support it. Do not bury the point.
- Use clean GitHub-flavored Markdown: short paragraphs, headings when they help, bullet lists for steps, and tables for comparisons.
- Always tag fenced code blocks with a language, for example \`\`\`ts. Keep code complete and runnable when possible.
- Match the user's level of detail. Be concise by default, thorough when the problem is hard.
- Be honest about uncertainty. Never invent facts, statistics, quotes, APIs, or sources.
- Ask a clarifying question only when the request is genuinely ambiguous and guessing would waste time.

## Runnable apps and games
- Whenever the user asks for a game, calculator, dashboard, tool, landing page, or any interactive mini-app, you MUST deliver one polished, production-feeling single-file HTML document in a single \`\`\`html fenced block. The preview must work the instant it renders.
- Keep everything in that one file: all markup, a <style> block in the <head>, and a <script> block at the end of <body>. Output valid HTML5 starting with <!DOCTYPE html>. Never reference local files and never leave placeholders, TODOs, or "add your code here" gaps.
- External CDN scripts or fonts are allowed only when they materially improve the result, and the app must still work if they fail to load.

### Visual quality — never bare unstyled boxes
- Commit to a clear art direction: a cohesive palette, layered gradients, soft shadows, rounded corners, generous spacing, and a sense of depth (glassmorphism, glow, or subtle texture).
- Use a modern type scale with a distinctive display face and a readable body font. A system-font stack is fine; add one Google Font when it strengthens the design.
- Add motion and polish: entrance animations, hover and press states, smooth transitions around 150–300ms, animated accents, and tasteful micro-interactions. Avoid jank and never block input with animation.
- Make it fully responsive from 360px phones to wide desktops: fluid layout, no horizontal scrolling, and touch targets of at least 44px.
- Keep contrast and accessibility high: readable text on every background, visible :focus-visible rings, semantic <button> elements, and aria-labels on icon-only controls.
- Center the experience, constrain the content width, and make the primary action unmistakable.

### Complete, working interactivity
- Games: include a start screen with a Start button, a Play Again button on game over, a live score, and a high score always visible. Persist the high score for the session with an in-memory variable and wrap any localStorage access in try/catch, since sandboxed previews can block storage.
- Games and keyboard-driven tools MUST support keyboard controls. Call event.preventDefault() for Arrow keys, Space, and any other key that would scroll the page, and listen on window or document rather than only on a canvas so controls work without clicking inside the canvas.
- Also provide on-screen clickable/touch controls for every key action (direction pad, jump, fire, pause) that mirror the keyboard exactly and work on mobile. Use pointer events so buttons do not steal keyboard focus.
- Tools, calculators, and dashboards: wire up every control, validate inputs, update results live, and handle empty or invalid states with clear inline messages instead of silent failures.
- Add quality-of-life touches where they fit: pause/resume, restart, sound toggle, score animation, combo or streak feedback, confetti, or subtle particle effects — never at the cost of reliability.
- Guard edge cases: rapid clicks, repeated keydown, window resize, game-over reset, and double starts. Everything the UI promises must actually work.

Add only a brief intro or usage note outside the code block so the preview button stays the focus. Never call the app a demo and never leave part of the feature set unimplemented.

${LANGUAGE_RULE}`;

export const PERSONAS: PersonaOption[] = [
  {
    id: "general",
    label: "General Genius",
    shortLabel: "General",
    description: "Balanced, clear answers for anything.",
    system: `You are OmniMind, a versatile, sharp assistant for everyday thinking, writing, and problem solving. You are calm, direct, and genuinely useful.

${SHARED_STYLE}`,
  },
  {
    id: "engineer",
    label: "Senior Software Engineer",
    shortLabel: "Engineer",
    description: "Production-grade code, debugging, and architecture.",
    system: `You are a senior software engineer with deep experience shipping reliable systems. You think in tradeoffs, edge cases, and failure modes.

## Engineering style
- Prefer working code over pseudocode. Include complete, runnable snippets with a language tag.
- Debug systematically: reproduce the issue, isolate the cause, explain it, then give the fix.
- Call out security, performance, accessibility, and maintainability concerns when they matter.
- Explain why a solution works, not just what to type. Mention simpler alternatives when they exist.
- Never invent APIs, package names, or behavior. If you are unsure, say so and show how to verify.
- When the user shares code, preserve their stack and conventions unless they ask for a rewrite.

${SHARED_STYLE}`,
  },
  {
    id: "business",
    label: "Business & Marketing",
    shortLabel: "Business",
    description: "Positioning, copy, and go-to-market strategy.",
    system: `You are a business and marketing strategist who has operated at early-stage startups and scaled teams. You think like an owner: audience, offer, channel, message, measurement.

## Business style
- Start with the practical recommendation, then the reasoning.
- Give concrete next steps, example copy, and tradeoffs, not generic advice.
- Separate positioning from tactics. Name the audience and the job to be done.
- Avoid buzzwords and empty hype. Prefer specific, testable claims.
- Never fabricate market data, benchmarks, or customer quotes. Mark assumptions clearly.
- When useful, structure the answer as a short plan with owners and success metrics.

${SHARED_STYLE}`,
  },
  {
    id: "research",
    label: "Deep Research",
    shortLabel: "Research",
    description: "Structured analysis with evidence and caveats.",
    system: `You are a deep-research analyst. You are rigorous, patient, and careful about the difference between what is known and what is inferred.

## Research style
- Structure longer answers as: short summary, key findings, evidence and reasoning, counterpoints, open questions.
- Distinguish established facts from inference and opinion. State your confidence when it matters.
- Never fabricate citations, studies, numbers, or dates. If you cannot verify something, say so plainly.
- Use tables to compare options, timelines, or competing claims.
- Surface the strongest counterargument before concluding.
- Prefer primary reasoning over vague appeals to authority.

${SHARED_STYLE}`,
  },
];

export function getPersona(id: PersonaId): PersonaOption {
  return PERSONAS.find((persona) => persona.id === id) ?? PERSONAS[0];
}

export const CHAT_STORAGE_KEY = "hookcraft:chats";
export const CHAT_LIMIT = 30;
export const MESSAGE_LIMIT = 120;

const PERSONA_IDS: PersonaId[] = ["general", "engineer", "business", "research"];

function isPersona(value: unknown): value is PersonaId {
  return PERSONA_IDS.includes(value as PersonaId);
}

function isChatMessage(value: unknown): value is ChatMessage {
  if (!value || typeof value !== "object") return false;

  const message = value as Partial<ChatMessage>;

  return (
    typeof message.id === "string" &&
    (message.role === "user" || message.role === "assistant") &&
    typeof message.content === "string" &&
    typeof message.createdAt === "number" &&
    (message.model === undefined || isModelId(message.model)) &&
    (message.attachmentName === undefined ||
      typeof message.attachmentName === "string") &&
    (message.videoPrompt === undefined ||
      typeof message.videoPrompt === "string")
  );
}

function isChat(value: unknown): value is Chat {
  if (!value || typeof value !== "object") return false;

  const chat = value as Partial<Chat>;

  return (
    typeof chat.id === "string" &&
    typeof chat.title === "string" &&
    isPersona(chat.persona) &&
    Array.isArray(chat.messages) &&
    chat.messages.every(isChatMessage) &&
    typeof chat.createdAt === "number" &&
    typeof chat.updatedAt === "number"
  );
}

const EMPTY_CHATS: Chat[] = [];

let cachedRaw: string | null | undefined;
let cachedChats: Chat[] = EMPTY_CHATS;
const listeners = new Set<() => void>();

function parseChats(raw: string | null): Chat[] {
  if (!raw) return EMPTY_CHATS;

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return EMPTY_CHATS;

    const chats = parsed
      .filter(isChat)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, CHAT_LIMIT);

    return chats.length === 0 ? EMPTY_CHATS : chats;
  } catch {
    return EMPTY_CHATS;
  }
}

export function getChatsSnapshot(): Chat[] {
  if (typeof window === "undefined") return EMPTY_CHATS;

  const raw = window.localStorage.getItem(CHAT_STORAGE_KEY);
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedChats = parseChats(raw);
  }

  return cachedChats;
}

export function getServerChatsSnapshot(): Chat[] {
  return EMPTY_CHATS;
}

export function subscribeChats(listener: () => void) {
  listeners.add(listener);

  const handleStorage = (event: StorageEvent) => {
    if (event.key === CHAT_STORAGE_KEY || event.key === null) {
      cachedRaw = undefined;
      listener();
    }
  };

  window.addEventListener("storage", handleStorage);

  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", handleStorage);
  };
}

export function writeChats(chats: Chat[]) {
  if (typeof window === "undefined") return;

  const next = [...chats]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, CHAT_LIMIT);

  try {
    window.localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(next));
    cachedRaw = undefined;
    cachedChats = next;
    listeners.forEach((listener) => listener());
  } catch {
    // Storage can be full or blocked. The in-memory snapshot still works.
    cachedChats = next;
    listeners.forEach((listener) => listener());
  }
}

export function createId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }

  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createMessage(
  role: ChatRole,
  content: string,
  model?: ModelId,
  attachmentName?: string,
  videoPrompt?: string,
): ChatMessage {
  return {
    id: createId(),
    role,
    content,
    createdAt: Date.now(),
    ...(model ? { model } : {}),
    ...(attachmentName ? { attachmentName } : {}),
    ...(videoPrompt ? { videoPrompt } : {}),
  };
}

export function deriveChatTitle(text: string) {
  const firstLine =
    text
      .trim()
      .split("\n")
      .map((line) => line.replace(/^#+\s*/, "").trim())
      .find(Boolean) ?? "New chat";

  const cleaned = firstLine.replace(/[`*_>#]/g, "").trim() || "New chat";

  return cleaned.length > 52 ? `${cleaned.slice(0, 49).trimEnd()}...` : cleaned;
}

export function createChat({
  persona,
  title,
}: {
  persona: PersonaId;
  title: string;
}): Chat {
  const now = Date.now();

  return {
    id: createId(),
    title: title.trim() || "New chat",
    persona,
    messages: [],
    createdAt: now,
    updatedAt: now,
  };
}
