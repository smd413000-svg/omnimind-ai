"use client";

import { useSyncExternalStore } from "react";
import { useHydrated } from "./hydration";
import { isProActive, subscribePro } from "./pro";
import { hasAnyUserKey, subscribeUserKeys } from "./user-keys";

export type UsageKind = "chat" | "image" | "video" | "voice";

export const FREE_LIMITS: Record<UsageKind, number> = {
  chat: 20,
  image: 3,
  video: 2,
  voice: 3,
};

export type DailyUsageSnapshot = {
  counts: Record<UsageKind, number>;
  limits: Record<UsageKind, number>;
  remaining: Record<UsageKind, number>;
  unlimited: boolean;
  resetsAt: number;
};

type StoredUsage = {
  dayStart: number;
  counts: Record<UsageKind, number>;
};

const STORAGE_KEY = "omnimind_daily_usage_v1";
const ZERO_COUNTS: Record<UsageKind, number> = {
  chat: 0,
  image: 0,
  video: 0,
  voice: 0,
};

const SERVER_SNAPSHOT: DailyUsageSnapshot = {
  counts: ZERO_COUNTS,
  limits: FREE_LIMITS,
  remaining: FREE_LIMITS,
  unlimited: false,
  resetsAt: 0,
};

let cachedKey = "";
let cached: DailyUsageSnapshot = SERVER_SNAPSHOT;
let storageBound = false;
const listeners = new Set<() => void>();

function startOfLocalDay(now: number) {
  const date = new Date(now);

  date.setHours(0, 0, 0, 0);

  return date.getTime();
}

function cleanCount(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : 0;
}

function parse(raw: string | null): StoredUsage | null {
  if (!raw) return null;

  try {
    const data = JSON.parse(raw) as {
      dayStart?: unknown;
      counts?: Record<string, unknown>;
    };

    if (typeof data.dayStart !== "number" || !data.counts) return null;

    return {
      dayStart: data.dayStart,
      counts: {
        chat: cleanCount(data.counts.chat),
        image: cleanCount(data.counts.image),
        video: cleanCount(data.counts.video),
        voice: cleanCount(data.counts.voice),
      },
    };
  } catch {
    return null;
  }
}

function readState(): StoredUsage {
  const dayStart = startOfLocalDay(Date.now());

  if (typeof window === "undefined") {
    return { dayStart, counts: { ...ZERO_COUNTS } };
  }

  const stored = parse(window.localStorage.getItem(STORAGE_KEY));

  if (!stored || stored.dayStart !== dayStart) {
    return { dayStart, counts: { ...ZERO_COUNTS } };
  }

  return stored;
}

function buildSnapshot(state: StoredUsage, unlimited: boolean): DailyUsageSnapshot {
  const remaining = {
    chat: Math.max(0, FREE_LIMITS.chat - state.counts.chat),
    image: Math.max(0, FREE_LIMITS.image - state.counts.image),
    video: Math.max(0, FREE_LIMITS.video - state.counts.video),
    voice: Math.max(0, FREE_LIMITS.voice - state.counts.voice),
  };

  return {
    counts: state.counts,
    limits: FREE_LIMITS,
    remaining,
    unlimited,
    resetsAt: state.dayStart + 24 * 60 * 60 * 1000,
  };
}

function emit() {
  for (const listener of listeners) listener();
}

function bindStorage() {
  if (storageBound || typeof window === "undefined") return;

  storageBound = true;
  window.addEventListener("storage", (event) => {
    if (event.key !== STORAGE_KEY) return;

    cachedKey = "";
    emit();
  });
}

export function getDailyUsage(): DailyUsageSnapshot {
  const state = readState();
  const unlimited = hasAnyUserKey() || isProActive();
  const key = [
    state.dayStart,
    state.counts.chat,
    state.counts.image,
    state.counts.video,
    state.counts.voice,
    unlimited ? "unlimited" : "free",
  ].join(":");

  if (key !== cachedKey) {
    cachedKey = key;
    cached = buildSnapshot(state, unlimited);
  }

  return cached;
}

function getServerUsage(): DailyUsageSnapshot {
  return SERVER_SNAPSHOT;
}

export function subscribeDailyUsage(callback: () => void) {
  listeners.add(callback);
  bindStorage();

  const unsubscribeKeys = subscribeUserKeys(callback);
  const unsubscribePro = subscribePro(callback);

  return () => {
    listeners.delete(callback);
    unsubscribeKeys();
    unsubscribePro();
  };
}

export function useDailyUsage() {
  const snapshot = useSyncExternalStore(
    subscribeDailyUsage,
    getDailyUsage,
    getServerUsage,
  );
  const hydrated = useHydrated();

  // The first client render must match the server HTML exactly, so stored
  // credits and API-key state are only read once the component has mounted.
  return hydrated ? snapshot : SERVER_SNAPSHOT;
}

/** Pro and BYOK visitors get unlimited usage, so their requests never burn free credits. */
export function consumeUsage(kind: UsageKind) {
  if (typeof window === "undefined" || hasAnyUserKey() || isProActive()) return;

  const state = readState();

  state.counts[kind] += 1;

  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  cachedKey = "";
  emit();
}

export function canUseFree(kind: UsageKind) {
  const snapshot = getDailyUsage();

  return snapshot.unlimited || snapshot.remaining[kind] > 0;
}

export function usageLimitMessage(kind: UsageKind) {
  const limit = FREE_LIMITS[kind];
  const noun =
    kind === "chat"
      ? "chats"
      : kind === "image"
        ? "images"
        : kind === "video"
          ? "videos"
          : "voice generations";

  return `You have used all ${limit} free ${noun} for today. Add your own API key in Settings for unlimited free use, or unlock lifetime OmniMind Pro access in Upgrade to Pro.`;
}
