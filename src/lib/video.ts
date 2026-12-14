export type CameraMovementId =
  | "smooth-pan"
  | "slow-zoom"
  | "drone-flyover"
  | "dynamic-tracking"
  | "static";

export type VideoAspectId = "landscape" | "portrait";

export type CameraMovement = {
  id: CameraMovementId;
  label: string;
  description: string;
  instruction: string;
  icon: "pan" | "zoom" | "drone" | "tracking" | "static";
};

export type VideoAspect = {
  id: VideoAspectId;
  label: string;
  ratio: string;
  width: number;
  height: number;
  hint: string;
  previewClass: string;
};

export const MAX_VIDEO_PROMPT_LENGTH = 400;
export const MAX_ENHANCED_PROMPT_LENGTH = 860;
export const VIDEO_DURATION_SECONDS = 5;
export const VIDEO_MIN_DURATION_SECONDS = 5;
export const VIDEO_MAX_DURATION_SECONDS = 10;
/** Rough wall-clock estimate for the free ZeroGPU queue on a 5s clip. */
export const VIDEO_ESTIMATE_SECONDS = 45;

export type VideoDurationId = "standard" | "extended";

export type VideoDurationOption = {
  id: VideoDurationId;
  /** Clip length in seconds. */
  seconds: number;
  title: string;
  hint: string;
};

/** 5s standard and 10s extended cinema, available to every visitor. */
export const VIDEO_DURATIONS: VideoDurationOption[] = [
  {
    id: "standard",
    seconds: 5,
    title: "5s (Standard)",
    hint: "One cinematic shot · fastest render",
  },
  {
    id: "extended",
    seconds: 10,
    title: "10s (Extended Cinema)",
    hint: "Two-shot story with smooth crossfade",
  },
];

export const VIDEO_NEGATIVE_PROMPT =
  "worst quality, low resolution, blurry, distorted anatomy, warped faces, flickering, jitter, stutter, text, watermark, logo, oversaturated, extra limbs, flat lighting, dull colors, low contrast, compression artifacts";

export const CAMERA_MOVEMENTS: CameraMovement[] = [
  {
    id: "smooth-pan",
    label: "Smooth Pan",
    description: "Cinematic lateral glide",
    instruction:
      "Camera executes a slow, perfectly stabilized lateral pan, revealing the scene with smooth parallax and a steady horizon.",
    icon: "pan",
  },
  {
    id: "slow-zoom",
    label: "Slow Zoom In",
    description: "Dolly toward the subject",
    instruction:
      "Camera performs a slow, steady dolly-in that gently tightens on the subject, building intimacy with subtle depth compression.",
    icon: "zoom",
  },
  {
    id: "drone-flyover",
    label: "Drone Flyover",
    description: "Sweeping aerial reveal",
    instruction:
      "Aerial drone shot flying forward high above the scene, sweeping over the landscape with a smooth reveal and gently descending.",
    icon: "drone",
  },
  {
    id: "dynamic-tracking",
    label: "Dynamic Tracking",
    description: "Energetic follow shot",
    instruction:
      "Camera tracks the subject at speed from a low angle with energetic handheld motion, natural parallax, and a sense of momentum.",
    icon: "tracking",
  },
  {
    id: "static",
    label: "Static Cinematic",
    description: "Locked tripod frame",
    instruction:
      "Locked-off cinematic tripod shot with a completely static camera, letting the subject and atmosphere move through the frame.",
    icon: "static",
  },
];

export const VIDEO_ASPECTS: VideoAspect[] = [
  {
    id: "landscape",
    label: "Landscape",
    ratio: "16:9",
    width: 1024,
    height: 576,
    hint: "Cinema & desktop",
    previewClass: "aspect-video max-w-full",
  },
  {
    id: "portrait",
    label: "Reels / TikTok",
    ratio: "9:16",
    width: 576,
    height: 1024,
    hint: "Shorts & mobile",
    previewClass: "aspect-[9/16] max-w-[360px]",
  },
];

export function getCameraMovement(id: CameraMovementId): CameraMovement {
  return CAMERA_MOVEMENTS.find((option) => option.id === id) ?? CAMERA_MOVEMENTS[0];
}

export function getVideoAspect(id: VideoAspectId): VideoAspect {
  return VIDEO_ASPECTS.find((option) => option.id === id) ?? VIDEO_ASPECTS[0];
}

/** Small impure helpers kept outside components for React purity checks. */
export function nowMs() {
  return Date.now();
}

export function createVideoSeed() {
  return Math.floor(Math.random() * 2_147_483_647);
}

/**
 * Turns a short idea plus a camera move into a compact, cinematic prompt that
 * the video model can follow. Kept under ~500 characters so the text encoder
 * does not truncate the camera direction.
 */
export function buildCinemaPrompt(
  prompt: string,
  camera: CameraMovementId,
): string {
  const clean = prompt.trim().replace(/\s+/g, " ").slice(0, 340);
  const movement = getCameraMovement(camera);

  if (!clean) return movement.instruction;

  return `${clean.replace(/[.\s]+$/, "")}. ${movement.instruction} Cinematic composition, 35mm film look, shallow depth of field, volumetric lighting, rich color grade, natural detailed motion.`;
}
