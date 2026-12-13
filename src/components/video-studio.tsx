"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AudioWaveform,
  Camera,
  Check,
  Clapperboard,
  CloudRain,
  Copy,
  Crown,
  Download,
  Film,
  ImagePlus,
  KeyRound,
  Loader2,
  MoveHorizontal,
  Piano,
  Plane,
  Play,
  RectangleHorizontal,
  RectangleVertical,
  Repeat,
  ScanLine,
  Sparkles,
  Timer,
  TriangleAlert,
  Upload,
  Video,
  Volume2,
  VolumeX,
  WandSparkles,
  X,
  ZoomIn,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { formatDuration, formatFileSize } from "@/lib/attachments";
import { canUseFree, consumeUsage, usageLimitMessage, useDailyUsage } from "@/lib/usage";
import { userKeyHeaders } from "@/lib/user-keys";
import {
  AMBIENT_TRACKS,
  AmbientEngine,
  type AmbientTrackId,
} from "@/lib/ambient";
import {
  canRecordCanvasVideo,
  canRecordVideoWithAudio,
  recordCanvasWithAudio,
  recordVideoWithAudio,
} from "@/lib/video-export";
import { extractVideoKeyFrame, downscaleImageFile } from "@/lib/video-frames";
import {
  buildCinemaPrompt,
  CAMERA_MOVEMENTS,
  createVideoSeed,
  getCameraMovement,
  getVideoAspect,
  MAX_VIDEO_PROMPT_LENGTH,
  nowMs,
  VIDEO_ASPECTS,
  VIDEO_DURATION_SECONDS,
  VIDEO_ESTIMATE_SECONDS,
  type CameraMovementId,
  type VideoAspectId,
} from "@/lib/video";

const EXAMPLE_PROMPTS = [
  "A lone astronaut walking across a glowing alien desert",
  "Neon Tokyo street at night in the rain, reflections on the asphalt",
  "Turquoise waves crashing against a rocky coast at sunrise",
  "A vintage car cruising down a desert highway at sunset",
];

const CAMERA_ICONS = {
  pan: MoveHorizontal,
  zoom: ZoomIn,
  drone: Plane,
  tracking: ScanLine,
  static: Camera,
} as const;

/** Total extra attempts after the first request, and the pause between them. */
const VIDEO_RETRY_LIMIT = 2;
const VIDEO_RETRY_DELAY_SECONDS = 3;
/** Length of the Ken Burns fallback clip. */
const MOTION_SCENE_SECONDS = 6;
/** Statuses the free GPU uses when its queue is full or rate limited. */
const BUSY_STATUSES = new Set([429, 502, 503, 504]);
/** Reference media stays on-device; only a compressed keyframe is analyzed. */
const REFERENCE_ACCEPT =
  "image/png,image/jpeg,image/webp,video/mp4,video/webm,video/quicktime,.png,.jpg,.jpeg,.webp,.mp4,.webm,.mov";
const MAX_REFERENCE_IMAGE_BYTES = 12 * 1024 * 1024;
const MAX_REFERENCE_VIDEO_BYTES = 80 * 1024 * 1024;

type ReferenceMedia = {
  kind: "image" | "video";
  name: string;
  size: number;
  /** Object URL for the uploaded image or video. */
  url: string;
  /** Extracted keyframe data URL for video references. */
  frameUrl?: string;
  duration?: number;
  width?: number;
  height?: number;
  description: string;
  analyzing: boolean;
  error: string | null;
};

const IMAGE_REFERENCE_PROMPT = `Describe this reference image for cinematic video generation. Reply with one dense paragraph of at most 90 words covering: main subject, setting, action, lighting, color palette, lens and depth of field, and overall mood. No preamble, no bullet list.`;

const VIDEO_REFERENCE_PROMPT = `These images are keyframes from a reference video. Reply with exactly one single-line English text-to-video prompt of at most 320 characters that recreates the same visual style and action: subject, setting, motion, camera movement, lighting, palette, and mood. No preamble, no quotes.`;

function waitForRetry(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }

    let timer = 0;

    function cleanup() {
      window.clearTimeout(timer);
      signal.removeEventListener("abort", handleAbort);
    }

    timer = window.setTimeout(() => {
      cleanup();
      resolve();
    }, ms);

    function handleAbort() {
      cleanup();
      reject(new DOMException("Aborted", "AbortError"));
    }

    signal.addEventListener("abort", handleAbort, { once: true });
  });
}

function easeInOut(value: number) {
  return 0.5 - Math.cos(Math.PI * value) / 2;
}

/**
 * Paints one frame of a slow Ken Burns move over a still image. The image is
 * cover-fitted, then gently zoomed and panned based on the selected camera.
 */
function createKenBurnsPainter(
  image: HTMLImageElement,
  camera: CameraMovementId,
  width: number,
  height: number,
) {
  const cover = Math.max(
    width / image.naturalWidth,
    height / image.naturalHeight,
  );
  const baseWidth = image.naturalWidth * cover;
  const baseHeight = image.naturalHeight * cover;

  return (progress: number, canvas: HTMLCanvasElement) => {
    const context = canvas.getContext("2d");

    if (!context) return;

    const t = easeInOut(Math.min(1, Math.max(0, progress)));
    let zoom = 1.06;
    let panX = 0;
    let panY = 0;

    switch (camera) {
      case "smooth-pan":
        zoom = 1.12;
        panX = -0.6 + 1.2 * t;
        break;
      case "slow-zoom":
        zoom = 1.02 + 0.16 * t;
        break;
      case "drone-flyover":
        zoom = 1.06 + 0.1 * t;
        panY = -0.5 + t;
        break;
      case "dynamic-tracking":
        zoom = 1.1;
        panX = 0.7 - 1.4 * t;
        panY = Math.sin(t * Math.PI * 2) * 0.04 - 0.1;
        break;
      default:
        zoom = 1.03 + 0.02 * t;
        break;
    }

    const drawWidth = baseWidth * zoom;
    const drawHeight = baseHeight * zoom;
    const x = (width - drawWidth) / 2 + (panX * (drawWidth - width)) / 2;
    const y = (height - drawHeight) / 2 + (panY * (drawHeight - height)) / 2;

    context.fillStyle = "#000";
    context.fillRect(0, 0, width, height);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(image, x, y, drawWidth, drawHeight);

    const vignette = context.createRadialGradient(
      width / 2,
      height / 2,
      Math.min(width, height) * 0.32,
      width / 2,
      height / 2,
      Math.max(width, height) * 0.75,
    );

    vignette.addColorStop(0, "rgba(0,0,0,0)");
    vignette.addColorStop(1, "rgba(0,0,0,0.28)");
    context.fillStyle = vignette;
    context.fillRect(0, 0, width, height);

    const fade = Math.min(1, progress / 0.08, (1 - progress) / 0.08);

    if (fade < 1) {
      context.fillStyle = `rgba(0,0,0,${1 - Math.max(0, fade)})`;
      context.fillRect(0, 0, width, height);
    }
  };
}

type GeneratedVideo = {
  url: string;
  blob: Blob;
  prompt: string;
  camera: CameraMovementId;
  aspect: VideoAspectId;
  provider: string;
  model: string;
  enhancedBy: string;
  duration: number;
  /** True when the downloaded file already carries a baked-in soundtrack. */
  hasAudio?: boolean;
};

type EnhanceState = {
  key: string;
  prompt: string;
  model: string;
};

type GeneratePhase = "idle" | "enhancing" | "rendering";

async function copyText(text: string) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }

  const textarea = document.createElement("textarea");

  textarea.value = text;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand("copy");
  textarea.remove();
}

function ToggleChip({
  active,
  icon: Icon,
  label,
  onClick,
}: {
  active: boolean;
  icon: typeof Play;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      aria-pressed={active}
      className={cn(
        "flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-semibold transition",
        active
          ? "border-cyan-300/80 bg-cyan-50 text-cyan-700 dark:border-cyan-400/30 dark:bg-cyan-400/10 dark:text-cyan-300"
          : "border-zinc-200/80 bg-white text-zinc-500 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-400 dark:hover:text-white",
      )}
      onClick={onClick}
      type="button"
    >
      <Icon className="size-3" strokeWidth={2} />
      {label}
    </button>
  );
}

const AMBIENT_ICONS = {
  none: VolumeX,
  cinematic: Clapperboard,
  rain: CloudRain,
  synth: AudioWaveform,
  piano: Piano,
} as const;

function EnhancerSwitch({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <button
      aria-checked={checked}
      aria-label="Enhance prompt with AI"
      className={cn(
        "relative flex h-[22px] w-[38px] shrink-0 items-center rounded-full border transition duration-200",
        checked
          ? "border-cyan-400/60 bg-gradient-to-r from-cyan-500 to-violet-500 shadow-[0_0_0_3px_rgba(6,182,212,0.1)]"
          : "border-zinc-300/80 bg-zinc-200/80 dark:border-white/[0.12] dark:bg-white/[0.08]",
      )}
      onClick={() => onChange(!checked)}
      role="switch"
      type="button"
    >
      <span
        className={cn(
          "size-[16px] rounded-full bg-white shadow-sm transition-transform duration-200",
          checked ? "translate-x-[18px]" : "translate-x-[3px]",
        )}
      />
    </button>
  );
}

export function VideoStudio({
  onOpenSettings,
  onOpenPricing,
  seed,
}: {
  onOpenSettings: () => void;
  onOpenPricing: () => void;
  seed?: { prompt: string; nonce: number } | null;
}) {
  const usage = useDailyUsage();
  const videoLimitReached = !usage.unlimited && usage.remaining.video <= 0;
  const [prompt, setPrompt] = useState("");
  const [camera, setCamera] = useState<CameraMovementId>("smooth-pan");
  const [aspect, setAspect] = useState<VideoAspectId>("landscape");
  const [enhance, setEnhance] = useState(true);
  const [enhanced, setEnhanced] = useState<EnhanceState | null>(null);
  const [audio, setAudio] = useState<AmbientTrackId>("cinematic");
  const [video, setVideo] = useState<GeneratedVideo | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [phase, setPhase] = useState<GeneratePhase>("idle");
  const [progress, setProgress] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [errorPrompt, setErrorPrompt] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isRenderingAudio, setIsRenderingAudio] = useState(false);
  const [retryNotice, setRetryNotice] = useState<string | null>(null);
  const [isMotionLoading, setIsMotionLoading] = useState(false);
  const [motionProgress, setMotionProgress] = useState(0);
  const [copied, setCopied] = useState(false);
  const [autoPlay, setAutoPlay] = useState(true);
  const [loop, setLoop] = useState(true);
  const [soundOn, setSoundOn] = useState(true);
  const [reference, setReference] = useState<ReferenceMedia | null>(null);
  const [referenceDrag, setReferenceDrag] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const ambientRef = useRef<AmbientEngine | null>(null);
  const phaseRef = useRef<GeneratePhase>("idle");
  const renderStartedRef = useRef<number>(0);
  const referenceInputRef = useRef<HTMLInputElement>(null);
  const referenceRef = useRef<ReferenceMedia | null>(null);
  const analysisRef = useRef<AbortController | null>(null);

  const enhanceKey = `${prompt.trim()}|${camera}|${reference?.description.trim() ?? ""}`;
  const freshEnhanced =
    enhanced && enhanced.key === enhanceKey ? enhanced : null;

  function getAmbient() {
    if (!ambientRef.current) {
      try {
        ambientRef.current = new AmbientEngine();
      } catch {
        ambientRef.current = null;
      }
    }

    return ambientRef.current;
  }

  useEffect(() => {
    if (!video) return;

    return () => URL.revokeObjectURL(video.url);
  }, [video]);

  useEffect(() => {
    return () => ambientRef.current?.dispose();
  }, []);

  useEffect(() => {
    referenceRef.current = reference;
  }, [reference]);

  useEffect(() => {
    return () => {
      analysisRef.current?.abort();

      const current = referenceRef.current;

      if (current?.url.startsWith("blob:")) URL.revokeObjectURL(current.url);
    };
  }, []);

  useEffect(() => {
    if (!seed) return;

    setPrompt(seed.prompt.slice(0, MAX_VIDEO_PROMPT_LENGTH));
    setEnhanced(null);
    setError(null);
    setErrorPrompt(null);
  }, [seed]);

  function disposeReference(media: ReferenceMedia | null) {
    if (media?.url.startsWith("blob:")) URL.revokeObjectURL(media.url);
  }

  async function analyzeReference(
    controller: AbortController,
    media: ReferenceMedia,
  ) {
    try {
      const instruction =
        media.kind === "video"
          ? `${VIDEO_REFERENCE_PROMPT}\n\nThis keyframe is from a ${
              media.duration ? `${media.duration.toFixed(1)}s` : "short"
            } reference video.`
          : IMAGE_REFERENCE_PROMPT;
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...userKeyHeaders() },
        body: JSON.stringify({
          model: "gemini",
          persona: "general",
          messages: [{ role: "user", content: instruction }],
          attachment: {
            name: media.kind === "video" ? "reference-keyframe.jpg" : "reference.jpg",
            mimeType: "image/jpeg",
            dataUrl: media.frameUrl,
          },
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(
          "Reference analysis is unavailable right now. You can still generate with your prompt.",
        );
      }

      const raw = await response.text();
      const description = raw
        .trim()
        .replace(/^```[a-z-]*\s*/i, "")
        .replace(/```$/i, "")
        .replace(/^["'`]+|["'`]+$/g, "")
        .replace(/\s+/g, " ")
        .trim();

      if (!description) {
        throw new Error("The reference could not be described. Try a clearer frame.");
      }

      if (analysisRef.current !== controller) return;

      setReference((current) =>
        current && current.url === media.url
          ? { ...current, description, analyzing: false, error: null }
          : current,
      );
      setPrompt((current) =>
        media.kind === "video" || !current.trim()
          ? description.slice(0, MAX_VIDEO_PROMPT_LENGTH)
          : current,
      );
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === "AbortError") return;
      if (analysisRef.current !== controller) return;

      setReference((current) =>
        current && current.url === media.url
          ? {
              ...current,
              analyzing: false,
              error:
                cause instanceof Error
                  ? cause.message
                  : "Reference analysis failed. You can still generate normally.",
            }
          : current,
      );
    }
  }

  async function handleReferenceFile(file: File | undefined) {
    if (!file) return;

    const name = file.name.toLowerCase();
    const isImage =
      file.type.startsWith("image/") || /\.(png|jpe?g|webp)$/.test(name);
    const isVideo =
      file.type.startsWith("video/") || /\.(mp4|webm|mov|m4v)$/.test(name);

    if (!isImage && !isVideo) {
      setError("Reference must be a PNG, JPG, or WEBP image, or an MP4, WEBM, or MOV video.");
      return;
    }

    if (file.size === 0) {
      setError("That reference file is empty.");
      return;
    }

    if (isImage && file.size > MAX_REFERENCE_IMAGE_BYTES) {
      setError("That reference image is too large. Keep it under 12 MB.");
      return;
    }

    if (isVideo && file.size > MAX_REFERENCE_VIDEO_BYTES) {
      setError("That reference video is too large. Keep it under 80 MB.");
      return;
    }

    analysisRef.current?.abort();

    const controller = new AbortController();

    analysisRef.current = controller;

    try {
      if (isVideo) {
        const keyframe = await extractVideoKeyFrame(file, {
          at: 0.2,
          maxEdge: 1024,
        });

        if (controller.signal.aborted) return;

        disposeReference(referenceRef.current);

        const media: ReferenceMedia = {
          kind: "video",
          name: file.name || "reference.mp4",
          size: file.size,
          url: URL.createObjectURL(file),
          frameUrl: keyframe.dataUrl,
          duration: keyframe.duration,
          width: keyframe.width,
          height: keyframe.height,
          description: "",
          analyzing: true,
          error: null,
        };

        setReference(media);
        setError(null);
        void analyzeReference(controller, media);
        return;
      }

      disposeReference(referenceRef.current);

      const analysisUrl = await downscaleImageFile(file, {
        maxEdge: 1024,
        quality: 0.75,
      });

      if (controller.signal.aborted) return;

      const media: ReferenceMedia = {
        kind: "image",
        name: file.name || "reference.png",
        size: file.size,
        url: URL.createObjectURL(file),
        frameUrl: analysisUrl,
        description: "",
        analyzing: true,
        error: null,
      };

      setReference(media);
      setError(null);
      void analyzeReference(controller, media);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not read that reference. Try another file.",
      );
    }
  }

  function removeReference() {
    analysisRef.current?.abort();
    analysisRef.current = null;
    disposeReference(reference);
    setReference(null);

    if (referenceInputRef.current) referenceInputRef.current.value = "";
  }

  useEffect(() => {
    if (!isLoading) return;

    const timer = window.setInterval(() => {
      const now = nowMs();

      setElapsed(Math.floor((now - renderStartedRef.current) / 1000));

      if (phaseRef.current === "enhancing") {
        setProgress((value) => Math.max(value, Math.min(13, 4 + (now - renderStartedRef.current) / 420)));
        return;
      }

      if (phaseRef.current === "rendering") {
        const seconds = (now - renderStartedRef.current) / 1000;

        setProgress((value) =>
          Math.max(value, Math.min(93, 14 + (seconds / VIDEO_ESTIMATE_SECONDS) * 79)),
        );
      }
    }, 300);

    return () => window.clearInterval(timer);
  }, [isLoading]);

  useEffect(() => {
    const element = videoRef.current;

    if (!element) return;

    if (autoPlay) {
      void element.play().catch(() => {
        // Autoplay can be blocked; the native controls still work.
      });
    } else {
      element.pause();
    }
  }, [autoPlay]);

  useEffect(() => {
    const engine = ambientRef.current;

    if (!engine) return;

    void engine.setTrack(audio);
  }, [audio]);

  useEffect(() => {
    const engine = ambientRef.current;

    if (!engine) return;

    engine.setMuted(!soundOn);
  }, [soundOn]);

  const enhancerLabel = freshEnhanced?.model ?? "Local director";
  const referenceDescription = reference?.description.trim() ?? "";

  /**
   * Reference analysis is appended to the user's text so the visual base is
   * encoded into the generation prompt even on text-only video backends. The
   * result is clamped to the API limit.
   */
  function composeScene(base: string) {
    const trimmedBase = base.trim();

    if (!referenceDescription) {
      return trimmedBase.slice(0, MAX_VIDEO_PROMPT_LENGTH);
    }

    // The reference description is already the prompt when it seeded the
    // textarea; don't append it twice.
    if (trimmedBase.startsWith(referenceDescription.slice(0, 60))) {
      return trimmedBase.slice(0, MAX_VIDEO_PROMPT_LENGTH);
    }

    return [trimmedBase, referenceDescription]
      .filter(Boolean)
      .join(". ")
      .replace(/\.\s*\./g, ".")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, MAX_VIDEO_PROMPT_LENGTH);
  }

  // Shown in the director panel and copied by "Copy": includes the reference.
  const directorPrompt = composeScene(
    freshEnhanced?.prompt ?? buildCinemaPrompt(prompt, camera),
  );

  const displayAspect = useMemo(
    () => getVideoAspect(video?.aspect ?? aspect),
    [aspect, video?.aspect],
  );

  async function generate() {
    const trimmed = prompt.trim();

    if (!trimmed) {
      setError("Describe the scene you want to direct, then generate.");
      setErrorPrompt(null);
      return;
    }

    if (!canUseFree("video")) {
      setError(usageLimitMessage("video"));
      setErrorPrompt(null);
      return;
    }

    const scene = composeScene(trimmed);

    abortRef.current?.abort();

    const controller = new AbortController();

    abortRef.current = controller;

    void getAmbient()?.unlock();

    videoRef.current?.pause();

    setError(null);
    setErrorPrompt(null);
    setRetryNotice(null);
    setProgress(4);
    setElapsed(0);
    renderStartedRef.current = nowMs();
    phaseRef.current = enhance ? "enhancing" : "rendering";
    setPhase(phaseRef.current);
    setIsLoading(true);

    let finalPrompt = "";
    let enhancer = "Local director";

    try {
      if (enhance) {
        try {
          const enhanceResponse = await fetch("/api/video/enhance", {
            method: "POST",
            headers: { "Content-Type": "application/json", ...userKeyHeaders() },
            body: JSON.stringify({ prompt: scene, camera }),
            signal: controller.signal,
          });

          if (enhanceResponse.ok) {
            const payload = (await enhanceResponse.json()) as {
              prompt?: unknown;
              model?: unknown;
              fallback?: unknown;
            };

            if (
              typeof payload.prompt === "string" &&
              payload.prompt.trim().length >= 40
            ) {
              finalPrompt = payload.prompt.trim();
              enhancer =
                typeof payload.model === "string" && payload.model.trim()
                  ? payload.model.trim()
                  : "AI director";
              setEnhanced({
                key: `${trimmed}|${camera}|${referenceDescription}`,
                prompt: finalPrompt,
                model: enhancer,
              });
            }
          }
        } catch (cause) {
          if (cause instanceof DOMException && cause.name === "AbortError") return;
          // Keep the local director prompt when the enhancer is unavailable.
        }
      } else {
        setEnhanced(null);
      }

      if (controller.signal.aborted) return;

      phaseRef.current = "rendering";
      renderStartedRef.current = nowMs();
      setPhase("rendering");
      setProgress((value) => Math.max(value, 14));

      let response: Response | null = null;
      let retryPayload: unknown = null;

      for (let attempt = 0; attempt <= VIDEO_RETRY_LIMIT; attempt += 1) {
        if (attempt > 0) {
          const label = `Free GPU busy, auto-retrying (${attempt}/${VIDEO_RETRY_LIMIT})`;

          for (let seconds = VIDEO_RETRY_DELAY_SECONDS; seconds > 0; seconds -= 1) {
            setRetryNotice(`${label}... ${seconds}s`);
            await waitForRetry(1000, controller.signal);
          }

          setRetryNotice(null);
        }

        const attemptResponse = await fetch("/api/video", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...userKeyHeaders() },
          body: JSON.stringify({
            prompt: scene,
            camera,
            aspect,
            duration: VIDEO_DURATION_SECONDS,
            seed: createVideoSeed(),
            ...(finalPrompt ? { enhancedPrompt: finalPrompt } : {}),
          }),
          signal: controller.signal,
        });

        response = attemptResponse;

        if (attemptResponse.ok) break;

        if (
          attempt < VIDEO_RETRY_LIMIT &&
          BUSY_STATUSES.has(attemptResponse.status)
        ) {
          retryPayload = await attemptResponse
            .clone()
            .json()
            .catch(() => null);
          continue;
        }

        break;
      }

      setRetryNotice(null);

      if (!response) return;

      if (!response.ok) {
        let message = "Video generation failed. Please try again.";
        let serverPrompt = "";

        let payload: unknown = retryPayload;

        try {
          payload = await response.json();
        } catch {
          // Keep the retry payload (or the default message).
        }

        if (payload && typeof payload === "object") {
          const candidate = payload as {
            error?: unknown;
            directorPrompt?: unknown;
          };

          if (typeof candidate.error === "string") message = candidate.error;
          if (typeof candidate.directorPrompt === "string") {
            serverPrompt = candidate.directorPrompt;
          }
        }

        setError(message);
        setErrorPrompt(
          serverPrompt || finalPrompt || buildCinemaPrompt(scene, camera),
        );
        setIsLoading(false);
        return;
      }

      const blob = await response.blob();

      if (!blob.type.startsWith("video/")) {
        throw new Error("The video provider returned an unexpected response.");
      }

      consumeUsage("video");

      const duration = Number(
        response.headers.get("X-OmniMind-Video-Duration"),
      );

      setVideo({
        url: URL.createObjectURL(blob),
        blob,
        prompt: trimmed,
        camera,
        aspect,
        provider:
          response.headers.get("X-OmniMind-Video-Provider") ||
          "huggingface-space",
        model: response.headers.get("X-OmniMind-Video-Model") || "LTX Video",
        enhancedBy:
          response.headers.get("X-OmniMind-Video-Enhanced") || enhancer,
        duration:
          Number.isFinite(duration) && duration > 0
            ? duration
            : VIDEO_DURATION_SECONDS,
      });
      setProgress(100);
      setAutoPlay(true);

      if (audio !== "none") {
        const engine = getAmbient();

        if (engine) {
          engine.setMuted(!soundOn);
          void engine.setTrack(audio).then(() => engine.play());
        }
      }
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === "AbortError") return;

      setError(
        cause instanceof Error
          ? cause.message
          : "Video generation failed. Please try again.",
      );
      setErrorPrompt(finalPrompt || buildCinemaPrompt(scene, camera));
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setIsLoading(false);
        setRetryNotice(null);
        phaseRef.current = "idle";
        setPhase("idle");
      }
    }
  }

  function cancel() {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsLoading(false);
    setIsMotionLoading(false);
    setMotionProgress(0);
    setRetryNotice(null);
    setProgress(0);
    setElapsed(0);
    phaseRef.current = "idle";
    setPhase("idle");
  }

  async function copyPrompt() {
    try {
      await copyText(directorPrompt);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // The prompt stays selectable in the card.
    }
  }

  async function downloadVideo() {
    if (!video || isDownloading) return;

    setIsDownloading(true);

    let output = video.blob;
    const engine =
      !video.hasAudio && audio !== "none" ? getAmbient() : null;

    if (engine && canRecordVideoWithAudio()) {
      setIsRenderingAudio(true);

      try {
        const muxed = await recordVideoWithAudio({
          src: video.url,
          duration: video.duration,
          prepareAudio: async () => {
            await engine.setTrack(audio);
            return engine.startRecording();
          },
        });

        if (muxed && muxed.size > 0) output = muxed;
      } catch {
        // Audio capture failed; keep the silent original.
      } finally {
        engine.stopRecording();
        setIsRenderingAudio(false);
      }
    }

    try {
      const extension = output.type.includes("webm") ? "webm" : "mp4";
      const slug =
        video.prompt
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "")
          .slice(0, 48) || "clip";
      const objectUrl = URL.createObjectURL(output);
      const anchor = document.createElement("a");

      anchor.href = objectUrl;
      anchor.download = `omnimind-video-${slug}.${extension}`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    } finally {
      setIsDownloading(false);
      setIsRenderingAudio(false);
    }
  }

  async function generateMotionScene() {
    if (isMotionLoading) return;

    const trimmed = prompt.trim();

    if (!trimmed) {
      setError("Describe the scene you want to direct, then generate.");
      return;
    }

    if (!canUseFree("video")) {
      setError(usageLimitMessage("video"));
      return;
    }

    if (!canRecordCanvasVideo()) {
      setError(
        "This browser cannot render a motion scene. Try Chrome or Edge on desktop for the instant fallback.",
      );
      return;
    }

    abortRef.current?.abort();

    const controller = new AbortController();

    abortRef.current = controller;
    setIsMotionLoading(true);
    setMotionProgress(0);

    const portrait = aspect === "portrait";
    const width = portrait ? 720 : 1280;
    const height = portrait ? 1280 : 720;
    const motionAudio = audio === "none" ? "cinematic" : audio;
    const motionScene = composeScene(trimmed);
    const imagePrompt = (
      errorPrompt ||
      directorPrompt ||
      buildCinemaPrompt(motionScene, camera)
    ).slice(0, 1100);
    // The uploaded reference (or its extracted keyframe) becomes the animated
    // plate, so the fallback renders the exact media the user chose.
    const referencePlate =
      reference?.kind === "image"
        ? reference.url
        : reference?.kind === "video"
          ? reference.frameUrl
          : null;

    let imageUrl: string | null = null;
    let generatedImage = false;

    try {
      if (referencePlate) {
        imageUrl = referencePlate;
      } else {
        const imageResponse = await fetch("/api/image", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...userKeyHeaders() },
          body: JSON.stringify({
            prompt: imagePrompt,
            width,
            height,
            seed: createVideoSeed(),
          }),
          signal: controller.signal,
        });

        if (!imageResponse.ok) {
          let message =
            "Could not generate the still frame for your motion scene. Please try again.";

          try {
            const payload: unknown = await imageResponse.json();

            if (payload && typeof payload === "object") {
              const candidate = payload as { error?: unknown };

              if (typeof candidate.error === "string") message = candidate.error;
            }
          } catch {
            // Keep the default message.
          }

          throw new Error(message);
        }

        const imageBlob = await imageResponse.blob();

        if (!imageBlob.type.startsWith("image/")) {
          throw new Error("The image provider returned an unexpected response.");
        }

        imageUrl = URL.createObjectURL(imageBlob);
        generatedImage = true;
      }

      const image = new Image();

      image.decoding = "async";

      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () =>
          reject(
            new Error(
              referencePlate
                ? "Could not prepare that reference for animation. Try a different file."
                : "Could not prepare the AI image for animation.",
            ),
          );
        image.src = imageUrl as string;
      });

      if (controller.signal.aborted) return;

      if (!image.naturalWidth || !image.naturalHeight) {
        throw new Error(
          referencePlate
            ? "That reference came back empty. Try a different file."
            : "The AI image came back empty. Please try again.",
        );
      }

      const engine = getAmbient();

      engine?.pause();

      const result = await recordCanvasWithAudio({
        width,
        height,
        duration: MOTION_SCENE_SECONDS,
        draw: createKenBurnsPainter(image, camera, width, height),
        prepareAudio: async () => {
          if (!engine) return null;

          await engine.setTrack(motionAudio);
          return engine.startRecording();
        },
        onProgress: setMotionProgress,
        signal: controller.signal,
      });

      engine?.stopRecording();

      if (!result) {
        if (controller.signal.aborted) return;

        throw new Error(
          "Your browser could not render the motion scene. Please try again.",
        );
      }

      consumeUsage("video");

      setVideo({
        url: URL.createObjectURL(result.blob),
        blob: result.blob,
        prompt: trimmed,
        camera,
        aspect,
        provider: "omnimind-motion",
        model: "OmniMind Motion Scene",
        enhancedBy: enhancerLabel,
        duration: MOTION_SCENE_SECONDS,
        hasAudio: result.hasAudio,
      });
      setAudio(motionAudio);
      setProgress(100);
      setAutoPlay(true);
      setError(null);
      setErrorPrompt(null);

      if (engine) {
        engine.setMuted(!soundOn);
        void engine.setTrack(motionAudio).then(() => engine.play());
      }
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === "AbortError") return;

      setError(
        cause instanceof Error
          ? cause.message
          : "Could not generate the motion scene. Please try again.",
      );
    } finally {
      if (generatedImage && imageUrl) URL.revokeObjectURL(imageUrl);

      if (abortRef.current === controller) abortRef.current = null;

      setIsMotionLoading(false);
      setMotionProgress(0);
    }
  }

  return (
    <div className="relative min-h-full overflow-x-clip bg-[#f7f7f4] text-zinc-950 transition-colors duration-300 dark:bg-[#08090b] dark:text-zinc-50">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div className="canvas-grid absolute inset-0 opacity-70 dark:opacity-40" />
        <div className="absolute -top-[260px] left-1/2 h-[620px] w-[960px] -translate-x-1/2 rounded-full bg-cyan-400/[0.08] blur-[120px] dark:bg-cyan-500/[0.06]" />
        <div className="absolute -right-[180px] top-1/3 h-[420px] w-[420px] rounded-full bg-violet-300/[0.08] blur-[100px] dark:bg-violet-500/[0.04]" />
        <div className="absolute -left-[220px] top-[55%] h-[360px] w-[360px] rounded-full bg-sky-300/[0.06] blur-[100px] dark:bg-sky-500/[0.03]" />
      </div>

      <header className="sticky top-0 z-40 border-b border-zinc-200/60 bg-[#f7f7f4]/80 backdrop-blur-xl transition-colors duration-300 dark:border-white/[0.06] dark:bg-[#08090b]/80">
        <div className="mx-auto flex h-[68px] max-w-[1440px] items-center justify-between gap-3 px-5 2xl:px-8">
          <div className="flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-lg border border-cyan-200/70 bg-cyan-50 text-cyan-600 dark:border-cyan-400/20 dark:bg-cyan-400/10 dark:text-cyan-300">
              <Clapperboard className="size-4" strokeWidth={1.9} />
            </span>
            <div>
              <p className="text-[14.5px] font-semibold tracking-[-0.02em] text-zinc-950 dark:text-white">
                Video Studio
              </p>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Cinematic AI clips · 4–5s · Free Hugging Face GPU
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-full border border-zinc-200/70 bg-white/60 px-2.5 py-1.5 text-[12px] font-medium text-zinc-600 shadow-sm backdrop-blur sm:flex dark:border-white/[0.07] dark:bg-white/[0.03] dark:text-zinc-300">
              <Sparkles
                className="size-3.5 text-cyan-500 dark:text-cyan-400"
                strokeWidth={2}
              />
              LTX-Video · Free GPU
            </span>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-[1440px] px-5 pb-10 2xl:px-8">
        <section className="mx-auto max-w-2xl pb-8 pt-8 text-center sm:pb-10 sm:pt-10">
          <div className="animate-fade-up inline-flex items-center gap-1.5 rounded-full border border-zinc-200/80 bg-white/70 px-3 py-1.5 text-[12px] font-semibold uppercase tracking-[0.11em] text-zinc-600 shadow-sm backdrop-blur dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-300">
            <span className="size-1.5 rounded-full bg-gradient-to-r from-cyan-500 to-violet-500" />
            New · Text to video
          </div>

          <h1 className="animate-fade-up animation-delay-100 mt-5 text-balance text-[38px] font-semibold leading-[1.04] tracking-[-0.055em] text-zinc-950 sm:text-[50px] dark:text-white">
            Direct the shot.
            <span className="mt-1 block bg-gradient-to-r from-cyan-600 via-sky-600 to-violet-500 bg-clip-text text-transparent dark:from-cyan-400 dark:via-sky-400 dark:to-violet-400">
              Watch it move.
            </span>
          </h1>

          <p className="animate-fade-up animation-delay-200 mx-auto mt-4 max-w-xl text-balance text-[15px] leading-relaxed text-zinc-600 sm:text-[16px] dark:text-zinc-300">
            Turn a scene into a 4–5 second AI clip with an AI-enhanced cinema
            prompt, a real camera move, a free Hugging Face GPU, and an optional
            ambient soundtrack. No credits, no sign-up, one-click MP4 download.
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
            <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-400/50 to-transparent dark:via-cyan-400/25" />

            <div className="flex items-center justify-between border-b border-zinc-200/70 px-5 py-4 dark:border-white/[0.07]">
              <div className="flex items-center gap-2.5">
                <div className="flex size-8 items-center justify-center rounded-lg border border-zinc-200/80 bg-zinc-50 text-zinc-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-300">
                  <WandSparkles className="size-[15px]" strokeWidth={1.8} />
                </div>
                <div>
                  <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-zinc-900 dark:text-zinc-100">
                    Set the scene
                  </h2>
                  <p className="mt-0.5 text-[13px] text-zinc-500 dark:text-zinc-400">
                    Idea, camera move, frame
                  </p>
                </div>
              </div>
              <span className="font-mono text-[12px] font-medium uppercase tracking-[0.14em] text-zinc-400 dark:text-zinc-500">
                Step 01
              </span>
            </div>

            <div className="space-y-5 p-5">
              <div>
                <div className="mb-2 flex items-end justify-between gap-3">
                  <label
                    className="text-[14px] font-semibold tracking-[-0.01em] text-zinc-700 dark:text-zinc-200"
                    htmlFor="video-prompt"
                  >
                    What happens?
                  </label>
                  <span className="font-mono text-[12px] tabular-nums text-zinc-400 dark:text-zinc-500">
                    {prompt.length} / {MAX_VIDEO_PROMPT_LENGTH}
                  </span>
                </div>

                <div
                  className={cn(
                    "rounded-xl border border-zinc-200/90 bg-zinc-50/60 transition duration-200 focus-within:border-cyan-400 focus-within:bg-white focus-within:ring-4 focus-within:ring-cyan-500/[0.08] dark:border-white/[0.08] dark:bg-white/[0.025] dark:focus-within:border-cyan-400/60 dark:focus-within:bg-white/[0.035] dark:focus-within:ring-cyan-400/[0.08]",
                    error && !prompt.trim() && "border-red-300 dark:border-red-400/40",
                  )}
                >
                  <textarea
                    aria-describedby="video-prompt-hint"
                    aria-invalid={error && !prompt.trim() ? true : undefined}
                    className="block min-h-[116px] w-full resize-none bg-transparent px-3.5 pb-2 pt-3.5 text-[15px] leading-relaxed text-zinc-800 outline-none placeholder:text-zinc-400 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                    id="video-prompt"
                    maxLength={MAX_VIDEO_PROMPT_LENGTH}
                    onChange={(event) => {
                      setPrompt(event.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="A lone explorer crossing a glowing salt flat at dusk, wind lifting dust into the light..."
                    value={prompt}
                  />
                  <div
                    className="flex items-center gap-1.5 px-3.5 pb-3 text-[12.5px] leading-5 text-zinc-500 dark:text-zinc-400"
                    id="video-prompt-hint"
                  >
                    <Sparkles className="size-3.5 shrink-0" strokeWidth={1.8} />
                    <span>Subject, setting, lighting, mood. Keep it visual.</span>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <span className="mr-0.5 text-[12px] font-medium text-zinc-500 dark:text-zinc-400">
                    Try
                  </span>
                  {EXAMPLE_PROMPTS.map((example) => (
                    <button
                      className="rounded-full border border-zinc-200/80 bg-white px-2.5 py-1 text-[11.5px] font-medium text-zinc-600 transition hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-400 dark:hover:border-white/[0.14] dark:hover:bg-white/[0.06] dark:hover:text-zinc-200"
                      key={example}
                      onClick={() => {
                        setPrompt(example);
                        setError(null);
                      }}
                      type="button"
                    >
                      {example.length > 42 ? `${example.slice(0, 42)}…` : example}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[14px] font-semibold tracking-[-0.01em] text-zinc-700 dark:text-zinc-200">
                    <ImagePlus className="size-3.5" strokeWidth={1.9} />
                    Reference media
                  </span>
                  <span className="rounded-full border border-zinc-200/80 bg-zinc-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-zinc-400 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-500">
                    Optional
                  </span>
                </div>

                <input
                  accept={REFERENCE_ACCEPT}
                  className="hidden"
                  onChange={(event) => {
                    void handleReferenceFile(event.target.files?.[0]);
                    event.target.value = "";
                  }}
                  ref={referenceInputRef}
                  type="file"
                />

                {reference ? (
                  <div className="rounded-xl border border-zinc-200/90 bg-white p-2.5 dark:border-white/[0.08] dark:bg-white/[0.03]">
                    <div className="flex items-start gap-2.5">
                      <span className="relative shrink-0">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          alt="Reference preview"
                          className="h-16 w-16 rounded-lg border border-zinc-200/80 object-cover dark:border-white/[0.08]"
                          src={
                            reference.kind === "image"
                              ? reference.url
                              : reference.frameUrl
                          }
                        />
                        {reference.kind === "video" ? (
                          <span className="absolute inset-0 flex items-center justify-center rounded-lg bg-zinc-950/35">
                            <Play
                              className="size-4 fill-white text-white"
                              strokeWidth={0}
                            />
                          </span>
                        ) : null}
                      </span>

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12.5px] font-semibold text-zinc-800 dark:text-zinc-100">
                          {reference.name}
                        </p>
                        <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                          {reference.kind === "video" ? "Reference video" : "Reference image"}
                          {reference.duration
                            ? ` · ${formatDuration(reference.duration)}`
                            : ""}{" "}
                          · {formatFileSize(reference.size)}
                        </p>

                        {reference.analyzing ? (
                          <p className="mt-1.5 flex items-center gap-1.5 text-[11px] font-medium text-violet-600 dark:text-violet-300">
                            <Loader2 className="size-3 animate-spin" strokeWidth={2.2} />
                            Reading the look with Gemini Vision…
                          </p>
                        ) : reference.error ? (
                          <p className="mt-1.5 text-[11px] leading-4 text-amber-600 dark:text-amber-400">
                            {reference.error}
                          </p>
                        ) : (
                          <p className="mt-1.5 line-clamp-2 text-[11px] leading-4 text-zinc-500 dark:text-zinc-400">
                            {reference.description}
                          </p>
                        )}
                      </div>

                      <button
                        aria-label="Remove reference"
                        className="flex size-7 shrink-0 items-center justify-center rounded-md text-zinc-400 transition hover:bg-zinc-200/70 hover:text-zinc-800 dark:hover:bg-white/[0.08] dark:hover:text-white"
                        onClick={removeReference}
                        type="button"
                      >
                        <X className="size-3.5" strokeWidth={2} />
                      </button>
                    </div>

                    {reference.kind === "video" && !reference.analyzing && !reference.error ? (
                      <p className="mt-2 flex items-center gap-1.5 rounded-lg bg-cyan-50/70 px-2 py-1.5 text-[10.5px] leading-4 text-cyan-700 dark:bg-cyan-400/[0.08] dark:text-cyan-300">
                        <Sparkles className="size-3 shrink-0" strokeWidth={2} />
                        Prompt seeded from the reference style. Tweak it, then generate.
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <button
                    className={cn(
                      "flex w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed px-3 py-5 text-center transition",
                      referenceDrag
                        ? "border-cyan-400 bg-cyan-50/70 dark:border-cyan-400/60 dark:bg-cyan-400/[0.06]"
                        : "border-zinc-300/90 bg-zinc-50/50 hover:border-cyan-300 hover:bg-cyan-50/40 dark:border-white/[0.12] dark:bg-white/[0.02] dark:hover:border-cyan-400/40 dark:hover:bg-cyan-400/[0.04]",
                    )}
                    onClick={() => referenceInputRef.current?.click()}
                    onDragEnter={(event) => {
                      event.preventDefault();
                      setReferenceDrag(true);
                    }}
                    onDragLeave={(event) => {
                      event.preventDefault();
                      if (event.currentTarget.contains(event.relatedTarget as Node | null)) {
                        return;
                      }
                      setReferenceDrag(false);
                    }}
                    onDragOver={(event) => {
                      event.preventDefault();
                      setReferenceDrag(true);
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      setReferenceDrag(false);
                      void handleReferenceFile(event.dataTransfer.files?.[0]);
                    }}
                    type="button"
                  >
                    <span className="flex size-8 items-center justify-center rounded-lg border border-zinc-200/80 bg-white text-cyan-600 dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-cyan-300">
                      <Upload className="size-4" strokeWidth={1.9} />
                    </span>
                    <span className="text-[12.5px] font-semibold text-zinc-700 dark:text-zinc-200">
                      Drop a reference or browse
                    </span>
                    <span className="text-[11px] leading-4 text-zinc-500 dark:text-zinc-400">
                      Image: PNG, JPG, WEBP · Video: MP4, WEBM, MOV
                      <br />
                      Image-to-video and style recreation both work.
                    </span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-3 rounded-xl border border-zinc-200/90 bg-gradient-to-r from-violet-50/50 via-white/40 to-cyan-50/40 px-3.5 py-3 dark:border-white/[0.08] dark:from-violet-400/[0.05] dark:via-white/[0.015] dark:to-cyan-400/[0.05]">
                <span
                  className={cn(
                    "flex size-8 shrink-0 items-center justify-center rounded-lg border transition",
                    enhance
                      ? "border-violet-200/80 bg-white text-violet-600 dark:border-violet-400/30 dark:bg-white/[0.06] dark:text-violet-300"
                      : "border-zinc-200/80 bg-white text-zinc-400 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-500",
                  )}
                >
                  <WandSparkles className="size-4" strokeWidth={1.8} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[13px] font-semibold text-zinc-800 dark:text-zinc-100">
                      AI Cinema Prompt Enhancer
                    </span>
                    <span
                      className={cn(
                        "rounded-full border px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.08em]",
                        enhance
                          ? "border-violet-200/80 bg-violet-50 text-violet-600 dark:border-violet-400/25 dark:bg-violet-400/10 dark:text-violet-300"
                          : "border-zinc-200/80 bg-zinc-50 text-zinc-400 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-500",
                      )}
                    >
                      {enhance ? "On" : "Off"}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11.5px] leading-4 text-zinc-500 dark:text-zinc-400">
                    Gemini · Groq rewrite your idea with lighting, lens and
                    motion for a sharper render.
                  </p>
                </div>
                <EnhancerSwitch
                  checked={enhance}
                  onChange={(value) => {
                    setEnhance(value);

                    if (!value) setEnhanced(null);
                  }}
                />
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[14px] font-semibold tracking-[-0.01em] text-zinc-700 dark:text-zinc-200">
                    Camera movement
                  </span>
                  <span className="hidden items-center gap-1 text-[12.5px] text-zinc-500 sm:flex dark:text-zinc-400">
                    <Camera className="size-3.5" strokeWidth={1.8} />
                    Directs the shot
                  </span>
                </div>

                <div
                  aria-label="Choose a camera movement"
                  className="grid gap-2"
                  role="group"
                >
                  {CAMERA_MOVEMENTS.map((option) => {
                    const isSelected = option.id === camera;
                    const Icon = CAMERA_ICONS[option.icon];

                    return (
                      <button
                        aria-pressed={isSelected}
                        className={cn(
                          "flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition duration-200",
                          isSelected
                            ? "border-cyan-400/80 bg-cyan-50/70 shadow-[0_0_0_3px_rgba(6,182,212,0.08)] dark:border-cyan-400/50 dark:bg-cyan-400/[0.08] dark:shadow-[0_0_0_3px_rgba(34,211,238,0.06)]"
                            : "border-zinc-200/90 bg-white hover:border-zinc-300 hover:bg-zinc-50/70 dark:border-white/[0.08] dark:bg-white/[0.02] dark:hover:border-white/[0.14] dark:hover:bg-white/[0.04]",
                        )}
                        key={option.id}
                        onClick={() => setCamera(option.id)}
                        type="button"
                      >
                        <span
                          className={cn(
                            "flex size-8 shrink-0 items-center justify-center rounded-lg border",
                            isSelected
                              ? "border-cyan-200/80 bg-white text-cyan-600 dark:border-cyan-400/30 dark:bg-white/[0.06] dark:text-cyan-300"
                              : "border-zinc-200/80 bg-zinc-50 text-zinc-400 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-500",
                          )}
                        >
                          <Icon className="size-4" strokeWidth={1.8} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13px] font-semibold text-zinc-800 dark:text-zinc-100">
                            {option.label}
                          </span>
                          <span className="mt-0.5 block text-[11.5px] leading-4 text-zinc-500 dark:text-zinc-400">
                            {option.description}
                          </span>
                        </span>
                        {isSelected ? (
                          <Check
                            className="size-4 shrink-0 text-cyan-500 dark:text-cyan-400"
                            strokeWidth={2.2}
                          />
                        ) : null}
                      </button>
                    );
                  })}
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
                  className="grid grid-cols-2 gap-2.5"
                  role="group"
                >
                  {VIDEO_ASPECTS.map((option) => {
                    const isSelected = option.id === aspect;
                    const Icon =
                      option.id === "landscape"
                        ? RectangleHorizontal
                        : RectangleVertical;

                    return (
                      <button
                        aria-label={`${option.label} ${option.ratio}`}
                        aria-pressed={isSelected}
                        className={cn(
                          "rounded-xl border p-2.5 text-left transition duration-200",
                          isSelected
                            ? "border-violet-400/80 bg-violet-50/70 shadow-[0_0_0_3px_rgba(139,92,246,0.08)] dark:border-violet-400/50 dark:bg-violet-400/[0.08] dark:shadow-[0_0_0_3px_rgba(167,139,250,0.06)]"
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
                              ? "text-violet-500 dark:text-violet-400"
                              : "text-zinc-400 dark:text-zinc-500",
                          )}
                          strokeWidth={1.9}
                        />
                        <span className="mt-2 block truncate text-[12.5px] font-semibold text-zinc-800 dark:text-zinc-100">
                          {option.label}
                        </span>
                        <span className="mt-0.5 block font-mono text-[11px] text-zinc-400 dark:text-zinc-500">
                          {option.ratio} · {option.hint}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[14px] font-semibold tracking-[-0.01em] text-zinc-700 dark:text-zinc-200">
                    Background audio
                  </span>
                  <span className="text-[12.5px] text-zinc-500 dark:text-zinc-400">
                    Optional · synthesized
                  </span>
                </div>

                <div
                  aria-label="Choose a background soundtrack"
                  className="grid grid-cols-2 gap-2"
                  role="group"
                >
                  {AMBIENT_TRACKS.map((track) => {
                    const isSelected = track.id === audio;
                    const Icon = AMBIENT_ICONS[track.icon];

                    return (
                      <button
                        aria-pressed={isSelected}
                        className={cn(
                          "flex items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition duration-200",
                          track.id === "piano" ? "col-span-2" : "",
                          isSelected
                            ? "border-sky-400/80 bg-sky-50/70 shadow-[0_0_0_3px_rgba(14,165,233,0.08)] dark:border-sky-400/50 dark:bg-sky-400/[0.08] dark:shadow-[0_0_0_3px_rgba(56,189,248,0.06)]"
                            : "border-zinc-200/90 bg-white hover:border-zinc-300 hover:bg-zinc-50/70 dark:border-white/[0.08] dark:bg-white/[0.02] dark:hover:border-white/[0.14] dark:hover:bg-white/[0.04]",
                        )}
                        key={track.id}
                        onClick={() => {
                          const engine = getAmbient();

                          if (engine) void engine.unlock();

                          setAudio(track.id);

                          if (track.id !== "none" && !soundOn) {
                            setSoundOn(true);
                          }

                          if (track.id !== "none" && video && engine) {
                            engine.setMuted(!soundOn);
                            void engine.setTrack(track.id).then(() => engine.play());
                          }
                        }}
                        type="button"
                      >
                        <span
                          className={cn(
                            "flex size-7 shrink-0 items-center justify-center rounded-lg border",
                            isSelected
                              ? "border-sky-200/80 bg-white text-sky-600 dark:border-sky-400/30 dark:bg-white/[0.06] dark:text-sky-300"
                              : "border-zinc-200/80 bg-zinc-50 text-zinc-400 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-500",
                          )}
                        >
                          <Icon className="size-3.5" strokeWidth={1.9} />
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-[12px] font-semibold text-zinc-800 dark:text-zinc-100">
                            {track.label}
                          </span>
                          <span className="mt-0.5 block truncate text-[10.5px] text-zinc-500 dark:text-zinc-400">
                            {track.hint}
                          </span>
                        </span>
                        {isSelected ? (
                          <Check
                            className="ml-auto size-3.5 shrink-0 text-sky-500 dark:text-sky-400"
                            strokeWidth={2.2}
                          />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-xl border border-zinc-200/90 bg-gradient-to-b from-cyan-50/50 to-white/40 p-3.5 dark:border-white/[0.08] dark:from-cyan-400/[0.05] dark:to-white/[0.015]">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <WandSparkles
                      className="size-3.5 text-cyan-500 dark:text-cyan-400"
                      strokeWidth={1.9}
                    />
                    <span className="text-[13px] font-semibold text-zinc-700 dark:text-zinc-200">
                      Cinema Director Prompt
                    </span>
                    {freshEnhanced ? (
                      <span className="rounded-full border border-violet-200/80 bg-violet-50 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.07em] text-violet-600 dark:border-violet-400/25 dark:bg-violet-400/10 dark:text-violet-300">
                        Enhanced · {freshEnhanced.model}
                      </span>
                    ) : null}
                  </div>
                  <button
                    className="flex h-6 shrink-0 items-center gap-1 rounded-md border border-zinc-200/80 bg-white px-2 text-[10.5px] font-semibold text-zinc-500 transition hover:text-zinc-900 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-400 dark:hover:text-white"
                    onClick={() => void copyPrompt()}
                    type="button"
                  >
                    {copied ? (
                      <Check className="size-3" strokeWidth={2.2} />
                    ) : (
                      <Copy className="size-3" strokeWidth={2} />
                    )}
                    {copied ? "Copied" : "Copy"}
                  </button>
                </div>
                <p className="mt-2 max-h-32 overflow-y-auto text-[12px] leading-relaxed text-zinc-600 dark:text-zinc-300">
                  {directorPrompt}
                </p>
                <p className="mt-2 text-[10.5px] font-medium uppercase tracking-[0.09em] text-zinc-400 dark:text-zinc-500">
                  {freshEnhanced
                    ? `Enhanced by ${enhancerLabel} · sent to LTX-Video`
                    : "Local director prompt · ready even if the GPU is busy"}
                </p>
              </div>

              {videoLimitReached ? (
                <div className="flex flex-col gap-2 rounded-xl border border-amber-200/90 bg-amber-50/80 px-3 py-2.5 text-[12px] leading-relaxed text-amber-800 sm:flex-row sm:items-center dark:border-amber-400/25 dark:bg-amber-400/[0.08] dark:text-amber-200">
                  <p className="min-w-0 flex-1">
                    <span className="font-semibold">
                      Free videos used up for today.
                    </span>{" "}
                    Add your own Hugging Face token for unlimited renders.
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
                  className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] leading-5 text-red-700 dark:border-red-400/20 dark:bg-red-400/[0.07] dark:text-red-300"
                  role="alert"
                >
                  <div className="flex items-start gap-2">
                    <TriangleAlert
                      className="mt-0.5 size-4 shrink-0"
                      strokeWidth={2}
                    />
                    <span>{error}</span>
                  </div>
                  {errorPrompt ? (
                    <div className="mt-2 border-t border-red-200/70 pt-2 dark:border-red-400/15">
                      <div className="flex items-center gap-2">
                        <button
                          className="flex items-center gap-1 text-[11.5px] font-semibold underline-offset-2 hover:underline"
                          onClick={() => void copyPrompt()}
                          type="button"
                        >
                          <Copy className="size-3" strokeWidth={2} />
                          Copy Cinema Prompt
                        </button>
                        <span className="text-red-300 dark:text-red-400/40">·</span>
                        <button
                          className="text-[11.5px] font-semibold underline-offset-2 hover:underline"
                          onClick={() => void generate()}
                          type="button"
                        >
                          Try again
                        </button>
                      </div>

                      <button
                        className="group relative mt-2 flex h-9 w-full items-center justify-center gap-1.5 overflow-hidden rounded-lg bg-gradient-to-r from-cyan-500 to-violet-500 px-3 text-[12px] font-semibold text-white shadow-[0_8px_20px_-12px_rgba(99,102,241,0.8)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-70"
                        disabled={isMotionLoading || isLoading}
                        onClick={() => void generateMotionScene()}
                        type="button"
                      >
                        {isMotionLoading ? (
                          <>
                            <Loader2
                              className="size-3.5 animate-spin"
                              strokeWidth={2}
                            />
                            Rendering instant motion scene…
                          </>
                        ) : (
                          <>
                            <WandSparkles
                              className="size-3.5"
                              strokeWidth={2}
                            />
                            {reference
                              ? "Animate Reference with AI Motion"
                              : "Generate Instant AI Motion Scene"}
                          </>
                        )}
                      </button>

                      {isMotionLoading ? (
                        <div className="mt-2" role="status">
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-red-200/60 dark:bg-red-400/10">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-cyan-500 via-sky-500 to-violet-500 transition-[width] duration-200 ease-out"
                              style={{
                                width: `${Math.round(motionProgress * 100)}%`,
                              }}
                            />
                          </div>
                          <p className="mt-1.5 text-[10.5px] font-medium leading-relaxed text-red-500/80 dark:text-red-300/70">
                            {reference
                              ? "Animating your reference with cinematic Ken Burns motion and your soundtrack."
                              : "Creating an HD still, then animating it with Ken Burns motion and your soundtrack."}
                          </p>
                        </div>
                      ) : (
                        <p className="mt-1.5 text-[10.5px] font-medium leading-relaxed text-red-500/80 dark:text-red-300/70">
                          {reference
                            ? "GPU still busy? Animate your uploaded reference with a smooth Ken Burns move and download it with sound."
                            : "GPU still busy? Generate an HD AI still, animate it with a smooth Ken Burns move, and download it with sound."}
                        </p>
                      )}
                    </div>
                  ) : null}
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
                      <span>
                        {phase === "enhancing"
                          ? "Enhancing your prompt..."
                          : "Rendering your clip..."}
                      </span>
                    </>
                  ) : (
                    <>
                      <Clapperboard className="size-4" strokeWidth={2} />
                      <span>Generate AI Video</span>
                      <span className="ml-1 flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.08] px-2 py-0.5 text-[10.5px] font-semibold text-white/70 dark:border-zinc-950/15 dark:bg-zinc-950/[0.05] dark:text-zinc-950/60">
                        <Timer className="size-3" strokeWidth={2} />
                        ~35–50s
                      </span>
                    </>
                  )}
                </button>

                {isLoading ? (
                  <div className="mt-3" role="status">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200/80 dark:bg-white/[0.08]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-cyan-500 via-sky-500 to-violet-500 transition-[width] duration-500 ease-out"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                      <span
                        className={
                          retryNotice
                            ? "font-semibold text-amber-600 dark:text-amber-400"
                            : undefined
                        }
                      >
                        {retryNotice
                          ? retryNotice
                          : phase === "enhancing"
                            ? "Enhancing with Gemini · Groq"
                            : `Rendering frames · ${elapsed}s${
                                progress >= 90 ? " · almost there" : ""
                              }`}
                      </span>
                      <button
                        className="flex items-center gap-1 font-semibold text-zinc-500 transition hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
                        onClick={cancel}
                        type="button"
                      >
                        <X className="size-3" strokeWidth={2.2} />
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 flex items-center justify-center gap-1.5 text-[11.5px] text-zinc-500 dark:text-zinc-400">
                    <Sparkles
                      className="size-3.5 text-cyan-500 dark:text-cyan-400"
                      strokeWidth={2}
                    />
                    <span>Free HF GPU · ~4.5s clip · ambient audio · MP4</span>
                  </div>
                )}
              </div>
            </div>
          </form>

          <div className="min-w-0">
            <div className="relative overflow-hidden rounded-[24px] border border-zinc-200/80 bg-white/80 shadow-[0_1px_2px_rgba(16,24,40,0.03),0_24px_60px_-36px_rgba(16,24,40,0.22)] backdrop-blur-xl dark:border-white/[0.08] dark:bg-[#0d0e12]/85 dark:shadow-[0_1px_0_rgba(255,255,255,0.03)_inset,0_28px_70px_-40px_rgba(0,0,0,0.9)]">
              <div className="flex items-center justify-between gap-3 border-b border-zinc-200/70 px-4 py-3 dark:border-white/[0.07] sm:px-5">
                <div className="flex items-center gap-2.5">
                  <div className="flex size-8 items-center justify-center rounded-lg border border-zinc-200/80 bg-zinc-50 text-zinc-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-300">
                    <Film className="size-[15px]" strokeWidth={1.8} />
                  </div>
                  <div>
                    <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-zinc-900 dark:text-zinc-100">
                      Screener
                    </h2>
                    <p className="mt-0.5 text-[11.5px] text-zinc-500 dark:text-zinc-400">
                      {video
                        ? `${displayAspect.label} · ${video.duration.toFixed(1)}s · MP4`
                        : `${displayAspect.label} · ${displayAspect.ratio}`}
                    </p>
                  </div>
                </div>

                {video ? (
                  <button
                    className="flex h-9 items-center gap-1.5 rounded-lg bg-zinc-950 px-3 text-[12px] font-semibold text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
                    disabled={isLoading || isDownloading}
                    onClick={() => void downloadVideo()}
                    type="button"
                  >
                    {isDownloading ? (
                      <Loader2 className="size-3.5 animate-spin" strokeWidth={2} />
                    ) : (
                      <Download className="size-3.5" strokeWidth={2.1} />
                    )}
                    <span className="hidden sm:inline">
                      {isRenderingAudio
                        ? "Rendering with audio…"
                        : "Download MP4"}
                    </span>
                    <span className="sm:hidden">
                      {isRenderingAudio ? "Audio…" : "MP4"}
                    </span>
                  </button>
                ) : null}
              </div>

              <div className="p-4 sm:p-5">
                {isLoading && !video ? (
                  <div
                    aria-label="Generating video"
                    className={cn(
                      "skeleton relative mx-auto flex w-full flex-col items-center justify-center gap-3 overflow-hidden rounded-2xl border border-zinc-200/80 text-zinc-500 dark:border-white/[0.08] dark:text-zinc-400",
                      displayAspect.previewClass,
                    )}
                    role="status"
                  >
                    <span className="flex size-12 items-center justify-center rounded-2xl border border-zinc-200/70 bg-white/60 text-cyan-500 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-cyan-400">
                      <Film className="size-5 animate-pulse" strokeWidth={1.7} />
                    </span>
                    <span className="text-[13px] font-semibold">
                      Rendering your clip
                    </span>
                    <span className="max-w-[280px] text-center text-[11.5px] leading-relaxed">
                      {retryNotice ??
                        "LTX-Video is warming up the free GPU. A 4–5 second clip usually lands in 35–50 seconds."}
                    </span>
                  </div>
                ) : video ? (
                  <div className="space-y-3">
                    <div
                      className={cn(
                        "relative mx-auto w-full overflow-hidden rounded-2xl border border-zinc-200/80 bg-black shadow-[0_20px_50px_-25px_rgba(8,47,73,0.55)] dark:border-white/[0.08]",
                        displayAspect.previewClass,
                      )}
                    >
                      <div className="pointer-events-none absolute left-2.5 top-2.5 z-20 flex flex-wrap gap-1.5">
                        <span className="rounded-md bg-zinc-950/70 px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-white backdrop-blur">
                          AI Video
                        </span>
                        <span className="rounded-md bg-cyan-500/85 px-2 py-0.5 text-[10.5px] font-semibold text-white backdrop-blur">
                          {video.provider === "omnimind-motion"
                            ? "Instant Motion"
                            : "LTX-Video"}
                        </span>
                      </div>

                      <video
                        autoPlay={autoPlay}
                        className="h-full w-full object-contain"
                        controls
                        loop={loop}
                        muted
                        onPause={() => ambientRef.current?.pause()}
                        onPlay={() => {
                          if (audio === "none") return;

                          const engine = getAmbient();

                          if (engine) {
                            engine.setMuted(!soundOn);
                            void engine.play();
                          }
                        }}
                        onSeeked={(event) => {
                          if (event.currentTarget.currentTime < 0.2) {
                            ambientRef.current?.restartLoop();
                          }
                        }}
                        playsInline
                        ref={videoRef}
                        src={video.url}
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <ToggleChip
                        active={autoPlay}
                        icon={Play}
                        label="Autoplay"
                        onClick={() => setAutoPlay((value) => !value)}
                      />
                      <ToggleChip
                        active={loop}
                        icon={Repeat}
                        label="Loop"
                        onClick={() => setLoop((value) => !value)}
                      />
                      <ToggleChip
                        active={soundOn && audio !== "none"}
                        icon={soundOn && audio !== "none" ? Volume2 : VolumeX}
                        label={
                          audio === "none"
                            ? "Silent"
                            : soundOn
                              ? "Sound on"
                              : "Muted"
                        }
                        onClick={() => {
                          const engine = getAmbient();

                          if (engine) void engine.unlock();

                          if (audio === "none") {
                            setAudio("cinematic");
                            setSoundOn(true);
                            return;
                          }

                          setSoundOn((value) => !value);
                        }}
                      />
                      <span className="ml-auto flex items-center gap-1 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                        <Timer className="size-3" strokeWidth={1.9} />
                        {video.duration.toFixed(1)}s
                      </span>
                    </div>

                    <div className="flex items-start gap-2 rounded-xl border border-zinc-200/70 bg-zinc-50/70 px-3 py-2.5 dark:border-white/[0.07] dark:bg-white/[0.025]">
                      <Sparkles
                        className="mt-0.5 size-3.5 shrink-0 text-cyan-500 dark:text-cyan-400"
                        strokeWidth={1.9}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-[12px] leading-relaxed text-zinc-600 dark:text-zinc-300">
                          &ldquo;{video.prompt}&rdquo;
                        </p>
                        <p className="mt-1 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                          {getCameraMovement(video.camera).label} ·{" "}
                          {video.model} · {video.enhancedBy} prompt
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
                      <Clapperboard className="size-5" strokeWidth={1.7} />
                    </span>
                    <p className="mt-3 text-[14px] font-semibold text-zinc-700 dark:text-zinc-200">
                      Your clip will play here
                    </p>
                    <p className="mt-1 max-w-[280px] text-[12px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                      Write a scene, pick a camera move and frame, add an
                      optional soundtrack, then hit Generate AI Video.
                    </p>
                  </div>
                )}
              </div>
            </div>

            <div className="mt-3 flex items-start gap-2 px-1 text-[11.5px] leading-relaxed text-zinc-400 dark:text-zinc-500">
              <Sparkles className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.8} />
              <p>
                LTX-Video runs on a free public Hugging Face Space and the
                soundtrack is synthesized locally in your browser. When the GPU
                queue is full, your Cinema Director Prompt stays ready to copy
                and retry.
              </p>
            </div>
          </div>
        </div>

        <footer className="mt-7 flex flex-col items-center justify-between gap-2 border-t border-zinc-200/60 pt-5 text-[12px] text-zinc-500 sm:flex-row dark:border-white/[0.06] dark:text-zinc-400">
          <p>OmniMind · All-in-One AI Workspace</p>
          <p className="flex items-center gap-1.5">
            Free HF video GPU
            <span className="size-1 rounded-full bg-zinc-300 dark:bg-zinc-700" />
            LTX-Video · 4–5s MP4
          </p>
        </footer>
      </main>
    </div>
  );
}
