/**
 * Re-records a generated video together with a Web Audio stream so the
 * downloaded file keeps its soundtrack. Falls back to `null` whenever the
 * browser cannot capture or mux the tracks, letting callers save the original.
 */

const MIME_CANDIDATES = [
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm",
  "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
  "video/mp4",
];

const CAPTURE_FRAME_RATE = 30;
const VIDEO_BITRATE = 6_000_000;

type CaptureStreamVideo = HTMLVideoElement & {
  captureStream?: (frameRate?: number) => MediaStream;
};

export function pickRecordMimeType(): string | null {
  if (typeof MediaRecorder === "undefined") return null;

  return (
    MIME_CANDIDATES.find((type) => MediaRecorder.isTypeSupported(type)) ?? null
  );
}

export function canRecordVideoWithAudio() {
  const mediaRecorderReady = pickRecordMimeType() !== null;
  const captureReady =
    typeof HTMLVideoElement !== "undefined" &&
    typeof (HTMLVideoElement.prototype as CaptureStreamVideo).captureStream ===
      "function";

  return mediaRecorderReady && captureReady;
}

export function canRecordCanvasVideo() {
  const mediaRecorderReady = pickRecordMimeType() !== null;
  const captureReady =
    typeof HTMLCanvasElement !== "undefined" &&
    typeof HTMLCanvasElement.prototype.captureStream === "function";

  return mediaRecorderReady && captureReady;
}

export type MuxVideoOptions = {
  /** Object URL or same-origin URL of the generated clip. */
  src: string;
  /** Clip length in seconds, used as a safety timeout. */
  duration: number;
  /**
   * Called once the clip is ready and right before recording starts, so the
   * soundtrack begins in sync with the first captured frame.
   */
  prepareAudio: () => Promise<MediaStream | null>;
  onPhase?: (phase: "recording" | "finalizing") => void;
};

function waitForEvent(target: HTMLMediaElement, event: string, timeoutMs: number) {
  return new Promise<void>((resolve, reject) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error(`Timed out waiting for ${event}.`));
    }, timeoutMs);

    function cleanup() {
      if (settled) return;

      settled = true;
      window.clearTimeout(timer);
      target.removeEventListener(event, handleDone);
      target.removeEventListener("error", handleError);
    }

    function handleDone() {
      cleanup();
      resolve();
    }

    function handleError() {
      cleanup();
      reject(new Error("The browser could not load the clip for export."));
    }

    target.addEventListener(event, handleDone, { once: true });
    target.addEventListener("error", handleError, { once: true });
  });
}

function waitForPlaybackEnd(element: HTMLVideoElement, fallbackDuration: number) {
  return new Promise<void>((resolve) => {
    let settled = false;
    const knownDuration = Number.isFinite(element.duration)
      ? element.duration
      : fallbackDuration;
    const timer = window.setTimeout(
      finish,
      Math.max(2_000, knownDuration * 1_000 + 2_000),
    );

    function finish() {
      if (settled) return;

      settled = true;
      window.clearTimeout(timer);
      element.removeEventListener("ended", finish);
      element.removeEventListener("error", finish);
      resolve();
    }

    element.addEventListener("ended", finish, { once: true });
    element.addEventListener("error", finish, { once: true });
  });
}

export async function recordVideoWithAudio({
  src,
  duration,
  prepareAudio,
  onPhase,
}: MuxVideoOptions): Promise<Blob | null> {
  const mimeType = pickRecordMimeType();

  if (!mimeType) return null;

  const element = document.createElement("video") as CaptureStreamVideo;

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

  let videoTrack: MediaStreamTrack | null = null;
  let recorder: MediaRecorder | null = null;

  try {
    await waitForEvent(element, "loadeddata", 15_000);

    const audioStream = await prepareAudio();

    if (!audioStream || audioStream.getAudioTracks().length === 0) return null;

    const capture = element.captureStream?.(CAPTURE_FRAME_RATE);

    videoTrack = capture?.getVideoTracks()[0] ?? null;

    if (!videoTrack) return null;

    const stream = new MediaStream([
      videoTrack,
      ...audioStream.getAudioTracks(),
    ]);

    recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: VIDEO_BITRATE,
    });

    const chunks: Blob[] = [];

    recorder.addEventListener("dataavailable", (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    });

    const stopped = new Promise<void>((resolve) => {
      recorder?.addEventListener("stop", () => resolve(), { once: true });
    });

    element.currentTime = 0;
    recorder.start(250);

    try {
      await element.play();
    } catch {
      return null;
    }

    onPhase?.("recording");
    await waitForPlaybackEnd(element, duration);
    onPhase?.("finalizing");

    if (recorder.state !== "inactive") recorder.stop();
    await stopped;

    if (chunks.length === 0) return null;

    return new Blob(chunks, { type: recorder.mimeType || mimeType });
  } catch {
    return null;
  } finally {
    if (recorder && recorder.state !== "inactive") {
      try {
        recorder.stop();
      } catch {
        // Recorder already stopping.
      }
    }

    videoTrack?.stop();
    element.pause();
    element.removeAttribute("src");
    element.load();
    element.remove();
  }
}

export type CanvasMotionOptions = {
  /** Output frame size in pixels. */
  width: number;
  height: number;
  /** Motion length in seconds. */
  duration: number;
  /**
   * Paints one animation frame. `progress` runs from 0 to 1 across the clip.
   */
  draw: (progress: number, canvas: HTMLCanvasElement) => void;
  /**
   * Called right before recording starts so the soundtrack begins in sync with
   * the first captured frame. Return `null` to render a silent clip.
   */
  prepareAudio: () => Promise<MediaStream | null>;
  onProgress?: (progress: number) => void;
  signal?: AbortSignal;
};

/**
 * Records a Ken Burns style canvas animation together with an optional Web
 * Audio stream. Unlike `recordVideoWithAudio`, the soundtrack is baked into the
 * returned file, so callers can hand it straight to the download button.
 */
export async function recordCanvasWithAudio({
  width,
  height,
  duration,
  draw,
  prepareAudio,
  onProgress,
  signal,
}: CanvasMotionOptions): Promise<{ blob: Blob; hasAudio: boolean } | null> {
  const mimeType = pickRecordMimeType();

  if (!mimeType) return null;

  const canvas = document.createElement("canvas");

  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d");

  if (!context) return null;

  let recorder: MediaRecorder | null = null;
  let audioStream: MediaStream | null = null;
  let canvasStream: MediaStream | null = null;

  try {
    draw(0, canvas);

    audioStream = await prepareAudio();

    const hasAudio = Boolean(
      audioStream && audioStream.getAudioTracks().length > 0,
    );

    canvasStream = canvas.captureStream(CAPTURE_FRAME_RATE);

    const tracks = [
      ...canvasStream.getVideoTracks(),
      ...(hasAudio ? audioStream?.getAudioTracks() ?? [] : []),
    ];

    recorder = new MediaRecorder(new MediaStream(tracks), {
      mimeType,
      videoBitsPerSecond: VIDEO_BITRATE,
    });

    const chunks: Blob[] = [];

    recorder.addEventListener("dataavailable", (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    });

    const stopped = new Promise<void>((resolve) => {
      recorder?.addEventListener("stop", () => resolve(), { once: true });
    });

    recorder.start(250);

    const startedAt = performance.now();
    const frameDelay = Math.round(1000 / CAPTURE_FRAME_RATE);

    await new Promise<void>((resolve) => {
      let done = false;
      let frameTimer = 0;
      let safetyTimer = 0;

      function finish() {
        if (done) return;

        done = true;
        window.clearTimeout(frameTimer);
        window.clearTimeout(safetyTimer);
        signal?.removeEventListener("abort", finish);
        resolve();
      }

      function step() {
        if (done) return;

        const progress = Math.min(
          1,
          (performance.now() - startedAt) / (duration * 1000),
        );

        draw(progress, canvas);
        onProgress?.(progress);

        if (progress >= 1 || signal?.aborted) {
          finish();
          return;
        }

        frameTimer = window.setTimeout(step, frameDelay);
      }

      // Draw with timers rather than requestAnimationFrame so capture still
      // finishes when the tab is backgrounded or animation frames are paused.
      safetyTimer = window.setTimeout(finish, duration * 1000 + 3000);
      signal?.addEventListener("abort", finish, { once: true });
      step();
    });

    if (recorder.state !== "inactive") recorder.stop();
    await stopped;

    if (signal?.aborted || chunks.length === 0) return null;

    return {
      blob: new Blob(chunks, { type: recorder.mimeType || mimeType }),
      hasAudio,
    };
  } catch {
    return null;
  } finally {
    if (recorder && recorder.state !== "inactive") {
      try {
        recorder.stop();
      } catch {
        // Recorder already stopping.
      }
    }

    canvasStream?.getTracks().forEach((track) => track.stop());
  }
}
