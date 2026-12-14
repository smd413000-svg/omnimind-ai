/**
 * Shared image-model catalog for the December 2026 Image Studio.
 *
 * The free models run on Pollinations' public endpoint. The two BYOK models
 * stay locked until the visitor adds a Pollinations API key in Settings, which
 * also switches generation to the authenticated `gen.pollinations.ai` route.
 */

export type ImageModelId =
  | "flux"
  | "zimage"
  | "klein"
  | "nanobanana-3"
  | "flux-3";

export type ImageModel = {
  id: ImageModelId;
  /** Full marketing label shown in the selector. */
  label: string;
  /** Short label used in compact badges. */
  short: string;
  description: string;
  /** True when the model needs a Pollinations API key (BYOK). */
  requiresPollinationsKey: boolean;
};

export const IMAGE_MODELS: ImageModel[] = [
  {
    id: "flux",
    label: "FLUX.2 / FLUX 3 (Photorealistic Flagship)",
    short: "FLUX 3",
    description: "Best all-round detail, light, and realism",
    requiresPollinationsKey: false,
  },
  {
    id: "zimage",
    label: "Z-Image (Artistic & Cinematic 2026)",
    short: "Z-Image",
    description: "Rich color, mood, and cinematic composition",
    requiresPollinationsKey: false,
  },
  {
    id: "klein",
    label: "FLUX Klein 4B (Ultra-Fast & Reference Edit)",
    short: "Klein 4B",
    description: "Fast drafts and reference-guided edits",
    requiresPollinationsKey: false,
  },
  {
    id: "nanobanana-3",
    label: "Nano Banana 3",
    short: "Nano Banana 3",
    description: "BYOK · precise edits and character consistency",
    requiresPollinationsKey: true,
  },
  {
    id: "flux-3",
    label: "FLUX.3 Image",
    short: "FLUX.3",
    description: "BYOK · flagship fidelity for hero shots",
    requiresPollinationsKey: true,
  },
];

export const DEFAULT_IMAGE_MODEL_ID: ImageModelId = "flux";

export function isImageModelId(value: unknown): value is ImageModelId {
  return (
    typeof value === "string" &&
    IMAGE_MODELS.some((model) => model.id === value)
  );
}

export function getImageModel(id: unknown): ImageModel {
  return (
    IMAGE_MODELS.find((model) => model.id === id) ?? IMAGE_MODELS[0]
  );
}
