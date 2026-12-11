/**
 * Bring-Your-Own-Key support for server routes.
 *
 * Keys arrive as request headers from the browser (they are stored only in the
 * visitor's localStorage) and are used for that single request. Nothing is
 * logged, persisted, or shared between requests.
 */

export type UserApiKeys = {
  gemini?: string;
  groq?: string;
  hf?: string;
};

const MAX_KEY_LENGTH = 400;

function clean(value: string | null) {
  if (!value) return undefined;

  const trimmed = value.trim();

  if (trimmed.length < 8 || trimmed.length > MAX_KEY_LENGTH) return undefined;

  return trimmed;
}

export function readUserKeys(request: Request): UserApiKeys {
  return {
    gemini: clean(request.headers.get("x-user-gemini-key")),
    groq: clean(request.headers.get("x-user-groq-key")),
    hf: clean(request.headers.get("x-user-hf-key")),
  };
}

export function hasAnyUserKey(keys: UserApiKeys) {
  return Boolean(keys.gemini || keys.groq || keys.hf);
}
