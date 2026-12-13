"use client";

import { useSyncExternalStore } from "react";
import {
  DEFAULT_CUSTOM_PROVIDER,
  customProvider,
  isCustomProviderId,
  sanitizeCustomModelId,
  type CustomProviderId,
} from "./custom-model-shared";
import { useHydrated } from "./hydration";

export type CustomModelConfig = {
  provider: CustomProviderId;
  model: string;
};

const STORAGE_KEY = "omnimind_custom_model_v1";

export const EMPTY_CUSTOM_MODEL: CustomModelConfig = {
  provider: DEFAULT_CUSTOM_PROVIDER,
  model: "",
};

let cachedRaw: string | null | undefined;
let cached: CustomModelConfig = EMPTY_CUSTOM_MODEL;
let storageBound = false;
const listeners = new Set<() => void>();

function normalize(value: unknown): CustomModelConfig {
  if (!value || typeof value !== "object") return EMPTY_CUSTOM_MODEL;

  const candidate = value as Record<string, unknown>;
  const model = sanitizeCustomModelId(candidate.model);

  if (!model) return EMPTY_CUSTOM_MODEL;

  return {
    provider: isCustomProviderId(candidate.provider)
      ? candidate.provider
      : DEFAULT_CUSTOM_PROVIDER,
    model,
  };
}

function parse(raw: string | null): CustomModelConfig {
  if (!raw) return EMPTY_CUSTOM_MODEL;

  try {
    return normalize(JSON.parse(raw));
  } catch {
    return EMPTY_CUSTOM_MODEL;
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

export function getCustomModel(): CustomModelConfig {
  if (typeof window === "undefined") return EMPTY_CUSTOM_MODEL;

  bindStorage();

  const raw = window.localStorage.getItem(STORAGE_KEY);

  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cached = parse(raw);
  }

  return cached;
}

export function getServerCustomModel(): CustomModelConfig {
  return EMPTY_CUSTOM_MODEL;
}

export function saveCustomModel(next: CustomModelConfig) {
  if (typeof window === "undefined") return;

  const config = normalize(next);

  if (!config.model) {
    clearCustomModel();
    return;
  }

  const raw = JSON.stringify(config);

  window.localStorage.setItem(STORAGE_KEY, raw);
  cachedRaw = raw;
  cached = config;
  emit();
}

export function clearCustomModel() {
  if (typeof window === "undefined") return;

  window.localStorage.removeItem(STORAGE_KEY);
  cachedRaw = null;
  cached = EMPTY_CUSTOM_MODEL;
  emit();
}

export function subscribeCustomModel(callback: () => void) {
  listeners.add(callback);
  bindStorage();

  return () => {
    listeners.delete(callback);
  };
}

export function useCustomModel() {
  const config = useSyncExternalStore(
    subscribeCustomModel,
    getCustomModel,
    getServerCustomModel,
  );
  const hydrated = useHydrated();

  return hydrated ? config : EMPTY_CUSTOM_MODEL;
}

export function isCustomModelReady(config: CustomModelConfig = getCustomModel()) {
  return Boolean(config.model.trim());
}

export function customModelLabel(config: CustomModelConfig = getCustomModel()) {
  if (!config.model) return "Not configured";

  return `${customProvider(config.provider).label} · ${config.model}`;
}

/** Per-request headers for the selected custom model. */
export function customModelHeaders(
  config: CustomModelConfig = getCustomModel(),
): Record<string, string> {
  if (!config.model) return {};

  return {
    "x-user-custom-provider": config.provider,
    "x-user-custom-model": config.model,
  };
}
