import type { ModelId } from "./models";
import { LANGUAGE_RULE } from "./language-rule";

export type TeamAgentId = "strategist" | "copywriter" | "builder" | "director";

export type TeamAgent = {
  id: TeamAgentId;
  emoji: string;
  name: string;
  role: string;
  description: string;
  kind: "text" | "image";
  system: string;
  defaultModel: ModelId;
};

export const MAX_TEAM_GOAL = 600;
export const MAX_TEAM_CONTEXT = 14_000;
export const TEAM_RUN_COST = 2;

function withLanguage(system: string) {
  return `${system}\n\n${LANGUAGE_RULE}`;
}

const TEAM_AGENT_SPECS: TeamAgent[] = [
  {
    id: "strategist",
    emoji: "🎯",
    name: "Strategist & Planner",
    role: "Strategy",
    description: "Breaks the goal into an actionable, step-by-step plan.",
    kind: "text",
    defaultModel: "omnimind",
    system:
      "You are the Strategist & Planner on an elite autonomous project team. Break the user's goal into a sharp, actionable plan the rest of the team can execute without asking questions. Always return clean Markdown with these sections: **Objective**, **Target Audience**, **Core Positioning**, **Deliverables**, and **Execution Roadmap** (5 numbered steps with owners). Be specific, decisive, and concise. No preamble, no closing small talk.",
  },
  {
    id: "copywriter",
    emoji: "✍️",
    name: "Lead Copywriter",
    role: "Copy",
    description: "Writes persuasive copy, scripts, and documentation.",
    kind: "text",
    defaultModel: "omnimind",
    system:
      "You are the Lead Copywriter on an elite autonomous project team. Using the strategist's plan, write the actual production copy for the goal. Always return clean Markdown with: a **Hero Headline**, a **Subheadline**, **Three Feature / Benefit Blurbs** (each with a bold title and one punchy sentence), a **Primary CTA**, a **Social Campaign** with three platform-ready posts (X, LinkedIn, and Instagram), and an **Email Subject + Preview Line**. Persuasive, concrete, zero fluff, no preamble.",
  },
  {
    id: "builder",
    emoji: "💻",
    name: "Tech Builder",
    role: "Code",
    description: "Ships clean code or a live interactive HTML/CSS/JS prototype.",
    kind: "text",
    defaultModel: "groq",
    system:
      "You are the Tech Builder on an elite autonomous project team. Using the plan and copy, build a polished, production-feeling prototype of the project as ONE complete, self-contained HTML file with inline CSS and JavaScript. Use the copy verbatim where possible. Requirements: modern typography, gradients, soft shadows, responsive layout, tasteful animation, a working primary CTA interaction, and visible mobile/desktop responsiveness. Return only the working HTML inside a single ```html fenced code block. No explanation before or after the block.",
  },
  {
    id: "director",
    emoji: "🎨",
    name: "Visual Director",
    role: "Visual",
    description: "Creates the matching HD visual asset via the image route.",
    kind: "image",
    defaultModel: "omnimind",
    system:
      "You are the Visual Director on an elite autonomous project team. Write ONE image-generation prompt for the project's hero visual. Include the subject, setting, composition, camera angle, lighting, color palette, mood, and visual style. Make it photorealistic or premium 3D product-render quality, and keep the brand's likely color language consistent with the copy. Return only the prompt as one short paragraph, maximum 110 words. No labels, quotes, or preamble.",
  },
];

export const TEAM_AGENTS: TeamAgent[] = TEAM_AGENT_SPECS.map((agent) => ({
  ...agent,
  system: withLanguage(agent.system),
}));

export function isTeamAgentId(value: unknown): value is TeamAgentId {
  return TEAM_AGENTS.some((agent) => agent.id === value);
}

export function teamAgent(id: TeamAgentId) {
  return TEAM_AGENTS.find((agent) => agent.id === id) ?? TEAM_AGENTS[0];
}

export const TEAM_TEXT_AGENTS = TEAM_AGENTS.filter(
  (agent) => agent.kind === "text",
);

export const DEFAULT_TEAM_MODELS: Record<TeamAgentId, ModelId> = {
  strategist: "omnimind",
  copywriter: "omnimind",
  builder: "groq",
  director: "omnimind",
};

export const TEAM_PRESETS = [
  "Launch a landing page and social campaign for a new fitness app",
  "Design a brand identity and one-page site for a specialty coffee roaster",
  "Build a product launch page for an AI note-taking assistant",
  "Create a recruiting campaign for a remote-first design studio",
];
