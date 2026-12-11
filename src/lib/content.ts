import type { ModelId } from "./models";

export type Platform = "linkedin" | "x";
export type Tone = "viral" | "educational" | "storytelling" | "contrarian";

export type PlatformOption = {
  id: Platform;
  label: string;
  shortLabel: string;
  description: string;
};

export type ToneOption = {
  id: Tone;
  label: string;
  description: string;
};

export const PLATFORMS: PlatformOption[] = [
  {
    id: "linkedin",
    label: "LinkedIn Post",
    shortLabel: "LinkedIn",
    description: "Authority-building, long-form",
  },
  {
    id: "x",
    label: "X (Twitter) Thread",
    shortLabel: "X thread",
    description: "Punchy, high-velocity",
  },
];

export const TONES: ToneOption[] = [
  {
    id: "viral",
    label: "Viral & Punchy",
    description: "Short sentences. Big tension. Zero fluff.",
  },
  {
    id: "educational",
    label: "Educational",
    description: "Clear, useful, and built to save.",
  },
  {
    id: "storytelling",
    label: "Storytelling",
    description: "A specific moment with a real payoff.",
  },
  {
    id: "contrarian",
    label: "Contrarian",
    description: "A sharp take that earns its argument.",
  },
];

export type GenerateResponse = {
  hooks: string[];
  body: string[];
  platform: Platform;
  tone: Tone;
  model?: ModelId;
};

export function getPlatform(id: Platform): PlatformOption {
  return PLATFORMS.find((platform) => platform.id === id) ?? PLATFORMS[0];
}

export function getTone(id: Tone): ToneOption {
  return TONES.find((tone) => tone.id === id) ?? TONES[0];
}

/**
 * Swap the opening line of a draft for a chosen hook while keeping the rest
 * of the draft intact. The opening paragraph is replaced when the draft has
 * one, otherwise only the first line changes.
 */
export function replaceOpeningLine(text: string, hook: string) {
  const opening = hook.trim();

  if (!opening) return text;

  const paragraphBreak = text.search(/\n[ \t]*\n/);
  if (paragraphBreak !== -1) {
    return `${opening}${text.slice(paragraphBreak)}`;
  }

  const lineBreak = text.indexOf("\n");
  if (lineBreak !== -1) {
    return `${opening}${text.slice(lineBreak)}`;
  }

  return opening;
}

/**
 * Return just the opening paragraph (or first line) of a draft.
 */
export function openingLine(text: string) {
  const paragraphBreak = text.search(/\n[ \t]*\n/);
  if (paragraphBreak !== -1) return text.slice(0, paragraphBreak);

  const lineBreak = text.indexOf("\n");
  return lineBreak === -1 ? text : text.slice(0, lineBreak);
}

export function draftToText(result: GenerateResponse) {
  return result.platform === "linkedin"
    ? (result.body[0] ?? "")
    : result.body.join("\n\n");
}

export const EXAMPLE_TOPICS = [
  {
    label: "AI agents",
    value: "Why AI agents give small teams an unfair advantage",
  },
  {
    label: "Cold outreach",
    value: "The real reason cold outreach stopped working",
  },
  {
    label: "Build in public",
    value: "What shipping 30 projects in one year taught me about building in public",
  },
];

export const MAX_TOPIC_LENGTH = 800;
export const MAX_TWEET_LENGTH = 280;

export function countWords(text: string) {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

export function countCharacters(text: string) {
  return Array.from(text).length;
}

export function estimateReadTime(text: string) {
  const words = countWords(text);
  return Math.max(1, Math.ceil(words / 220));
}
