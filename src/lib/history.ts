import type { ModelId } from "./models";
import { isModelId } from "./models";
import type { GenerateResponse, Platform, Tone } from "./content";

export type SavedDraft = {
  id: string;
  createdAt: number;
  topic: string;
  platform: Platform;
  tone: Tone;
  hooks: string[];
  body: string[];
  model?: ModelId;
};

export const HISTORY_STORAGE_KEY = "hookcraft:history";
export const HISTORY_LIMIT = 20;

const PLATFORMS: Platform[] = ["linkedin", "x"];
const TONES: Tone[] = ["viral", "educational", "storytelling", "contrarian"];

function isSavedDraft(value: unknown): value is SavedDraft {
  if (!value || typeof value !== "object") return false;

  const draft = value as Partial<SavedDraft>;

  return (
    typeof draft.id === "string" &&
    typeof draft.createdAt === "number" &&
    typeof draft.topic === "string" &&
    PLATFORMS.includes(draft.platform as Platform) &&
    TONES.includes(draft.tone as Tone) &&
    Array.isArray(draft.hooks) &&
    draft.hooks.every((hook) => typeof hook === "string") &&
    Array.isArray(draft.body) &&
    draft.body.every((item) => typeof item === "string") &&
    (draft.model === undefined || isModelId(draft.model))
  );
}

const EMPTY_HISTORY: SavedDraft[] = [];

let cachedRaw: string | null | undefined;
let cachedDrafts: SavedDraft[] = EMPTY_HISTORY;
const listeners = new Set<() => void>();

function parseHistory(raw: string | null): SavedDraft[] {
  if (!raw) return EMPTY_HISTORY;

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return EMPTY_HISTORY;

    const drafts = parsed.filter(isSavedDraft).slice(0, HISTORY_LIMIT);
    return drafts.length === 0 ? EMPTY_HISTORY : drafts;
  } catch {
    return EMPTY_HISTORY;
  }
}

/**
 * Stable snapshot for useSyncExternalStore. Re-parses only when the raw
 * localStorage value changes, so React does not loop on new array identities.
 */
export function getHistorySnapshot(): SavedDraft[] {
  if (typeof window === "undefined") return EMPTY_HISTORY;

  const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedDrafts = parseHistory(raw);
  }

  return cachedDrafts;
}

export function getServerHistorySnapshot(): SavedDraft[] {
  return EMPTY_HISTORY;
}

export function subscribeHistory(listener: () => void) {
  listeners.add(listener);

  const handleStorage = (event: StorageEvent) => {
    if (event.key === HISTORY_STORAGE_KEY || event.key === null) {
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

export function readHistory(): SavedDraft[] {
  return getHistorySnapshot();
}

export function writeHistory(drafts: SavedDraft[]) {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.setItem(
      HISTORY_STORAGE_KEY,
      JSON.stringify(drafts.slice(0, HISTORY_LIMIT)),
    );
    cachedRaw = undefined;
    listeners.forEach((listener) => listener());
  } catch {
    // Storage can be full or blocked. The in-memory list still works.
  }
}

export function createSavedDraft({
  topic,
  result,
  body,
}: {
  topic: string;
  result: GenerateResponse;
  body: string[];
}): SavedDraft {
  return {
    id: createDraftId(),
    createdAt: Date.now(),
    topic: topic.trim() || "Untitled draft",
    platform: result.platform,
    tone: result.tone,
    hooks: result.hooks,
    body,
    ...(result.model ? { model: result.model } : {}),
  };
}

function createDraftId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }

  return `draft-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}
