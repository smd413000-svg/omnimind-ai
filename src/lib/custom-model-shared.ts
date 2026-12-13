/**
 * Shared constants for the BYOK "Custom Frontier Model" option. Kept free of
 * browser APIs so both the client store and the server routes can import it.
 */

export const CUSTOM_PROVIDERS = [
  {
    id: "openrouter",
    label: "OpenRouter",
    endpoint: "https://openrouter.ai/api/v1/chat/completions",
    placeholder: "anthropic/claude-opus-4.5",
    hint: "Any OpenRouter model slug, free or paid.",
  },
  {
    id: "openai",
    label: "OpenAI",
    endpoint: "https://api.openai.com/v1/chat/completions",
    placeholder: "gpt-6-preview",
    hint: "Any OpenAI chat-completions model ID.",
  },
  {
    id: "anthropic",
    label: "Anthropic",
    endpoint: "https://api.anthropic.com/v1/messages",
    placeholder: "claude-opus-4.5",
    hint: "Any Claude model ID from the Anthropic API.",
  },
] as const;

export type CustomProviderId = (typeof CUSTOM_PROVIDERS)[number]["id"];

export const DEFAULT_CUSTOM_PROVIDER: CustomProviderId = "openrouter";

export const MAX_CUSTOM_MODEL_ID = 120;

export function isCustomProviderId(value: unknown): value is CustomProviderId {
  return CUSTOM_PROVIDERS.some((provider) => provider.id === value);
}

export function customProvider(value: CustomProviderId) {
  return (
    CUSTOM_PROVIDERS.find((provider) => provider.id === value) ??
    CUSTOM_PROVIDERS[0]
  );
}

/**
 * Model IDs are passed straight to a provider, so keep them to the characters
 * real slugs use and reject anything that could shape an unexpected URL/body.
 */
export function sanitizeCustomModelId(value: unknown) {
  if (typeof value !== "string") return "";

  return value
    .trim()
    .replace(/[^A-Za-z0-9._:/@+-]/g, "")
    .slice(0, MAX_CUSTOM_MODEL_ID);
}
