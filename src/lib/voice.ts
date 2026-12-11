export type VoicePresetId = "aria" | "orion" | "nova" | "atlas";

export type VoicePreset = {
  id: VoicePresetId;
  name: string;
  tagline: string;
  description: string;
};

export const VOICE_PRESETS: VoicePreset[] = [
  {
    id: "aria",
    name: "Aria",
    tagline: "Warm Female",
    description: "Soft, friendly storytelling with a natural lift.",
  },
  {
    id: "orion",
    name: "Orion",
    tagline: "Deep Narrator",
    description: "Cinematic documentary gravitas and slow authority.",
  },
  {
    id: "nova",
    name: "Nova",
    tagline: "Energetic Creator",
    description: "Bright, upbeat delivery for short-form video.",
  },
  {
    id: "atlas",
    name: "Atlas",
    tagline: "Studio Podcast",
    description: "Clear, confident hosting voice for interviews.",
  },
];

export const MAX_VOICE_TEXT = 1200;
export const MAX_CLONE_TEXT = 300;
export const MIN_VOICE_SPEED = 0.8;
export const MAX_VOICE_SPEED = 1.3;
export const DEFAULT_VOICE_SPEED = 1;
export const MAX_VOICE_REFERENCE_BYTES = 8 * 1024 * 1024;
export const MAX_RECORDING_SECONDS = 10;

export const VOICE_ACCEPT =
  "audio/wav,audio/mpeg,audio/mp3,audio/webm,audio/ogg,audio/mp4,audio/x-m4a,audio/aac,.wav,.mp3,.m4a,.webm,.ogg,.mp4";

export function isVoicePresetId(value: unknown): value is VoicePresetId {
  return VOICE_PRESETS.some((preset) => preset.id === value);
}

export function clampVoiceSpeed(value: unknown) {
  const speed = typeof value === "number" && Number.isFinite(value) ? value : DEFAULT_VOICE_SPEED;

  return Math.min(MAX_VOICE_SPEED, Math.max(MIN_VOICE_SPEED, Math.round(speed * 100) / 100));
}

export function voicePreset(id: VoicePresetId) {
  return VOICE_PRESETS.find((preset) => preset.id === id) ?? VOICE_PRESETS[0];
}

const REFERENCE_TYPES: Record<string, string> = {
  wav: "audio/wav",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  webm: "audio/webm",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  mp4: "audio/mp4",
  aac: "audio/aac",
  flac: "audio/flac",
};

/** Some browsers report an empty MIME type for recorded or dropped audio. */
export function resolveReferenceMime(name: string, type: string) {
  const clean = type.trim().toLowerCase();

  if (clean.startsWith("audio/") || clean === "video/webm") return clean;

  const extension = name.split(".").pop()?.toLowerCase() ?? "";

  return REFERENCE_TYPES[extension] ?? "";
}

export function referenceExtension(mimeType: string) {
  if (mimeType.includes("wav")) return "wav";
  if (mimeType.includes("mpeg") || mimeType.includes("mp3")) return "mp3";
  if (mimeType.includes("mp4") || mimeType.includes("m4a") || mimeType.includes("aac")) return "m4a";
  if (mimeType.includes("ogg")) return "ogg";
  if (mimeType.includes("flac")) return "flac";

  return "webm";
}
