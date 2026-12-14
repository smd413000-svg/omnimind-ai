"use client";

import { useSyncExternalStore } from "react";
import { useHydrated } from "./hydration";
import { customModelHeaders } from "./custom-model";

export type UserApiKeyId =
  | "gemini"
  | "groq"
  | "hf"
  | "openrouter"
  | "pollinations"
  | "custom";

export type UserApiKeys = Record<UserApiKeyId, string>;

const STORAGE_KEY = "omnimind_api_keys_v1";
const MAX_KEY_LENGTH = 400;

export const EMPTY_USER_KEYS: UserApiKeys = {
  gemini: "",
  groq: "",
  hf: "",
  openrouter: "",
  pollinations: "",
  custom: "",
};

let cachedRaw: string | null | undefined;
let cached: UserApiKeys = EMPTY_USER_KEYS;
let storageBound = false;
const listeners = new Set<() => void>();

function normalize(value: unknown) {
  return typeof value === "string" ? value.trim().slice(0, MAX_KEY_LENGTH) : "";
}

function parse(raw: string | null): UserApiKeys {
  if (!raw) return EMPTY_USER_KEYS;

  try {
    const data = JSON.parse(raw) as Record<string, unknown>;
    const keys: UserApiKeys = {
      gemini: normalize(data.gemini),
      groq: normalize(data.groq),
      hf: normalize(data.hf),
      openrouter: normalize(data.openrouter),
      pollinations: normalize(data.pollinations),
      custom: normalize(data.custom),
    };

    return keys.gemini ||
      keys.groq ||
      keys.hf ||
      keys.openrouter ||
      keys.pollinations ||
      keys.custom
      ? keys
      : EMPTY_USER_KEYS;
  } catch {
    return EMPTY_USER_KEYS;
  }
}

function emit() {
  for (const listener of listeners) listener();
}

function bindStorage() {
  if (storageBound || typeof window === "undefined") return;

  storageBound = true;
  window.addEventListener("storage", (event) => {
    if (event.key !== STORAGE_KEY) return;

    cachedRaw = undefined;
    emit();
  });
}

export function getUserKeys(): UserApiKeys {
  if (typeof window === "undefined") return EMPTY_USER_KEYS;

  bindStorage();

  const raw = window.localStorage.getItem(STORAGE_KEY);

  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cached = parse(raw);
  }

  return cached;
}

export function getServerUserKeys(): UserApiKeys {
  return EMPTY_USER_KEYS;
}

export function hasAnyUserKey(keys: UserApiKeys = getUserKeys()) {
  return Boolean(
    keys.gemini ||
      keys.groq ||
      keys.hf ||
      keys.openrouter ||
      keys.pollinations ||
      keys.custom,
  );
}

export function saveUserKeys(next: UserApiKeys) {
  if (typeof window === "undefined") return;

  const keys: UserApiKeys = {
    gemini: normalize(next.gemini),
    groq: normalize(next.groq),
    hf: normalize(next.hf),
    openrouter: normalize(next.openrouter),
    pollinations: normalize(next.pollinations),
    custom: normalize(next.custom),
  };

  if (
    !keys.gemini &&
    !keys.groq &&
    !keys.hf &&
    !keys.openrouter &&
    !keys.pollinations &&
    !keys.custom
  ) {
    clearUserKeys();
    return;
  }

  const raw = JSON.stringify(keys);

  window.localStorage.setItem(STORAGE_KEY, raw);
  cachedRaw = raw;
  cached = keys;
  emit();
}

export function clearUserKeys() {
  if (typeof window === "undefined") return;

  window.localStorage.removeItem(STORAGE_KEY);
  cachedRaw = null;
  cached = EMPTY_USER_KEYS;
  emit();
}

export function subscribeUserKeys(callback: () => void) {
  listeners.add(callback);
  bindStorage();

  return () => {
    listeners.delete(callback);
  };
}

export function useUserKeys() {
  const keys = useSyncExternalStore(
    subscribeUserKeys,
    getUserKeys,
    getServerUserKeys,
  );
  const hydrated = useHydrated();

  // Keep the hydration render identical to SSR; saved keys appear after mount.
  return hydrated ? keys : EMPTY_USER_KEYS;
}

/**
 * Headers only carry keys the visitor explicitly saved. They are read per
 * request by the API routes and never stored on the server.
 */
export function userKeyHeaders(): Record<string, string> {
  const keys = getUserKeys();
  const headers: Record<string, string> = customModelHeaders();

  if (keys.gemini) headers["x-user-gemini-key"] = keys.gemini;
  if (keys.groq) headers["x-user-groq-key"] = keys.groq;
  if (keys.hf) headers["x-user-hf-key"] = keys.hf;
  if (keys.openrouter) headers["x-user-openrouter-key"] = keys.openrouter;
  if (keys.pollinations) headers["x-user-pollinations-key"] = keys.pollinations;
  if (keys.custom) headers["x-user-custom-key"] = keys.custom;

  return headers;
}
