/**
 * Bring-Your-Own-Key support for server routes.
 *
 * Keys arrive as request headers from the browser (they are stored only in the
 * visitor's localStorage) and are used for that single request. Nothing is
 * logged, persisted, or shared between requests.
 */

import {
  isCustomProviderId,
  sanitizeCustomModelId,
  type CustomProviderId,
} from "@/lib/custom-model-shared";

export type UserApiKeys = {
  gemini?: string;
  groq?: string;
  hf?: string;
  openrouter?: string;
  pollinations?: string;
  custom?: string;
  customProvider?: CustomProviderId;
  customModel?: string;
};

const MAX_KEY_LENGTH = 400;

function clean(value: string | null) {
  if (!value) return undefined;

  const trimmed = value.trim();

  if (trimmed.length < 8 || trimmed.length > MAX_KEY_LENGTH) return undefined;

  return trimmed;
}

export function readUserKeys(request: Request): UserApiKeys {
  const provider = request.headers.get("x-user-custom-provider");
  const model = sanitizeCustomModelId(
    request.headers.get("x-user-custom-model"),
  );

  return {
    gemini: clean(request.headers.get("x-user-gemini-key")),
    groq: clean(request.headers.get("x-user-groq-key")),
    hf: clean(request.headers.get("x-user-hf-key")),
    openrouter: clean(request.headers.get("x-user-openrouter-key")),
    pollinations: clean(request.headers.get("x-user-pollinations-key")),
    custom: clean(request.headers.get("x-user-custom-key")),
    ...(isCustomProviderId(provider) ? { customProvider: provider } : {}),
    ...(model ? { customModel: model } : {}),
  };
}

export function hasAnyUserKey(keys: UserApiKeys) {
  return Boolean(
    keys.gemini ||
      keys.groq ||
      keys.hf ||
      keys.openrouter ||
      keys.pollinations ||
      keys.custom,
  );
}
