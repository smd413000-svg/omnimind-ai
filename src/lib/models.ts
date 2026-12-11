export type ModelId = "omnimind" | "gemini" | "groq" | "openrouter";

export type ModelOption = {
  id: ModelId;
  label: string;
  shortLabel: string;
  provider: string;
  description: string;
  apiModel: string;
  apiKeyEnv?: "GEMINI_API_KEY" | "GROQ_API_KEY" | "OPENROUTER_API_KEY";
  endpoint?: string;
  flagship?: boolean;
};

export const OMNI_MODEL_ID: ModelId = "omnimind";

export const MODELS: ModelOption[] = [
  {
    id: "omnimind",
    label: "OmniMind-1 (Smart Auto)",
    shortLabel: "OmniMind-1",
    provider: "OmniMind",
    description: "Smart Auto routing",
    apiModel: "omnimind-1",
    flagship: true,
  },
  {
    id: "gemini",
    label: "Gemini 3.1 Flash (Fast & Balanced)",
    shortLabel: "Gemini 3.1 Flash",
    provider: "Google",
    description: "Fast & Balanced",
    apiModel: "gemini-3.1-flash-lite",
    apiKeyEnv: "GEMINI_API_KEY",
  },
  {
    id: "groq",
    label: "GPT-OSS 120B (Ultra-Fast Groq)",
    shortLabel: "GPT-OSS 120B",
    provider: "Groq",
    description: "Ultra-Fast Groq",
    apiModel: "openai/gpt-oss-120b",
    apiKeyEnv: "GROQ_API_KEY",
    endpoint: "https://api.groq.com/openai/v1/chat/completions",
  },
  {
    id: "openrouter",
    label: "OpenRouter Free (Auto Best Free Model)",
    shortLabel: "OpenRouter Free",
    provider: "OpenRouter",
    description: "Auto Best Free Model",
    apiModel: "openrouter/free",
    apiKeyEnv: "OPENROUTER_API_KEY",
    endpoint: "https://openrouter.ai/api/v1/chat/completions",
  },
];

export const DEFAULT_MODEL: ModelId = OMNI_MODEL_ID;

export function isModelId(value: unknown): value is ModelId {
  return MODELS.some((model) => model.id === value);
}

export function isAutoModel(id: ModelId) {
  return id === OMNI_MODEL_ID;
}

export function getModel(id: ModelId): ModelOption {
  return MODELS.find((model) => model.id === id) ?? MODELS[0];
}
