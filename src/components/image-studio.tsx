"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Crown,
  Download,
  ImageIcon,
  ImagePlus,
  KeyRound,
  Loader2,
  Lock,
  RectangleHorizontal,
  RectangleVertical,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  TriangleAlert,
  Upload,
  WandSparkles,
  X,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { downloadImageAsPng } from "@/lib/image-download";
import {
  DEFAULT_IMAGE_MODEL_ID,
  getImageModel,
  IMAGE_MODELS,
  type ImageModelId,
} from "@/lib/image-models";
import { canUseFree, consumeUsage, usageLimitMessage, useDailyUsage } from "@/lib/usage";
import { userKeyHeaders, useUserKeys } from "@/lib/user-keys";

const MAX_PROMPT_LENGTH = 600;
const MAX_REFERENCE_BYTES = 12 * 1024 * 1024;
const MAX_REFERENCE_EDGE = 1280;

type AspectRatioId = "square" | "landscape" | "portrait";
type StyleId = "photorealistic" | "digital" | "render" | "anime";

const ASPECT_RATIOS = [
  {
    id: "square",
    label: "Square",
    ratio: "1:1",
    width: 1024,
    height: 1024,
    previewClass: "aspect-square max-w-[560px]",
    icon: Square,
  },
  {
    id: "landscape",
    label: "Landscape",
    ratio: "16:9",
    width: 1280,
    height: 720,
    previewClass: "aspect-video max-w-full",
    icon: RectangleHorizontal,
  },
  {
    id: "portrait",
    label: "Portrait",
    ratio: "9:16",
    width: 720,
    height: 1280,
    previewClass: "aspect-[9/16] max-w-[420px]",
    icon: RectangleVertical,
  },
] as const;

const STYLE_PRESETS = [
  {
    id: "photorealistic",
    label: "Photorealistic",
    description: "Lifelike light and texture",
    modifier:
      "photorealistic, ultra detailed, natural lighting, sharp focus, 8k photography",
  },
  {
    id: "digital",
    label: "Digital Art",
    description: "Bold, painterly color",
    modifier:
      "digital art, vibrant colors, detailed illustration, concept art, dramatic lighting",
  },
  {
    id: "render",
    label: "3D Render",
    description: "Glossy, studio-lit depth",
    modifier:
      "3D render, octane render, soft studio lighting, high detail, depth of field",
  },
  {
    id: "anime",
    label: "Anime",
    description: "Clean lines, vivid scenes",
    modifier:
      "anime style, clean line art, vibrant colors, studio quality, detailed background",
  },
] as const;

const EXAMPLE_PROMPTS = [
  "A neon-lit cyberpunk alley in the rain",
  "A cozy cabin in a snowy pine forest at dusk",
  "An astronaut riding a horse across Mars",
];

function getAspect(id: AspectRatioId) {
  return ASPECT_RATIOS.find((option) => option.id === id) ?? ASPECT_RATIOS[0];
}

function getStyle(id: StyleId) {
  return STYLE_PRESETS.find((option) => option.id === id) ?? STYLE_PRESETS[0];
}

function readAsDataUrl(file: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("That file could not be read."));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const element = new Image();

    element.onload = () => resolve(element);
    element.onerror = () =>
      reject(new Error("That file could not be read as an image."));
    element.src = src;
  });
}

type ReferenceImage = {
  dataUrl: string;
  name: string;
  mimeType: string;
  width: number;
  height: number;
};

async function prepareReference(file: File): Promise<ReferenceImage> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Choose an image file (PNG, JPG, WebP, or GIF).");
  }

  if (file.size > MAX_REFERENCE_BYTES) {
    throw new Error("That image is over 12 MB. Choose a smaller file.");
  }

  const original = await readAsDataUrl(file);
  const element = await loadImageElement(original);
  const scale = Math.min(
    1,
    MAX_REFERENCE_EDGE / Math.max(element.naturalWidth, element.naturalHeight),
  );
  const width = Math.max(1, Math.round(element.naturalWidth * scale));
  const height = Math.max(1, Math.round(element.naturalHeight * scale));
  const canvas = document.createElement("canvas");

  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d");

  if (!context) throw new Error("Your browser could not process that image.");

  context.drawImage(element, 0, 0, width, height);

  const mimeType = file.type === "image/png" ? "image/png" : "image/jpeg";
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, mimeType, 0.92),
  );

  if (!blob) throw new Error("Your browser could not process that image.");

  return {
    dataUrl: await readAsDataUrl(blob),
    name: file.name,
    mimeType: blob.type,
    width,
    height,
  };
}

type GeneratedImage = {
  url: string;
  blob: Blob;
  prompt: string;
  aspect: AspectRatioId;
  style: StyleId;
  provider: string;
  model: string;
  watermarkFree: boolean;
};

export function ImageStudio({
  onOpenSettings,
  onOpenPricing,
}: {
  onOpenSettings: () => void;
  onOpenPricing: () => void;
}) {
  const usage = useDailyUsage();
  const userKeys = useUserKeys();
  const hasPollinationsKey = Boolean(userKeys.pollinations);
  const imageLimitReached = !usage.unlimited && usage.remaining.image <= 0;
  const [prompt, setPrompt] = useState("");
  const [aspect, setAspect] = useState<AspectRatioId>("square");
  const [model, setModel] = useState<ImageModelId>(DEFAULT_IMAGE_MODEL_ID);
  const [style, setStyle] = useState<StyleId>("digital");
  const [reference, setReference] = useState<ReferenceImage | null>(null);
  const [strength, setStrength] = useState(0.6);
  const [isDragging, setIsDragging] = useState(false);
  const [isPreparing, setIsPreparing] = useState(false);
  const [image, setImage] = useState<GeneratedImage | null>(null);
  const [imageSize, setImageSize] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!image) return;

    return () => URL.revokeObjectURL(image.url);
  }, [image]);

  const displayAspect = useMemo(
    () => getAspect(image?.aspect ?? aspect),
    [aspect, image?.aspect],
  );

  async function handleFiles(files: FileList | null) {
    const file = files?.[0];

    if (!file) return;

    setIsPreparing(true);
    setError(null);

    try {
      setReference(await prepareReference(file));
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "That image could not be loaded.",
      );
    } finally {
      setIsPreparing(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function removeReference() {
    setReference(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function generate() {
    const trimmed = prompt.trim();

    if (!trimmed) {
      setError("Describe the image you want, then generate.");
      return;
    }

    if (!canUseFree("image")) {
      setError(usageLimitMessage("image"));
      return;
    }

    abortRef.current?.abort();

    const controller = new AbortController();
    abortRef.current = controller;

    const ratio = getAspect(aspect);
    const preset = getStyle(style);
    const fullPrompt = `${trimmed}, ${preset.modifier}`;
    const seed = Math.floor(Math.random() * 2_147_483_647);

    setError(null);
    setImageSize(null);
    setIsLoading(true);

    try {
      const response = await fetch("/api/image", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...userKeyHeaders() },
        body: JSON.stringify({
          prompt: fullPrompt,
          width: ratio.width,
          height: ratio.height,
          seed,
          model,
          referenceImage: reference?.dataUrl,
          strength,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        let message = "Image generation failed. Please try again.";

        try {
          const payload: unknown = await response.json();

          if (payload && typeof payload === "object") {
            const candidate = payload as { error?: unknown; code?: unknown };

            if (typeof candidate.error === "string") {
              message = candidate.error;
            }

            if (candidate.code === "rate_limited") {
              message =
                "Free image generation is rate-limited right now. Wait about 45 seconds, then try again.";
            }
          }
        } catch {
          // Keep the default message.
        }

        throw new Error(message);
      }

      consumeUsage("image");

      const blob = await response.blob();

      if (!blob.type.startsWith("image/")) {
        throw new Error("The image provider returned an unexpected response.");
      }

      setImage({
        url: URL.createObjectURL(blob),
        blob,
        prompt: trimmed,
        aspect,
        style,
        provider:
          response.headers.get("X-OmniMind-Image-Provider") || "pollinations",
        model: response.headers.get("X-OmniMind-Image-Model") || "FLUX",
        watermarkFree:
          response.headers.get("X-OmniMind-Image-Watermark") !== "possible",
      });
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === "AbortError") return;

      setError(
        cause instanceof Error
          ? cause.message
          : "Image generation failed. Please try again.",
      );
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setIsLoading(false);
      }
    }
  }

  async function downloadImage() {
    if (!image || isDownloading) return;

    setIsDownloading(true);

    try {
      const slug =
        image.prompt
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "")
          .slice(0, 48) || "image";

      await downloadImageAsPng(image.blob, `omnimind-hd-${slug}.png`);
    } finally {
      setIsDownloading(false);
    }
  }

  const providerLabel =
    image?.provider === "huggingface"
      ? "Hugging Face"
      : image?.provider === "huggingface-space"
        ? "Hugging Face Space"
        : "Pollinations";

  return (
    <div className="relative min-h-full overflow-x-clip bg-[#f7f7f4] text-zinc-950 transition-colors duration-300 dark:bg-[#08090b] dark:text-zinc-50">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div className="canvas-grid absolute inset-0 opacity-70 dark:opacity-40" />
        <div className="absolute -top-[260px] left-1/2 h-[620px] w-[960px] -translate-x-1/2 rounded-full bg-fuchsia-400/[0.08] blur-[120px] dark:bg-fuchsia-500/[0.06]" />
        <div className="absolute -right-[180px] top-1/3 h-[420px] w-[420px] rounded-full bg-indigo-300/[0.08] blur-[100px] dark:bg-indigo-500/[0.04]" />
        <div className="absolute -left-[220px] top-[55%] h-[360px] w-[360px] rounded-full bg-sky-300/[0.06] blur-[100px] dark:bg-sky-500/[0.03]" />
      </div>

      <header className="sticky top-0 z-40 border-b border-zinc-200/60 bg-[#f7f7f4]/80 backdrop-blur-xl transition-colors duration-300 dark:border-white/[0.06] dark:bg-[#08090b]/80">
        <div className="mx-auto flex h-[68px] max-w-[1440px] items-center justify-between gap-3 px-5 2xl:px-8">
          <div className="flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-lg border border-fuchsia-200/70 bg-fuchsia-50 text-fuchsia-500 dark:border-fuchsia-400/20 dark:bg-fuchsia-400/10 dark:text-fuchsia-400">
              <ImageIcon className="size-4" strokeWidth={1.9} />
            </span>
            <div>
              <p className="text-[14.5px] font-semibold tracking-[-0.02em] text-zinc-950 dark:text-white">
                Image Studio
              </p>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                HD FLUX generation · Image-to-image
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-full border border-zinc-200/70 bg-white/60 px-2.5 py-1.5 text-[12px] font-medium text-zinc-600 shadow-sm backdrop-blur sm:flex dark:border-white/[0.07] dark:bg-white/[0.03] dark:text-zinc-300">
              <ShieldCheck
                className="size-3.5 text-emerald-500 dark:text-emerald-400"
                strokeWidth={2}
              />
              FLUX 3 · 2026 lineup
            </span>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-[1440px] px-5 pb-10 2xl:px-8">
        <section className="mx-auto max-w-2xl pb-8 pt-8 text-center sm:pb-10 sm:pt-10">
          <div className="animate-fade-up inline-flex items-center gap-1.5 rounded-full border border-zinc-200/80 bg-white/70 px-3 py-1.5 text-[12px] font-semibold uppercase tracking-[0.11em] text-zinc-600 shadow-sm backdrop-blur dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-300">
            <span className="size-1.5 rounded-full bg-gradient-to-r from-fuchsia-500 to-indigo-500" />
            Ultra-HD · Watermark-free
          </div>

          <h1 className="animate-fade-up animation-delay-100 mt-5 text-balance text-[38px] font-semibold leading-[1.04] tracking-[-0.055em] text-zinc-950 sm:text-[50px] dark:text-white">
            Describe it.
            <span className="mt-1 block bg-gradient-to-r from-fuchsia-600 via-violet-600 to-indigo-500 bg-clip-text text-transparent dark:from-fuchsia-400 dark:via-violet-400 dark:to-indigo-400">
              Watch it appear.
            </span>
          </h1>

          <p className="animate-fade-up animation-delay-200 mx-auto mt-4 max-w-xl text-balance text-[15px] leading-relaxed text-zinc-600 sm:text-[16px] dark:text-zinc-300">
            Generate crisp 2026 images with FLUX 3, Z-Image, or FLUX Klein 4B —
            or drop in a reference photo for image-to-image. No credits, and a
            one-click HD download.
          </p>
        </section>

        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] xl:grid-cols-[minmax(0,440px)_minmax(0,1fr)] xl:gap-6">
          <form
            className="relative overflow-visible rounded-[24px] border border-zinc-200/80 bg-white/80 shadow-[0_1px_2px_rgba(16,24,40,0.03),0_24px_60px_-36px_rgba(16,24,40,0.22)] backdrop-blur-xl lg:sticky lg:top-6 dark:border-white/[0.08] dark:bg-[#0d0e12]/85 dark:shadow-[0_1px_0_rgba(255,255,255,0.03)_inset,0_28px_70px_-40px_rgba(0,0,0,0.9)]"
            onSubmit={(event) => {
              event.preventDefault();
              void generate();
            }}
          >
            <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-fuchsia-400/40 to-transparent dark:via-fuchsia-400/25" />

            <div className="flex items-center justify-between border-b border-zinc-200/70 px-5 py-4 dark:border-white/[0.07]">
              <div className="flex items-center gap-2.5">
                <div className="flex size-8 items-center justify-center rounded-lg border border-zinc-200/80 bg-zinc-50 text-zinc-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-300">
                  <WandSparkles className="size-[15px]" strokeWidth={1.8} />
                </div>
                <div>
                  <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-zinc-900 dark:text-zinc-100">
                    Create your image
                  </h2>
                  <p className="mt-0.5 text-[13px] text-zinc-500 dark:text-zinc-400">
                    Prompt it, or start from a photo
                  </p>
                </div>
              </div>
              <span className="font-mono text-[12px] font-medium uppercase tracking-[0.14em] text-zinc-400 dark:text-zinc-500">
                Step 01
              </span>
            </div>

            <div className="space-y-6 p-5">
              <div>
                <div className="mb-2 flex items-center justify-between gap-3">
                  <span className="text-[14px] font-semibold tracking-[-0.01em] text-zinc-700 dark:text-zinc-200">
                    Reference image{" "}
                    <span className="font-normal text-zinc-400 dark:text-zinc-500">
                      (optional)
                    </span>
                  </span>
                  <span className="hidden items-center gap-1 text-[12.5px] text-zinc-500 sm:flex dark:text-zinc-400">
                    <ImagePlus className="size-3.5" strokeWidth={1.8} />
                    Image-to-image
                  </span>
                </div>

                {reference ? (
                  <div className="flex items-center gap-3 rounded-xl border border-fuchsia-200/80 bg-fuchsia-50/50 p-2.5 dark:border-fuchsia-400/25 dark:bg-fuchsia-400/[0.06]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      alt={`Reference: ${reference.name}`}
                      className="size-16 shrink-0 rounded-lg object-cover ring-1 ring-black/5 dark:ring-white/10"
                      src={reference.dataUrl}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-semibold text-zinc-800 dark:text-zinc-100">
                        {reference.name}
                      </p>
                      <p className="mt-0.5 text-[11.5px] text-zinc-500 dark:text-zinc-400">
                        {reference.width} × {reference.height} ·{" "}
                        {reference.mimeType.replace("image/", "").toUpperCase()}
                      </p>
                      <button
                        className="mt-1.5 text-[11.5px] font-semibold text-fuchsia-600 transition hover:text-fuchsia-500 dark:text-fuchsia-400 dark:hover:text-fuchsia-300"
                        onClick={() => fileInputRef.current?.click()}
                        type="button"
                      >
                        Replace image
                      </button>
                    </div>
                    <button
                      aria-label="Remove reference image"
                      className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200/80 bg-white text-zinc-500 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-400 dark:hover:border-red-400/30 dark:hover:bg-red-400/10 dark:hover:text-red-400"
                      onClick={removeReference}
                      type="button"
                    >
                      <X className="size-4" strokeWidth={2} />
                    </button>
                  </div>
                ) : (
                  <button
                    className={cn(
                      "flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-6 text-center transition duration-200",
                      isDragging
                        ? "border-fuchsia-400 bg-fuchsia-50/70 dark:border-fuchsia-400/60 dark:bg-fuchsia-400/[0.08]"
                        : "border-zinc-300/90 bg-zinc-50/50 hover:border-zinc-400 hover:bg-zinc-50 dark:border-white/[0.12] dark:bg-white/[0.02] dark:hover:border-white/[0.2] dark:hover:bg-white/[0.04]",
                    )}
                    onClick={() => fileInputRef.current?.click()}
                    onDragLeave={() => setIsDragging(false)}
                    onDragOver={(event) => {
                      event.preventDefault();
                      setIsDragging(true);
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      setIsDragging(false);
                      void handleFiles(event.dataTransfer.files);
                    }}
                    type="button"
                  >
                    {isPreparing ? (
                      <Loader2
                        className="size-5 animate-spin text-fuchsia-500"
                        strokeWidth={2}
                      />
                    ) : (
                      <span className="flex size-10 items-center justify-center rounded-xl border border-zinc-200/80 bg-white text-zinc-500 shadow-sm dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-400">
                        <Upload className="size-4" strokeWidth={1.9} />
                      </span>
                    )}
                    <span className="text-[13px] font-semibold text-zinc-700 dark:text-zinc-200">
                      {isPreparing
                        ? "Preparing your image..."
                        : "Drop a reference image or click to upload"}
                    </span>
                    <span className="text-[11.5px] text-zinc-500 dark:text-zinc-400">
                      PNG, JPG, WebP, or GIF · up to 12 MB
                    </span>
                  </button>
                )}

                <input
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="sr-only"
                  onChange={(event) => void handleFiles(event.target.files)}
                  ref={fileInputRef}
                  type="file"
                />
              </div>

              {reference ? (
                <div className="rounded-xl border border-zinc-200/90 bg-zinc-50/60 p-3.5 dark:border-white/[0.08] dark:bg-white/[0.025]">
                  <div className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-1.5 text-[13.5px] font-semibold text-zinc-700 dark:text-zinc-200">
                      <SlidersHorizontal
                        className="size-3.5"
                        strokeWidth={1.9}
                      />
                      Strength / Creativity
                    </span>
                    <span className="rounded-md bg-white px-1.5 py-0.5 font-mono text-[11.5px] font-semibold text-fuchsia-600 ring-1 ring-fuchsia-200 dark:bg-white/[0.06] dark:text-fuchsia-400 dark:ring-fuchsia-400/25">
                      {Math.round(strength * 100)}%
                    </span>
                  </div>
                  <input
                    aria-label="Reference strength and creativity"
                    className="mt-3 w-full accent-fuchsia-500"
                    max={100}
                    min={0}
                    onChange={(event) =>
                      setStrength(Number(event.target.value) / 100)
                    }
                    step={1}
                    type="range"
                    value={Math.round(strength * 100)}
                  />
                  <div className="mt-1.5 flex justify-between text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                    <span>Follows your photo</span>
                    <span>Reinvents it</span>
                  </div>
                  <p className="mt-2 text-[11.5px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                    Lower values keep the composition and colors of your
                    reference. Higher values let the prompt reshape it more
                    freely.
                  </p>
                </div>
              ) : null}

              <div>
                <div className="mb-2 flex items-end justify-between gap-3">
                  <label
                    className="text-[14px] font-semibold tracking-[-0.01em] text-zinc-700 dark:text-zinc-200"
                    htmlFor="image-prompt"
                  >
                    What should it show?
                  </label>
                  <span className="font-mono text-[12px] tabular-nums text-zinc-400 dark:text-zinc-500">
                    {prompt.length} / {MAX_PROMPT_LENGTH}
                  </span>
                </div>

                <div
                  className={cn(
                    "rounded-xl border border-zinc-200/90 bg-zinc-50/60 transition duration-200 focus-within:border-fuchsia-400 focus-within:bg-white focus-within:ring-4 focus-within:ring-fuchsia-500/[0.08] dark:border-white/[0.08] dark:bg-white/[0.025] dark:focus-within:border-fuchsia-400/60 dark:focus-within:bg-white/[0.035] dark:focus-within:ring-fuchsia-400/[0.08]",
                    error && !prompt.trim() && "border-red-300 dark:border-red-400/40",
                  )}
                >
                  <textarea
                    aria-describedby="image-prompt-hint"
                    aria-invalid={error && !prompt.trim() ? true : undefined}
                    className="block min-h-[132px] w-full resize-none bg-transparent px-3.5 pb-2 pt-3.5 text-[15px] leading-relaxed text-zinc-800 outline-none placeholder:text-zinc-400 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                    id="image-prompt"
                    maxLength={MAX_PROMPT_LENGTH}
                    onChange={(event) => {
                      setPrompt(event.target.value);
                      if (error) setError(null);
                    }}
                    placeholder={
                      reference
                        ? "Turn this photo into a cinematic watercolor scene at golden hour..."
                        : "A glass greenhouse floating above a misty lake at sunrise, warm light, reflections..."
                    }
                    value={prompt}
                  />
                  <div
                    className="flex items-center gap-1.5 px-3.5 pb-3 text-[12.5px] leading-5 text-zinc-500 dark:text-zinc-400"
                    id="image-prompt-hint"
                  >
                    <Sparkles className="size-3.5 shrink-0" strokeWidth={1.8} />
                    <span>Subject, setting, lighting, mood. Detail helps.</span>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <span className="mr-0.5 text-[12px] font-medium text-zinc-500 dark:text-zinc-400">
                    Try
                  </span>
                  {EXAMPLE_PROMPTS.map((example) => (
                    <button
                      className="rounded-full border border-zinc-200/80 bg-white px-2.5 py-1 text-[12px] font-medium text-zinc-600 transition hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-400 dark:hover:border-white/[0.14] dark:hover:bg-white/[0.06] dark:hover:text-zinc-200"
                      key={example}
                      onClick={() => {
                        setPrompt(example);
                        setError(null);
                      }}
                      type="button"
                    >
                      {example}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[14px] font-semibold tracking-[-0.01em] text-zinc-700 dark:text-zinc-200">
                    Aspect ratio
                  </span>
                  <span className="text-[12.5px] text-zinc-500 dark:text-zinc-400">
                    Pick the frame
                  </span>
                </div>

                <div
                  aria-label="Choose an aspect ratio"
                  className="grid grid-cols-3 gap-2.5"
                  role="group"
                >
                  {ASPECT_RATIOS.map((option) => {
                    const isSelected = option.id === aspect;
                    const Icon = option.icon;

                    return (
                      <button
                        aria-label={`${option.label} ${option.ratio}`}
                        aria-pressed={isSelected}
                        className={cn(
                          "rounded-xl border p-2.5 text-left transition duration-200",
                          isSelected
                            ? "border-fuchsia-400/80 bg-fuchsia-50/70 shadow-[0_0_0_3px_rgba(217,70,239,0.08)] dark:border-fuchsia-400/50 dark:bg-fuchsia-400/[0.08] dark:shadow-[0_0_0_3px_rgba(232,121,249,0.06)]"
                            : "border-zinc-200/90 bg-white hover:border-zinc-300 hover:bg-zinc-50/70 dark:border-white/[0.08] dark:bg-white/[0.02] dark:hover:border-white/[0.14] dark:hover:bg-white/[0.04]",
                        )}
                        key={option.id}
                        onClick={() => setAspect(option.id)}
                        type="button"
                      >
                        <Icon
                          className={cn(
                            "size-4",
                            isSelected
                              ? "text-fuchsia-500 dark:text-fuchsia-400"
                              : "text-zinc-400 dark:text-zinc-500",
                          )}
                          strokeWidth={1.9}
                        />
                        <span className="mt-2 block truncate text-[12.5px] font-semibold text-zinc-800 dark:text-zinc-100">
                          {option.label}
                        </span>
                        <span className="mt-0.5 block font-mono text-[11px] text-zinc-400 dark:text-zinc-500">
                          {option.ratio}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[14px] font-semibold tracking-[-0.01em] text-zinc-700 dark:text-zinc-200">
                    Image model
                  </span>
                  <span className="hidden items-center gap-1 text-[12.5px] text-zinc-500 dark:text-zinc-400 sm:flex">
                    <Sparkles className="size-3.5" strokeWidth={1.8} />
                    2026 lineup
                  </span>
                </div>

                <div
                  aria-label="Choose an image model"
                  className="grid gap-2"
                  role="group"
                >
                  {IMAGE_MODELS.map((option) => {
                    const isSelected = option.id === model;
                    const locked =
                      option.requiresPollinationsKey && !hasPollinationsKey;

                    return (
                      <button
                        aria-pressed={isSelected}
                        className={cn(
                          "flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition duration-200",
                          isSelected
                            ? "border-fuchsia-400/80 bg-fuchsia-50/70 shadow-[0_0_0_3px_rgba(217,70,239,0.08)] dark:border-fuchsia-400/50 dark:bg-fuchsia-400/[0.08] dark:shadow-[0_0_0_3px_rgba(232,121,249,0.06)]"
                            : "border-zinc-200/90 bg-white hover:border-zinc-300 hover:bg-zinc-50/70 dark:border-white/[0.08] dark:bg-white/[0.02] dark:hover:border-white/[0.14] dark:hover:bg-white/[0.04]",
                        )}
                        key={option.id}
                        onClick={() => {
                          if (locked) {
                            onOpenSettings();
                            return;
                          }

                          setModel(option.id);
                        }}
                        type="button"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[13px] font-semibold text-zinc-800 dark:text-zinc-100">
                              {option.label}
                            </span>
                            {option.requiresPollinationsKey ? (
                              <span className="rounded-full border border-amber-200/80 bg-amber-50 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.07em] text-amber-600 dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-300">
                                BYOK
                              </span>
                            ) : null}
                          </span>
                          <span className="mt-0.5 block text-[11.5px] leading-4 text-zinc-500 dark:text-zinc-400">
                            {option.description}
                          </span>
                        </span>
                        {locked ? (
                          <Lock
                            className="size-3.5 shrink-0 text-amber-500 dark:text-amber-400"
                            strokeWidth={2}
                          />
                        ) : isSelected ? (
                          <Check
                            className="size-4 shrink-0 text-fuchsia-500 dark:text-fuchsia-400"
                            strokeWidth={2.2}
                          />
                        ) : null}
                      </button>
                    );
                  })}
                </div>

                <p className="mt-1.5 text-[10.5px] font-medium leading-relaxed text-zinc-400 dark:text-zinc-500">
                  {getImageModel(model).requiresPollinationsKey
                    ? "Rendering with your Pollinations key on gen.pollinations.ai."
                    : hasPollinationsKey
                      ? "Pollinations key detected: full resolution, no logo."
                      : "Free 2026 models. Add a Pollinations key for Nano Banana 3 and FLUX.3."}
                </p>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[14px] font-semibold tracking-[-0.01em] text-zinc-700 dark:text-zinc-200">
                    Style preset
                  </span>
                  <span className="hidden items-center gap-1 text-[12.5px] text-zinc-500 sm:flex dark:text-zinc-400">
                    <Sparkles className="size-3.5" strokeWidth={1.8} />
                    Sets the look
                  </span>
                </div>

                <div
                  aria-label="Choose a style preset"
                  className="grid grid-cols-2 gap-2.5"
                  role="group"
                >
                  {STYLE_PRESETS.map((option) => {
                    const isSelected = option.id === style;

                    return (
                      <button
                        aria-pressed={isSelected}
                        className={cn(
                          "rounded-xl border p-3 text-left transition duration-200",
                          isSelected
                            ? "border-indigo-400/80 bg-indigo-50/70 shadow-[0_0_0_3px_rgba(99,102,241,0.08)] dark:border-indigo-400/50 dark:bg-indigo-400/[0.08] dark:shadow-[0_0_0_3px_rgba(129,140,248,0.06)]"
                            : "border-zinc-200/90 bg-white hover:border-zinc-300 hover:bg-zinc-50/70 dark:border-white/[0.08] dark:bg-white/[0.02] dark:hover:border-white/[0.14] dark:hover:bg-white/[0.04]",
                        )}
                        key={option.id}
                        onClick={() => setStyle(option.id)}
                        type="button"
                      >
                        <span className="block text-[13px] font-semibold text-zinc-800 dark:text-zinc-100">
                          {option.label}
                        </span>
                        <span className="mt-0.5 block text-[11.5px] leading-4 text-zinc-500 dark:text-zinc-400">
                          {option.description}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {imageLimitReached ? (
                <div className="flex flex-col gap-2 rounded-xl border border-amber-200/90 bg-amber-50/80 px-3 py-2.5 text-[12px] leading-relaxed text-amber-800 sm:flex-row sm:items-center dark:border-amber-400/25 dark:bg-amber-400/[0.08] dark:text-amber-200">
                  <p className="min-w-0 flex-1">
                    <span className="font-semibold">
                      Free images used up for today.
                    </span>{" "}
                    Add your own Hugging Face token for unlimited generations.
                  </p>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      className="flex h-7 items-center gap-1 rounded-lg border border-amber-300/80 bg-white/80 px-2 text-[11px] font-semibold text-amber-800 transition hover:bg-white dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-100 dark:hover:bg-amber-400/15"
                      onClick={onOpenSettings}
                      type="button"
                    >
                      <KeyRound className="size-3" strokeWidth={2.1} />
                      Add key
                    </button>
                    <button
                      className="flex h-7 items-center gap-1 rounded-lg bg-amber-600 px-2 text-[11px] font-semibold text-white transition hover:bg-amber-700"
                      onClick={onOpenPricing}
                      type="button"
                    >
                      <Crown className="size-3" strokeWidth={2.1} />
                      Upgrade
                    </button>
                  </div>
                </div>
              ) : null}

              {error ? (
                <div
                  className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] leading-5 text-red-700 dark:border-red-400/20 dark:bg-red-400/[0.07] dark:text-red-300"
                  role="alert"
                >
                  <TriangleAlert
                    className="mt-0.5 size-4 shrink-0"
                    strokeWidth={2}
                  />
                  {error}
                </div>
              ) : null}

              <div>
                <button
                  className="group relative flex h-[52px] w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-zinc-950 px-4 text-[14.5px] font-semibold text-white shadow-[0_8px_24px_-12px_rgba(24,24,27,0.65)] transition duration-200 hover:-translate-y-0.5 hover:bg-zinc-800 hover:shadow-[0_12px_30px_-14px_rgba(24,24,27,0.75)] active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0 dark:bg-white dark:text-zinc-950 dark:shadow-[0_8px_24px_-14px_rgba(255,255,255,0.4)] dark:hover:bg-zinc-100"
                  disabled={isLoading || !prompt.trim()}
                  type="submit"
                >
                  <span className="absolute inset-0 bg-gradient-to-r from-transparent via-white/[0.08] to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100 dark:via-zinc-950/[0.04]" />
                  {isLoading ? (
                    <>
                      <Loader2 className="size-4 animate-spin" strokeWidth={2} />
                      <span>Generating in HD...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="size-4" strokeWidth={2} />
                      <span>Generate Image</span>
                    </>
                  )}
                </button>

                <div className="mt-3 flex items-center justify-center gap-1.5 text-[12px] text-zinc-500 dark:text-zinc-400">
                  <ShieldCheck
                    className="size-3.5 text-emerald-500 dark:text-emerald-400"
                    strokeWidth={2}
                  />
                  <span>FLUX · Watermark-free · HD download</span>
                </div>
              </div>
            </div>
          </form>

          <div className="min-w-0">
            <div className="relative overflow-hidden rounded-[24px] border border-zinc-200/80 bg-white/80 shadow-[0_1px_2px_rgba(16,24,40,0.03),0_24px_60px_-36px_rgba(16,24,40,0.22)] backdrop-blur-xl dark:border-white/[0.08] dark:bg-[#0d0e12]/85 dark:shadow-[0_1px_0_rgba(255,255,255,0.03)_inset,0_28px_70px_-40px_rgba(0,0,0,0.9)]">
              <div className="flex items-center justify-between gap-3 border-b border-zinc-200/70 px-4 py-3 dark:border-white/[0.07] sm:px-5">
                <div className="flex items-center gap-2.5">
                  <div className="flex size-8 items-center justify-center rounded-lg border border-zinc-200/80 bg-zinc-50 text-zinc-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-300">
                    <ImageIcon className="size-[15px]" strokeWidth={1.8} />
                  </div>
                  <div>
                    <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-zinc-900 dark:text-zinc-100">
                      Preview
                    </h2>
                    <p className="mt-0.5 text-[11.5px] text-zinc-500 dark:text-zinc-400">
                      {image && imageSize
                        ? `${imageSize.width} × ${imageSize.height} · HD`
                        : `${displayAspect.label} · ${displayAspect.ratio}`}
                    </p>
                  </div>
                </div>

                {image ? (
                  <button
                    className="flex h-9 items-center gap-1.5 rounded-lg bg-zinc-950 px-3 text-[12px] font-semibold text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
                    disabled={isLoading || isDownloading}
                    onClick={() => void downloadImage()}
                    type="button"
                  >
                    {isDownloading ? (
                      <Loader2 className="size-3.5 animate-spin" strokeWidth={2} />
                    ) : (
                      <Download className="size-3.5" strokeWidth={2.1} />
                    )}
                    <span className="hidden sm:inline">Download HD Image</span>
                    <span className="sm:hidden">Download HD</span>
                  </button>
                ) : null}
              </div>

              <div className="p-4 sm:p-5">
                {isLoading && !image ? (
                  <div
                    aria-label="Generating image"
                    className={cn(
                      "skeleton mx-auto flex w-full flex-col items-center justify-center gap-2.5 rounded-2xl border border-zinc-200/80 text-zinc-500 dark:border-white/[0.08] dark:text-zinc-400",
                      displayAspect.previewClass,
                    )}
                    role="status"
                  >
                    <Loader2 className="size-5 animate-spin" strokeWidth={2} />
                    <span className="text-[12px] font-medium">
                      Generating your image in HD...
                    </span>
                  </div>
                ) : image ? (
                  <div className="space-y-3">
                    <div
                      className={cn(
                        "relative mx-auto w-full overflow-hidden rounded-2xl border border-zinc-200/80 bg-zinc-100 dark:border-white/[0.08] dark:bg-white/[0.04]",
                        displayAspect.previewClass,
                      )}
                      style={
                        image && imageSize
                          ? {
                              aspectRatio: `${imageSize.width} / ${imageSize.height}`,
                            }
                          : undefined
                      }
                    >
                      {isLoading ? (
                        <div
                          aria-label="Generating image"
                          className="skeleton absolute inset-0 z-10 flex flex-col items-center justify-center gap-2.5 text-zinc-500 dark:text-zinc-400"
                          role="status"
                        >
                          <Loader2
                            className="size-5 animate-spin"
                            strokeWidth={2}
                          />
                          <span className="text-[12px] font-medium">
                            Generating your image in HD...
                          </span>
                        </div>
                      ) : null}

                      <div className="pointer-events-none absolute left-2.5 top-2.5 z-20 flex flex-wrap gap-1.5">
                        <span className="rounded-md bg-zinc-950/70 px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-white backdrop-blur">
                          HD
                        </span>
                        {image.watermarkFree ? (
                          <span className="flex items-center gap-1 rounded-md bg-emerald-500/85 px-2 py-0.5 text-[10.5px] font-semibold text-white backdrop-blur">
                            <ShieldCheck className="size-3" strokeWidth={2.2} />
                            Watermark-free
                          </span>
                        ) : (
                          <span className="rounded-md bg-amber-500/85 px-2 py-0.5 text-[10.5px] font-semibold text-white backdrop-blur">
                            Free fallback
                          </span>
                        )}
                      </div>

                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        alt={`AI generated image: ${image.prompt}`}
                        className={cn(
                          "h-full w-full object-contain transition-opacity duration-300",
                          isLoading ? "opacity-0" : "opacity-100",
                        )}
                        onError={() => {
                          setIsLoading(false);
                          setImageSize(null);
                          setImage(null);
                          setError(
                            "That image could not be displayed. Wait about 45 seconds and try again, or adjust your prompt.",
                          );
                        }}
                        onLoad={(event) => {
                          setIsLoading(false);
                          setImageSize({
                            width: event.currentTarget.naturalWidth,
                            height: event.currentTarget.naturalHeight,
                          });
                        }}
                        src={image.url}
                      />
                    </div>

                    <div className="flex items-start gap-2 rounded-xl border border-zinc-200/70 bg-zinc-50/70 px-3 py-2.5 dark:border-white/[0.07] dark:bg-white/[0.025]">
                      <Sparkles
                        className="mt-0.5 size-3.5 shrink-0 text-fuchsia-500 dark:text-fuchsia-400"
                        strokeWidth={1.9}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-[12px] leading-relaxed text-zinc-600 dark:text-zinc-300">
                          &ldquo;{image.prompt}&rdquo;
                        </p>
                        <p className="mt-1 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                          {getStyle(image.style).label} · {image.model} ·{" "}
                          {providerLabel}
                        </p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div
                    className={cn(
                      "mx-auto flex w-full flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-300/80 bg-zinc-50/50 px-6 py-10 text-center dark:border-white/[0.12] dark:bg-white/[0.02]",
                      displayAspect.previewClass,
                    )}
                  >
                    <span className="flex size-12 items-center justify-center rounded-2xl border border-zinc-200/80 bg-white text-zinc-400 shadow-sm dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-500">
                      <ImageIcon className="size-5" strokeWidth={1.7} />
                    </span>
                    <p className="mt-3 text-[14px] font-semibold text-zinc-700 dark:text-zinc-200">
                      Your HD image will appear here
                    </p>
                    <p className="mt-1 max-w-[250px] text-[12px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                      Write a prompt, optionally add a reference photo, choose a
                      frame and style, then hit Generate Image.
                    </p>
                  </div>
                )}
              </div>
            </div>

            <div className="mt-3 flex items-start gap-2 px-1 text-[11.5px] leading-relaxed text-zinc-400 dark:text-zinc-500">
              <ShieldCheck
                className="mt-0.5 size-3.5 shrink-0"
                strokeWidth={1.8}
              />
              <p>
                Pick a 2026 model — FLUX 3, Z-Image, or FLUX Klein 4B — and the
                free pipeline upscales or falls back automatically. Add a
                Pollinations key to unlock Nano Banana 3, FLUX.3, full
                resolution, and logo-free renders.
              </p>
            </div>
          </div>
        </div>

        <footer className="mt-7 flex flex-col items-center justify-between gap-2 border-t border-zinc-200/60 pt-5 text-[12px] text-zinc-500 sm:flex-row dark:border-white/[0.06] dark:text-zinc-400">
          <p>OmniMind · All-in-One AI Workspace</p>
          <p className="flex items-center gap-1.5">
            HD FLUX generation
            <span className="size-1 rounded-full bg-zinc-300 dark:bg-zinc-700" />
            Image-to-image ready
          </p>
        </footer>
      </main>
    </div>
  );
}
