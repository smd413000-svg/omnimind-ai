export type ModelId =
  | "omnimind"
  | "gemini"
  | "groq"
  | "openrouter"
  | "muse"
  | "nemotron"
  | "nemotron-vl"
  | "qwen"
  | "custom";

export type ModelOption = {
  id: ModelId;
  label: string;
  shortLabel: string;
  provider: string;
  description: string;
  apiModel: string;
  apiKeyEnv?:
    | "GEMINI_API_KEY"
    | "GROQ_API_KEY"
    | "OPENROUTER_API_KEY";
  endpoint?: string;
  flagship?: boolean;
  /** Small pill shown next to the model name in the selector. */
  badge?: string;
  /** Overrides the default "Provider · description" subtitle. */
  subtitle?: string;
  /** Custom BYOK entry: model ID and key come from Settings. */
  custom?: boolean;
};

export const OMNI_MODEL_ID: ModelId = "omnimind";

const OPENROUTER_ENDPOINT =
  "https://openrouter.ai/api/v1/chat/completions";
const GROQ_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";

export const MODELS: ModelOption[] = [
  {
    id: "omnimind",
    label: "OmniMind-1 (Smart Auto)",
    shortLabel: "OmniMind-1",
    provider: "OmniMind",
    description: "Smart Auto routing",
    subtitle: "OmniMind · Smart Auto routing",
    apiModel: "omnimind-1",
    flagship: true,
    badge: "FLAGSHIP",
  },
  {
    id: "gemini",
    label: "Gemini 3.1 Flash (Fast & Multimodal)",
    shortLabel: "Gemini 3.1 Flash",
    provider: "Google",
    description: "Fast & Multimodal",
    apiModel: "gemini-3.1-flash-lite",
    apiKeyEnv: "GEMINI_API_KEY",
  },
  {
    id: "groq",
    label: "GPT-OSS 120B (Ultra-Fast Groq)",
    shortLabel: "GPT-OSS 120B",
    provider: "Groq",
    description: "Ultra-Fast Reasoning",
    apiModel: "openai/gpt-oss-120b",
    apiKeyEnv: "GROQ_API_KEY",
    endpoint: GROQ_ENDPOINT,
  },
  {
    id: "openrouter",
    label: "OpenRouter Free (Auto Best Free Model)",
    shortLabel: "OpenRouter Free",
    provider: "OpenRouter",
    description: "Auto Best Free Model",
    apiModel: "openrouter/free",
    apiKeyEnv: "OPENROUTER_API_KEY",
    endpoint: OPENROUTER_ENDPOINT,
  },
  {
    id: "muse",
    label: "Muse Ember 1.1 (Top #1 Free Frontier)",
    shortLabel: "Muse Ember 1.1",
    provider: "Meta",
    description: "1M Context & Multimodal",
    apiModel: "meta/muse-ember-1.1:free",
    apiKeyEnv: "OPENROUTER_API_KEY",
    endpoint: OPENROUTER_ENDPOINT,
    badge: "TOP #1",
  },
  {
    id: "nemotron",
    label: "Nemotron 3 Ultra 550B (Deep Reasoning)",
    shortLabel: "Nemotron 3 Ultra 550B",
    provider: "NVIDIA",
    description: "Deep Frontier Reasoning",
    apiModel: "nvidia/nemotron-3-ultra-550b-a55b:free",
    apiKeyEnv: "OPENROUTER_API_KEY",
    endpoint: OPENROUTER_ENDPOINT,
    badge: "550B",
  },
  {
    id: "nemotron-vl",
    label: "Nemotron 3.5 Super VL (Vision & Docs)",
    shortLabel: "Nemotron 3.5 Super VL",
    provider: "NVIDIA",
    description: "1M Context Vision & Docs",
    apiModel: "nvidia/nemotron-3.5-super-vl:free",
    apiKeyEnv: "OPENROUTER_API_KEY",
    endpoint: OPENROUTER_ENDPOINT,
    badge: "VISION",
  },
  {
    id: "qwen",
    label: "Qwen 3.8 27B (Groq 450 tok/s)",
    shortLabel: "Qwen 3.8 27B",
    provider: "Groq",
    description: "450 tok/s Reasoning",
    apiModel: "qwen/qwen3.8-27b",
    apiKeyEnv: "GROQ_API_KEY",
    endpoint: GROQ_ENDPOINT,
    badge: "THINKING",
  },
  {
    id: "custom",
    label: "Custom Frontier Model (BYOK)",
    shortLabel: "Custom Frontier Model",
    provider: "Custom",
    description: "Use your own key for Claude / GPT-6 / Any Model",
    subtitle: "Use your own key for Claude / GPT-6 / Any Model",
    apiModel: "",
    badge: "BYOK",
    custom: true,
  },
];

export const DEFAULT_MODEL: ModelId = OMNI_MODEL_ID;

/** OpenRouter models that auto-retry on openrouter/free when rate-limited. */
export const OPENROUTER_FREE_MODELS: ModelId[] = [
  "openrouter",
  "muse",
  "nemotron",
  "nemotron-vl",
];

export function isModelId(value: unknown): value is ModelId {
  return MODELS.some((model) => model.id === value);
}

export function isAutoModel(id: ModelId) {
  return id === OMNI_MODEL_ID;
}

export function isCustomModel(id: ModelId) {
  return id === "custom";
}

export function isOpenRouterModel(id: ModelId) {
  return getModel(id).apiKeyEnv === "OPENROUTER_API_KEY";
}

export function getModel(id: ModelId): ModelOption {
  return MODELS.find((model) => model.id === id) ?? MODELS[0];
}

export function getModelSubtitle(model: ModelOption) {
  return model.subtitle ?? `${model.provider} · ${model.description}`;
}
