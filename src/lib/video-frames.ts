"use client";

/**
 * Browser-only video helpers. Raw clips never leave the device: we decode them
 * with an offscreen `<video>`, paint evenly spaced keyframes onto a `<canvas>`,
 * and send only compressed JPEG frames to the API.
 */

export type ExtractedFrame = {
  /** `data:image/jpeg;base64,...` */
  dataUrl: string;
  /** Seconds into the source clip. */
  time: number;
};

export type VideoFrameExtraction = {
  frames: ExtractedFrame[];
  duration: number;
  width: number;
  height: number;
};

export type VideoKeyFrame = {
  dataUrl: string;
  duration: number;
  width: number;
  height: number;
};

const LOAD_TIMEOUT_MS = 20_000;
const SEEK_TIMEOUT_MS = 8_000;
const DEFAULT_MAX_EDGE = 768;
const JPEG_QUALITY = 0.72;

function waitForMediaEvent(
  element: HTMLVideoElement,
  event: "loadeddata" | "seeked" | "durationchange",
  timeoutMs: number,
) {
  return new Promise<void>((resolve, reject) => {
    let done = false;
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error("The video took too long to read."));
    }, timeoutMs);

    function cleanup() {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      element.removeEventListener(event, handleDone);
      element.removeEventListener("error", handleError);
    }

    function handleDone() {
      cleanup();
      resolve();
    }

    function handleError() {
      cleanup();
      reject(
        new Error(
          "This video format could not be decoded in your browser. Try MP4 (H.264) or WEBM.",
        ),
      );
    }

    element.addEventListener(event, handleDone, { once: true });
    element.addEventListener("error", handleError, { once: true });
  });
}

async function resolveDuration(element: HTMLVideoElement) {
  if (Number.isFinite(element.duration) && element.duration > 0) {
    return element.duration;
  }

  // Some MP4s report Infinity until the moov atom is parsed a moment later.
  await waitForMediaEvent(element, "durationchange", 4_000).catch(() => null);

  return Number.isFinite(element.duration) && element.duration > 0
    ? element.duration
    : 0;
}

function frameSize(width: number, height: number, maxEdge: number) {
  const longest = Math.max(width, height);

  if (!longest || longest <= maxEdge) return { width, height };

  const scale = maxEdge / longest;

  return {
    width: Math.max(2, Math.round(width * scale)),
    height: Math.max(2, Math.round(height * scale)),
  };
}

function paintFrame(
  element: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  maxEdge: number,
) {
  const sourceWidth = element.videoWidth;
  const sourceHeight = element.videoHeight;

  if (!sourceWidth || !sourceHeight) {
    throw new Error("This video has no readable picture track.");
  }

  const size = frameSize(sourceWidth, sourceHeight, maxEdge);

  if (canvas.width !== size.width) canvas.width = size.width;
  if (canvas.height !== size.height) canvas.height = size.height;

  const context = canvas.getContext("2d");

  if (!context) throw new Error("Your browser could not prepare the video frames.");

  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(element, 0, 0, size.width, size.height);

  return canvas.toDataURL("image/jpeg", JPEG_QUALITY);
}

async function seek(element: HTMLVideoElement, time: number) {
  const target = Math.min(
    Math.max(0, time),
    Math.max(0, (Number.isFinite(element.duration) ? element.duration : time) - 0.05),
  );

  if (Math.abs(element.currentTime - target) < 0.01 && element.readyState >= 2) {
    return;
  }

  element.currentTime = target;
  await waitForMediaEvent(element, "seeked", SEEK_TIMEOUT_MS);
}

function createHiddenVideo(src: string) {
  const element = document.createElement("video");

  element.muted = true;
  element.playsInline = true;
  element.preload = "auto";
  element.src = src;
  element.style.position = "fixed";
  element.style.left = "-9999px";
  element.style.top = "0";
  element.style.width = "1px";
  element.style.height = "1px";
  element.style.opacity = "0";
  element.style.pointerEvents = "none";
  document.body.appendChild(element);

  return element;
}

function disposeVideo(element: HTMLVideoElement) {
  element.pause();
  element.removeAttribute("src");
  element.load();
  element.remove();
}

export async function extractVideoFrames(
  file: File,
  options: { count?: number; maxEdge?: number } = {},
): Promise<VideoFrameExtraction> {
  if (typeof document === "undefined") {
    throw new Error("Video analysis only runs in the browser.");
  }

  const count = Math.min(6, Math.max(4, Math.round(options.count ?? 5)));
  const maxEdge = options.maxEdge ?? DEFAULT_MAX_EDGE;
  const objectUrl = URL.createObjectURL(file);
  const element = createHiddenVideo(objectUrl);

  try {
    await waitForMediaEvent(element, "loadeddata", LOAD_TIMEOUT_MS);

    const duration = await resolveDuration(element);

    if (!duration) {
      throw new Error("This video has no readable duration.");
    }

    const canvas = document.createElement("canvas");
    const frames: ExtractedFrame[] = [];

    for (let index = 0; index < count; index += 1) {
      // Spread samples between 5% and 95% so black intros/outros are skipped.
      const ratio = 0.05 + (0.9 * index) / Math.max(1, count - 1);
      const time = Math.min(duration * ratio, Math.max(0, duration - 0.1));
      let dataUrl = "";

      try {
        await seek(element, time);
        dataUrl = paintFrame(element, canvas, maxEdge);
      } catch {
        // Skip an unreadable frame rather than failing the whole upload.
      }

      if (dataUrl) frames.push({ dataUrl, time });
    }

    if (frames.length < 3) {
      throw new Error(
        "Could not read enough frames from this video. Try a standard MP4 (H.264) or WEBM file.",
      );
    }

    return {
      frames,
      duration,
      width: element.videoWidth,
      height: element.videoHeight,
    };
  } finally {
    disposeVideo(element);
    URL.revokeObjectURL(objectUrl);
  }
}

export async function extractVideoKeyFrame(
  file: File,
  options: { at?: number; maxEdge?: number } = {},
): Promise<VideoKeyFrame> {  if (typeof document === "undefined") {
    throw new Error("Video analysis only runs in the browser.");
  }

  const maxEdge = options.maxEdge ?? 1024;
  const objectUrl = URL.createObjectURL(file);
  const element = createHiddenVideo(objectUrl);

  try {
    await waitForMediaEvent(element, "loadeddata", LOAD_TIMEOUT_MS);

    const duration = await resolveDuration(element);
    const ratio =
      typeof options.at === "number" && Number.isFinite(options.at)
        ? Math.min(0.95, Math.max(0, options.at))
        : 0.25;
    const canvas = document.createElement("canvas");

    await seek(element, duration > 0 ? duration * ratio : 0);

    return {
      dataUrl: paintFrame(element, canvas, maxEdge),
      duration,
      width: element.videoWidth,
      height: element.videoHeight,
    };
  } finally {
    disposeVideo(element);
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Downsizes a still image to a compact JPEG data URL so Gemini Vision can read
 * the reference without sending the full-resolution upload.
 */
export async function downscaleImageFile(
  file: File,
  options: { maxEdge?: number; quality?: number } = {},
): Promise<string> {
  if (typeof document === "undefined") {
    throw new Error("Image analysis only runs in the browser.");
  }

  const maxEdge = options.maxEdge ?? 1024;
  const quality = options.quality ?? 0.75;
  const objectUrl = URL.createObjectURL(file);

  try {
    const image = new Image();

    image.decoding = "async";

    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () =>
        reject(
          new Error(
            "This image could not be read. Try a PNG, JPG, or WEBP file.",
          ),
        );
      image.src = objectUrl;
    });

    if (!image.naturalWidth || !image.naturalHeight) {
      throw new Error("This image has no readable picture.");
    }

    const size = frameSize(image.naturalWidth, image.naturalHeight, maxEdge);
    const canvas = document.createElement("canvas");

    canvas.width = size.width;
    canvas.height = size.height;

    const context = canvas.getContext("2d");

    if (!context) {
      throw new Error("Your browser could not prepare this image.");
    }

    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, size.width, size.height);

    return canvas.toDataURL("image/jpeg", quality);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
