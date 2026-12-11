"use client";

import { useEffect, useRef, useState } from "react";
import {
  AudioLines,
  BadgeCheck,
  Crown,
  Download,
  KeyRound,
  Loader2,
  Mic,
  MicOff,
  Pause,
  Play,
  ShieldCheck,
  Sparkles,
  Square,
  TriangleAlert,
  Upload,
  WandSparkles,
  X,
} from "lucide-react";
import { cn } from "@/lib/cn";
import {
  canUseFree,
  consumeUsage,
  usageLimitMessage,
  useDailyUsage,
} from "@/lib/usage";
import { userKeyHeaders } from "@/lib/user-keys";
import {
  DEFAULT_VOICE_SPEED,
  MAX_CLONE_TEXT,
  MAX_RECORDING_SECONDS,
  MAX_VOICE_REFERENCE_BYTES,
  MAX_VOICE_SPEED,
  MAX_VOICE_TEXT,
  MIN_VOICE_SPEED,
  referenceExtension,
  resolveReferenceMime,
  VOICE_ACCEPT,
  VOICE_PRESETS,
  type VoicePresetId,
} from "@/lib/voice";

const EXAMPLE_SCRIPTS = [
  "Welcome back to the channel. Today we're breaking down the one habit that quietly changes everything.",
  "In a world of endless noise, the clearest voice wins. Here's how to find yours.",
  "Introducing OmniMind — one workspace for chat, images, video, and voice.",
];

const BAR_COUNT = 56;

type VoiceTab = "preset" | "clone";

type ReferenceClip = {
  dataUrl: string;
  name: string;
  mimeType: string;
  size: number;
  source: "upload" | "record";
};

type GeneratedVoice = {
  url: string;
  blob: Blob;
  mode: VoiceTab;
  label: string;
  provider: string;
  model: string;
  text: string;
  bars: number[];
};

function readAsDataUrl(file: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("That file could not be read."));
    reader.readAsDataURL(file);
  });
}

function formatSize(bytes: number) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0:00";

  const total = Math.floor(seconds);
  const minutes = Math.floor(total / 60);
  const rest = String(total % 60).padStart(2, "0");

  return `${minutes}:${rest}`;
}

function fallbackBars() {
  return Array.from({ length: BAR_COUNT }, (_, index) => {
    const wave =
      Math.sin(index * 0.55) * 0.32 +
      Math.sin(index * 1.27 + 1.1) * 0.26 +
      Math.sin(index * 0.18 + 0.4) * 0.24;

    return Math.min(1, Math.max(0.14, 0.46 + wave));
  });
}

async function buildWaveform(blob: Blob) {
  try {
    const Ctor =
      window.AudioContext ??
      (
        window as unknown as {
          webkitAudioContext?: typeof AudioContext;
        }
      ).webkitAudioContext;

    if (!Ctor) return { bars: fallbackBars(), duration: 0 };

    const context = new Ctor();
    const buffer = await context.decodeAudioData(await blob.arrayBuffer());
    const channel = buffer.getChannelData(0);
    const block = Math.max(1, Math.floor(channel.length / BAR_COUNT));
    const values: number[] = [];

    for (let index = 0; index < BAR_COUNT; index += 1) {
      const start = index * block;
      let sum = 0;

      for (let cursor = 0; cursor < block; cursor += 1) {
        const sample = channel[start + cursor] ?? 0;

        sum += sample * sample;
      }

      values.push(Math.sqrt(sum / block));
    }

    await context.close();

    const peak = Math.max(...values, 0.0001);

    return {
      duration: Number.isFinite(buffer.duration) ? buffer.duration : 0,
      bars: values.map((value) =>
        Math.min(1, Math.max(0.1, Math.pow(value / peak, 0.62))),
      ),
    };
  } catch {
    return { bars: fallbackBars(), duration: 0 };
  }
}

function pickRecorderMime() {
  if (typeof MediaRecorder === "undefined") return "";

  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];

  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) ?? "";
}

function providerLabel(provider: string) {
  if (provider === "kokoro") return "Kokoro-82M · Hugging Face";
  if (provider === "edge-tts") return "Edge Neural · Hugging Face";
  if (provider === "chatterbox") return "Chatterbox · Hugging Face";

  return provider;
}

function audioExtension(blob: Blob) {
  const type = blob.type.toLowerCase();

  if (type.includes("wav")) return "wav";
  if (type.includes("mpeg") || type.includes("mp3")) return "mp3";
  if (type.includes("ogg")) return "ogg";
  if (type.includes("mp4") || type.includes("m4a") || type.includes("aac")) {
    return "m4a";
  }
  if (type.includes("flac")) return "flac";
  if (type.includes("webm")) return "webm";

  return "wav";
}

function VoicePlayer({
  voice,
  onDownload,
  isDownloading,
}: {
  voice: GeneratedVoice;
  onDownload: () => void;
  isDownloading: boolean;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);

  const progress = duration > 0 ? Math.min(1, current / duration) : 0;
  const activeBars = Math.round(progress * voice.bars.length);

  function toggle() {
    const audio = audioRef.current;

    if (!audio) return;

    if (audio.paused) {
      void audio.play().catch(() => undefined);
    } else {
      audio.pause();
    }
  }

  function seek(value: number) {
    const audio = audioRef.current;

    if (!audio || !Number.isFinite(value)) return;

    audio.currentTime = Math.min(Math.max(0, value), duration || value);
    setCurrent(audio.currentTime);
  }

  return (
    <div className="space-y-3">
      <audio
        className="hidden"
        onDurationChange={(event) => {
          const next = event.currentTarget.duration;

          if (Number.isFinite(next) && next > 0) setDuration(next);
        }}
        onEnded={() => {
          setPlaying(false);
          setCurrent(0);
        }}
        onLoadedMetadata={(event) => {
          const next = event.currentTarget.duration;

          if (Number.isFinite(next) && next > 0) setDuration(next);
        }}
        onPause={() => setPlaying(false)}
        onPlay={() => setPlaying(true)}
        onTimeUpdate={(event) => setCurrent(event.currentTarget.currentTime)}
        preload="metadata"
        ref={audioRef}
        src={voice.url}
      />

      <div className="relative overflow-hidden rounded-2xl border border-emerald-200/70 bg-gradient-to-br from-emerald-50/90 via-white to-teal-50/60 p-4 dark:border-emerald-400/20 dark:from-emerald-400/[0.08] dark:via-white/[0.02] dark:to-teal-400/[0.05]">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/50 to-transparent dark:via-emerald-400/30" />

        <div className="flex items-center gap-4">
          <button
            aria-label={playing ? "Pause voiceover" : "Play voiceover"}
            className="group relative flex size-14 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-[0_10px_24px_-10px_rgba(5,150,105,0.7)] transition duration-200 hover:scale-105 hover:shadow-[0_14px_30px_-12px_rgba(5,150,105,0.8)] active:scale-95"
            onClick={toggle}
            type="button"
          >
            <span className="absolute inset-0 rounded-full bg-white/20 opacity-0 transition group-hover:opacity-100" />
            {playing ? (
              <Pause className="size-5" fill="currentColor" strokeWidth={1.5} />
            ) : (
              <Play
                className="ml-0.5 size-5"
                fill="currentColor"
                strokeWidth={1.5}
              />
            )}
          </button>

          <div className="min-w-0 flex-1">
            <div className="relative flex h-14 items-center gap-[2px]">
              {voice.bars.map((bar, index) => (
                <span
                  className={cn(
                    "flex-1 rounded-full transition-colors duration-150",
                    index < activeBars
                      ? "bg-gradient-to-t from-emerald-500 to-teal-400"
                      : "bg-zinc-300/80 dark:bg-white/15",
                  )}
                  key={index}
                  style={{ height: `${Math.round(bar * 100)}%` }}
                />
              ))}

              <input
                aria-label="Seek voiceover"
                className="absolute inset-0 size-full cursor-pointer opacity-0"
                max={duration || 0}
                min={0}
                onChange={(event) => seek(Number(event.target.value))}
                step={0.01}
                type="range"
                value={Math.min(current, duration || 0)}
              />
            </div>

            <div className="mt-1 flex items-center justify-between font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
              <span>{formatTime(current)}</span>
              <span>{formatTime(duration)}</span>
            </div>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-emerald-200/60 pt-3 dark:border-emerald-400/15">
          <div className="flex min-w-0 items-center gap-1.5">
            <BadgeCheck
              className="size-3.5 shrink-0 text-emerald-500 dark:text-emerald-400"
              strokeWidth={2.1}
            />
            <span className="truncate text-[12px] font-semibold text-zinc-800 dark:text-zinc-100">
              {voice.label}
            </span>
            <span className="hidden truncate text-[11.5px] text-zinc-500 sm:inline dark:text-zinc-400">
              · {providerLabel(voice.provider)}
            </span>
          </div>
          <button
            className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-zinc-950 px-2.5 text-[11.5px] font-semibold text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
            disabled={isDownloading}
            onClick={onDownload}
            type="button"
          >
            {isDownloading ? (
              <Loader2 className="size-3.5 animate-spin" strokeWidth={2} />
            ) : (
              <Download className="size-3.5" strokeWidth={2.1} />
            )}
            Download Audio
          </button>
        </div>
      </div>

      <div className="flex items-start gap-2 rounded-xl border border-zinc-200/70 bg-zinc-50/70 px-3 py-2.5 dark:border-white/[0.07] dark:bg-white/[0.025]">
        <Sparkles
          className="mt-0.5 size-3.5 shrink-0 text-emerald-500 dark:text-emerald-400"
          strokeWidth={1.9}
        />
        <div className="min-w-0 flex-1">
          <p className="line-clamp-3 text-[12px] leading-relaxed text-zinc-600 dark:text-zinc-300">
            &ldquo;{voice.text}&rdquo;
          </p>
          <p className="mt-1 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
            {voice.model} · {audioExtension(voice.blob).toUpperCase()}
          </p>
        </div>
      </div>
    </div>
  );
}

export function VoiceStudio({
  onOpenSettings,
  onOpenPricing,
}: {
  onOpenSettings: () => void;
  onOpenPricing: () => void;
}) {
  const usage = useDailyUsage();
  const voiceLimitReached = !usage.unlimited && usage.remaining.voice <= 0;
  const [tab, setTab] = useState<VoiceTab>("preset");
  const [preset, setPreset] = useState<VoicePresetId>("aria");
  const [speed, setSpeed] = useState(DEFAULT_VOICE_SPEED);
  const [presetText, setPresetText] = useState("");
  const [cloneText, setCloneText] = useState("");
  const [reference, setReference] = useState<ReferenceClip | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [voice, setVoice] = useState<GeneratedVoice | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!voice) return;

    return () => URL.revokeObjectURL(voice.url);
  }, [voice]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);

      const recorder = recorderRef.current;

      if (recorder && recorder.state !== "inactive") recorder.stop();

      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  const text = tab === "preset" ? presetText : cloneText;
  const activePreset =
    VOICE_PRESETS.find((option) => option.id === preset) ?? VOICE_PRESETS[0];

  function clearTimer() {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }

  function stopRecorder() {
    clearTimer();

    const recorder = recorderRef.current;

    recorderRef.current = null;

    if (recorder && recorder.state !== "inactive") {
      recorder.stop();
      return;
    }

    setIsRecording(false);
  }

  async function saveReference(
    blob: Blob,
    name: string,
    source: "upload" | "record",
  ) {
    if (blob.size > MAX_VOICE_REFERENCE_BYTES) {
      setError("That clip is over 8 MB. Trim it down and try again.");
      return;
    }

    const mimeType = resolveReferenceMime(
      name,
      blob.type.split(";")[0].trim(),
    );

    if (!mimeType) {
      setError("Choose an audio file (WAV, MP3, M4A, OGG, or WebM).");
      return;
    }

    try {
      const typed = new Blob([blob], { type: mimeType });
      const dataUrl = await readAsDataUrl(typed);

      setReference({
        dataUrl,
        name,
        mimeType,
        size: blob.size,
        source,
      });
      setError(null);
    } catch {
      setError("That clip could not be read. Try another file.");
    }
  }

  async function handleFiles(files: FileList | null) {
    const file = files?.[0];

    if (!file) return;

    await saveReference(file, file.name, "upload");

    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function removeReference() {
    setReference(null);
    setError(null);

    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function startRecording() {
    setError(null);

    if (isRecording) return;

    if (
      typeof MediaRecorder === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setError("This browser cannot record audio. Upload a clip instead.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      const mimeType = pickRecorderMime();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      streamRef.current = stream;
      recorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        recorderRef.current = null;
        clearTimer();
        setIsRecording(false);

        const type = (recorder.mimeType || mimeType || "audio/webm").split(
          ";",
        )[0];
        const blob = new Blob(chunksRef.current, { type });

        if (blob.size < 512) {
          setError("That recording was too short. Try again.");
          return;
        }

        void saveReference(
          blob,
          `recording.${referenceExtension(type)}`,
          "record",
        );
      };

      setElapsed(0);
      setIsRecording(true);
      recorder.start();

      const startedAt = Date.now();

      timerRef.current = window.setInterval(() => {
        const seconds = Math.min(
          MAX_RECORDING_SECONDS,
          Math.floor((Date.now() - startedAt) / 1000),
        );

        setElapsed(seconds);

        if (seconds >= MAX_RECORDING_SECONDS) stopRecorder();
      }, 200);
    } catch {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      setIsRecording(false);
      setError(
        "Microphone access was blocked. Allow it in your browser, or upload a clip instead.",
      );
    }
  }

  async function generate() {
    const trimmed = text.trim();

    if (!trimmed) {
      setError(
        tab === "preset"
          ? "Write the voiceover script, then generate."
          : "Write the script you want your cloned voice to speak.",
      );
      return;
    }

    if (tab === "clone" && !reference) {
      setError("Add a reference clip — upload audio or record 10 seconds.");
      return;
    }

    if (!canUseFree("voice")) {
      setError(usageLimitMessage("voice"));
      return;
    }

    abortRef.current?.abort();

    const controller = new AbortController();

    abortRef.current = controller;

    setError(null);
    setIsLoading(true);

    try {
      const response = await fetch("/api/voice", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...userKeyHeaders() },
        body: JSON.stringify({
          mode: tab,
          text: trimmed,
          preset,
          speed,
          reference:
            tab === "clone" && reference
              ? {
                  name: reference.name,
                  mimeType: reference.mimeType,
                  dataUrl: reference.dataUrl,
                }
              : undefined,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        let message = "Voice generation failed. Please try again.";

        try {
          const payload: unknown = await response.json();

          if (payload && typeof payload === "object") {
            const candidate = payload as { error?: unknown; code?: unknown };

            if (typeof candidate.error === "string") message = candidate.error;
          }
        } catch {
          // Keep the default message.
        }

        throw new Error(message);
      }

      consumeUsage("voice");

      const blob = await response.blob();

      if (!blob.type.startsWith("audio/")) {
        throw new Error("The voice provider returned an unexpected response.");
      }

      const waveform = await buildWaveform(blob);

      setVoice({
        url: URL.createObjectURL(blob),
        blob,
        mode: tab,
        label:
          tab === "clone"
            ? "Your cloned voice"
            : `${activePreset.name} · ${activePreset.tagline}`,
        provider:
          response.headers.get("X-OmniMind-Voice-Provider") || "kokoro",
        model: response.headers.get("X-OmniMind-Voice-Model") || "Kokoro-82M",
        text: trimmed,
        bars: waveform.bars,
      });
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === "AbortError") return;

      setError(
        cause instanceof Error
          ? cause.message
          : "Voice generation failed. Please try again.",
      );
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setIsLoading(false);
      }
    }
  }

  function cancel() {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsLoading(false);
  }

  async function downloadVoice() {
    if (!voice || isDownloading) return;

    setIsDownloading(true);

    try {
      const slug =
        voice.text
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "")
          .slice(0, 48) || "voice";
      const objectUrl = URL.createObjectURL(voice.blob);
      const anchor = document.createElement("a");

      anchor.href = objectUrl;
      anchor.download = `omnimind-voice-${slug}.${audioExtension(voice.blob)}`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    } finally {
      setIsDownloading(false);
    }
  }

  function switchTab(next: VoiceTab) {
    if (next === tab) return;

    setTab(next);
    setError(null);
  }

  return (
    <div className="relative min-h-full overflow-x-clip bg-[#f7f7f4] text-zinc-950 transition-colors duration-300 dark:bg-[#08090b] dark:text-zinc-50">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div className="canvas-grid absolute inset-0 opacity-70 dark:opacity-40" />
        <div className="absolute -top-[260px] left-1/2 h-[620px] w-[960px] -translate-x-1/2 rounded-full bg-emerald-400/[0.09] blur-[120px] dark:bg-emerald-500/[0.06]" />
        <div className="absolute -right-[180px] top-1/3 h-[420px] w-[420px] rounded-full bg-teal-300/[0.08] blur-[100px] dark:bg-teal-500/[0.04]" />
        <div className="absolute -left-[220px] top-[55%] h-[360px] w-[360px] rounded-full bg-lime-300/[0.05] blur-[100px] dark:bg-lime-500/[0.03]" />
      </div>

      <header className="sticky top-0 z-40 border-b border-zinc-200/60 bg-[#f7f7f4]/80 backdrop-blur-xl transition-colors duration-300 dark:border-white/[0.06] dark:bg-[#08090b]/80">
        <div className="mx-auto flex h-[68px] max-w-[1440px] items-center justify-between gap-3 px-5 2xl:px-8">
          <div className="flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-lg border border-emerald-200/70 bg-emerald-50 text-emerald-600 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-300">
              <AudioLines className="size-4" strokeWidth={1.9} />
            </span>
            <div>
              <p className="text-[14.5px] font-semibold tracking-[-0.02em] text-zinc-950 dark:text-white">
                Voice Studio
              </p>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Realistic AI voices · Instant voice cloning
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-full border border-zinc-200/70 bg-white/60 px-2.5 py-1.5 text-[12px] font-medium text-zinc-600 shadow-sm backdrop-blur sm:flex dark:border-white/[0.07] dark:bg-white/[0.03] dark:text-zinc-300">
              <ShieldCheck
                className="size-3.5 text-emerald-500 dark:text-emerald-400"
                strokeWidth={2}
              />
              Kokoro · Chatterbox · Free GPU
            </span>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-[1440px] px-5 pb-10 2xl:px-8">
        <section className="mx-auto max-w-2xl pb-8 pt-8 text-center sm:pb-10 sm:pt-10">
          <div className="animate-fade-up inline-flex items-center gap-1.5 rounded-full border border-zinc-200/80 bg-white/70 px-3 py-1.5 text-[12px] font-semibold uppercase tracking-[0.11em] text-zinc-600 shadow-sm backdrop-blur dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-300">
            <span className="size-1.5 rounded-full bg-gradient-to-r from-emerald-500 to-teal-500" />
            Pro Voice · Studio quality
          </div>

          <h1 className="animate-fade-up animation-delay-100 mt-5 text-balance text-[38px] font-semibold leading-[1.04] tracking-[-0.055em] text-zinc-950 sm:text-[50px] dark:text-white">
            Type it.
            <span className="mt-1 block bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-500 bg-clip-text text-transparent dark:from-emerald-400 dark:via-teal-400 dark:to-cyan-400">
              Hear it speak.
            </span>
          </h1>

          <p className="animate-fade-up animation-delay-200 mx-auto mt-4 max-w-xl text-balance text-[15px] leading-relaxed text-zinc-600 sm:text-[16px] dark:text-zinc-300">
            Pick a studio voice for your script, or clone any voice from a short
            sample. Realistic neural TTS on a free Hugging Face GPU, with a
            one-click audio download.
          </p>
        </section>

        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,430px)_minmax(0,1fr)] xl:grid-cols-[minmax(0,450px)_minmax(0,1fr)] xl:gap-6">
          <form
            className="relative overflow-visible rounded-[24px] border border-zinc-200/80 bg-white/80 shadow-[0_1px_2px_rgba(16,24,40,0.03),0_24px_60px_-36px_rgba(16,24,40,0.22)] backdrop-blur-xl lg:sticky lg:top-6 dark:border-white/[0.08] dark:bg-[#0d0e12]/85 dark:shadow-[0_1px_0_rgba(255,255,255,0.03)_inset,0_28px_70px_-40px_rgba(0,0,0,0.9)]"
            onSubmit={(event) => {
              event.preventDefault();
              void generate();
            }}
          >
            <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/50 to-transparent dark:via-emerald-400/25" />

            <div className="flex items-center justify-between border-b border-zinc-200/70 px-5 py-4 dark:border-white/[0.07]">
              <div className="flex items-center gap-2.5">
                <div className="flex size-8 items-center justify-center rounded-lg border border-zinc-200/80 bg-zinc-50 text-zinc-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-300">
                  <WandSparkles className="size-[15px]" strokeWidth={1.8} />
                </div>
                <div>
                  <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-zinc-900 dark:text-zinc-100">
                    Create your voice
                  </h2>
                  <p className="mt-0.5 text-[13px] text-zinc-500 dark:text-zinc-400">
                    {tab === "preset"
                      ? "Preset voice, your script"
                      : "Your sample, your script"}
                  </p>
                </div>
              </div>
              <span className="font-mono text-[12px] font-medium uppercase tracking-[0.14em] text-zinc-400 dark:text-zinc-500">
                {tab === "preset" ? "Step 01" : "Step 01"}
              </span>
            </div>

            <div className="p-5">
              <div
                aria-label="Voice mode"
                className="grid grid-cols-2 gap-1 rounded-xl border border-zinc-200/80 bg-zinc-100/70 p-1 dark:border-white/[0.08] dark:bg-white/[0.04]"
                role="tablist"
              >
                {(
                  [
                    {
                      id: "preset" as const,
                      label: "AI Voiceover",
                      icon: AudioLines,
                    },
                    {
                      id: "clone" as const,
                      label: "Voice Cloning",
                      icon: Mic,
                    },
                  ]
                ).map((option) => {
                  const Icon = option.icon;
                  const selected = tab === option.id;

                  return (
                    <button
                      aria-selected={selected}
                      className={cn(
                        "flex h-9 items-center justify-center gap-1.5 rounded-lg text-[12.5px] font-semibold transition",
                        selected
                          ? "bg-white text-zinc-900 shadow-sm dark:bg-white/[0.12] dark:text-white"
                          : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white",
                      )}
                      key={option.id}
                      onClick={() => switchTab(option.id)}
                      role="tab"
                      type="button"
                    >
                      <Icon className="size-3.5" strokeWidth={2} />
                      {option.label}
                    </button>
                  );
                })}
              </div>

              <div className="mt-5 space-y-5">
                {tab === "preset" ? (
                  <>
                    <div>
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-[14px] font-semibold tracking-[-0.01em] text-zinc-700 dark:text-zinc-200">
                          Voice preset
                        </span>
                        <span className="hidden items-center gap-1 text-[12.5px] text-zinc-500 sm:flex dark:text-zinc-400">
                          <AudioLines className="size-3.5" strokeWidth={1.8} />
                          Pick a personality
                        </span>
                      </div>

                      <div
                        aria-label="Choose a voice preset"
                        className="grid grid-cols-2 gap-2.5"
                        role="group"
                      >
                        {VOICE_PRESETS.map((option) => {
                          const selected = option.id === preset;

                          return (
                            <button
                              aria-pressed={selected}
                              className={cn(
                                "group relative overflow-hidden rounded-xl border p-3 text-left transition duration-200",
                                selected
                                  ? "border-emerald-400/80 bg-emerald-50/70 shadow-[0_0_0_3px_rgba(16,185,129,0.09)] dark:border-emerald-400/50 dark:bg-emerald-400/[0.08] dark:shadow-[0_0_0_3px_rgba(52,211,153,0.06)]"
                                  : "border-zinc-200/90 bg-white hover:border-zinc-300 hover:bg-zinc-50/70 dark:border-white/[0.08] dark:bg-white/[0.02] dark:hover:border-white/[0.14] dark:hover:bg-white/[0.04]",
                              )}
                              key={option.id}
                              onClick={() => {
                                setPreset(option.id);
                                setError(null);
                              }}
                              type="button"
                            >
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={cn(
                                    "flex size-5 items-center justify-center rounded-md border",
                                    selected
                                      ? "border-emerald-200/80 bg-white text-emerald-600 dark:border-emerald-400/30 dark:bg-white/[0.06] dark:text-emerald-300"
                                      : "border-zinc-200/80 bg-zinc-50 text-zinc-400 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-500",
                                  )}
                                >
                                  <AudioLines
                                    className="size-3"
                                    strokeWidth={2.1}
                                  />
                                </span>
                                <span className="truncate text-[13px] font-semibold text-zinc-800 dark:text-zinc-100">
                                  {option.name}
                                </span>
                              </div>
                              <span className="mt-1.5 block truncate text-[11.5px] font-medium text-zinc-500 dark:text-zinc-400">
                                {option.tagline}
                              </span>
                              <span className="mt-1 flex h-4 items-end gap-[2px]">
                                {[5, 9, 13, 8, 15, 11, 6].map((height, index) => (
                                  <span
                                    className={cn(
                                      "w-[2px] rounded-full transition-colors",
                                      selected
                                        ? "bg-emerald-400/80 dark:bg-emerald-400/70"
                                        : "bg-zinc-300 dark:bg-white/20",
                                    )}
                                    key={index}
                                    style={{ height }}
                                  />
                                ))}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <div className="mb-2 flex items-end justify-between gap-3">
                        <label
                          className="text-[14px] font-semibold tracking-[-0.01em] text-zinc-700 dark:text-zinc-200"
                          htmlFor="voice-preset-text"
                        >
                          Voiceover script
                        </label>
                        <span className="font-mono text-[12px] tabular-nums text-zinc-400 dark:text-zinc-500">
                          {presetText.length} / {MAX_VOICE_TEXT}
                        </span>
                      </div>

                      <div className="rounded-xl border border-zinc-200/90 bg-zinc-50/60 transition duration-200 focus-within:border-emerald-400 focus-within:bg-white focus-within:ring-4 focus-within:ring-emerald-500/[0.08] dark:border-white/[0.08] dark:bg-white/[0.025] dark:focus-within:border-emerald-400/60 dark:focus-within:bg-white/[0.035] dark:focus-within:ring-emerald-400/[0.08]">
                        <textarea
                          className="block min-h-[128px] w-full resize-none bg-transparent px-3.5 pb-2 pt-3.5 text-[15px] leading-relaxed text-zinc-800 outline-none placeholder:text-zinc-400 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                          id="voice-preset-text"
                          maxLength={MAX_VOICE_TEXT}
                          onChange={(event) => {
                            setPresetText(event.target.value);
                            if (error) setError(null);
                          }}
                          placeholder="Welcome back to the channel. Today we're breaking down the one habit that quietly changes everything..."
                          value={presetText}
                        />
                        <div className="flex items-center gap-1.5 px-3.5 pb-3 text-[12.5px] leading-5 text-zinc-500 dark:text-zinc-400">
                          <Sparkles
                            className="size-3.5 shrink-0"
                            strokeWidth={1.8}
                          />
                          <span>Punctuation shapes the pauses.</span>
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-1.5">
                        <span className="mr-0.5 text-[12px] font-medium text-zinc-500 dark:text-zinc-400">
                          Try
                        </span>
                        {EXAMPLE_SCRIPTS.map((example) => (
                          <button
                            className="rounded-full border border-zinc-200/80 bg-white px-2.5 py-1 text-[11.5px] font-medium text-zinc-600 transition hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-400 dark:hover:border-white/[0.14] dark:hover:bg-white/[0.06] dark:hover:text-zinc-200"
                            key={example}
                            onClick={() => {
                              setPresetText(example);
                              setError(null);
                            }}
                            type="button"
                          >
                            {example.length > 40
                              ? `${example.slice(0, 40)}…`
                              : example}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-[14px] font-semibold tracking-[-0.01em] text-zinc-700 dark:text-zinc-200">
                          Reference voice
                        </span>
                        <span className="hidden items-center gap-1 text-[12.5px] text-zinc-500 sm:flex dark:text-zinc-400">
                          <Mic className="size-3.5" strokeWidth={1.8} />
                          Upload or record
                        </span>
                      </div>

                      {isRecording ? (
                        <div className="overflow-hidden rounded-xl border border-red-200/90 bg-red-50/70 p-4 dark:border-red-400/25 dark:bg-red-400/[0.07]">
                          <div className="flex items-center gap-3">
                            <span className="relative flex size-10 shrink-0 items-center justify-center">
                              <span className="absolute size-10 animate-ping rounded-full bg-red-400/30" />
                              <span className="relative flex size-10 items-center justify-center rounded-full bg-red-500 text-white">
                                <Mic className="size-4" strokeWidth={2.1} />
                              </span>
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="text-[13.5px] font-semibold text-red-700 dark:text-red-300">
                                Recording your sample…
                              </p>
                              <p className="mt-0.5 text-[11.5px] text-red-600/80 dark:text-red-300/70">
                                Say a full sentence in a steady, natural tone.
                              </p>
                            </div>
                            <span className="shrink-0 font-mono text-[12px] font-semibold tabular-nums text-red-700 dark:text-red-300">
                              {elapsed}s / {MAX_RECORDING_SECONDS}s
                            </span>
                          </div>

                          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-red-200/70 dark:bg-red-400/20">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-red-500 to-rose-500 transition-[width] duration-200"
                              style={{
                                width: `${(elapsed / MAX_RECORDING_SECONDS) * 100}%`,
                              }}
                            />
                          </div>

                          <button
                            className="mt-3 flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-red-600 text-[12.5px] font-semibold text-white transition hover:bg-red-700"
                            onClick={stopRecorder}
                            type="button"
                          >
                            <Square className="size-3.5" strokeWidth={2.4} />
                            Stop recording
                          </button>
                        </div>
                      ) : reference ? (
                        <div className="flex items-center gap-3 rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-3 dark:border-emerald-400/25 dark:bg-emerald-400/[0.06]">
                          <span className="flex size-11 shrink-0 items-center justify-center rounded-lg border border-emerald-200/80 bg-white text-emerald-600 dark:border-emerald-400/25 dark:bg-white/[0.06] dark:text-emerald-300">
                            <AudioLines className="size-5" strokeWidth={1.9} />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[13px] font-semibold text-zinc-800 dark:text-zinc-100">
                              {reference.name}
                            </p>
                            <p className="mt-0.5 text-[11.5px] text-zinc-500 dark:text-zinc-400">
                              {formatSize(reference.size)} ·{" "}
                              {reference.source === "record"
                                ? "Recorded sample"
                                : "Uploaded clip"}{" "}
                              · {reference.mimeType.replace("audio/", "").toUpperCase()}
                            </p>
                            <div className="mt-1.5 flex items-center gap-3 text-[11.5px] font-semibold">
                              <button
                                className="text-emerald-600 transition hover:text-emerald-500 dark:text-emerald-400 dark:hover:text-emerald-300"
                                onClick={() => fileInputRef.current?.click()}
                                type="button"
                              >
                                Replace
                              </button>
                              <button
                                className="text-zinc-500 transition hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
                                onClick={() => void startRecording()}
                                type="button"
                              >
                                Record again
                              </button>
                            </div>
                          </div>
                          <button
                            aria-label="Remove reference clip"
                            className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200/80 bg-white text-zinc-500 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-400 dark:hover:border-red-400/30 dark:hover:bg-red-400/10 dark:hover:text-red-400"
                            onClick={removeReference}
                            type="button"
                          >
                            <X className="size-4" strokeWidth={2} />
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            className={cn(
                              "flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-6 text-center transition duration-200",
                              isDragging
                                ? "border-emerald-400 bg-emerald-50/70 dark:border-emerald-400/60 dark:bg-emerald-400/[0.08]"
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
                            <span className="flex size-10 items-center justify-center rounded-xl border border-zinc-200/80 bg-white text-zinc-500 shadow-sm dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-400">
                              <Upload className="size-4" strokeWidth={1.9} />
                            </span>
                            <span className="text-[13px] font-semibold text-zinc-700 dark:text-zinc-200">
                              Drop an audio sample or click to upload
                            </span>
                            <span className="text-[11.5px] text-zinc-500 dark:text-zinc-400">
                              WAV, MP3, M4A, OGG, or WebM · up to 8 MB
                            </span>
                          </button>

                          <div className="my-2.5 flex items-center gap-2.5">
                            <span className="h-px flex-1 bg-zinc-200/80 dark:bg-white/[0.08]" />
                            <span className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-zinc-400 dark:text-zinc-500">
                              or
                            </span>
                            <span className="h-px flex-1 bg-zinc-200/80 dark:bg-white/[0.08]" />
                          </div>

                          <button
                            className="flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-zinc-200/90 bg-white text-[12.5px] font-semibold text-zinc-700 transition hover:border-emerald-300 hover:bg-emerald-50/60 hover:text-emerald-700 dark:border-white/[0.1] dark:bg-white/[0.03] dark:text-zinc-200 dark:hover:border-emerald-400/30 dark:hover:bg-emerald-400/[0.08] dark:hover:text-emerald-300"
                            onClick={() => void startRecording()}
                            type="button"
                          >
                            <Mic className="size-4" strokeWidth={2} />
                            Record 10-second sample
                          </button>
                        </>
                      )}

                      <input
                        accept={VOICE_ACCEPT}
                        className="sr-only"
                        onChange={(event) => void handleFiles(event.target.files)}
                        ref={fileInputRef}
                        type="file"
                      />
                    </div>

                    <div>
                      <div className="mb-2 flex items-end justify-between gap-3">
                        <label
                          className="text-[14px] font-semibold tracking-[-0.01em] text-zinc-700 dark:text-zinc-200"
                          htmlFor="voice-clone-text"
                        >
                          Script to speak
                        </label>
                        <span className="font-mono text-[12px] tabular-nums text-zinc-400 dark:text-zinc-500">
                          {cloneText.length} / {MAX_CLONE_TEXT}
                        </span>
                      </div>

                      <div className="rounded-xl border border-zinc-200/90 bg-zinc-50/60 transition duration-200 focus-within:border-emerald-400 focus-within:bg-white focus-within:ring-4 focus-within:ring-emerald-500/[0.08] dark:border-white/[0.08] dark:bg-white/[0.025] dark:focus-within:border-emerald-400/60 dark:focus-within:bg-white/[0.035] dark:focus-within:ring-emerald-400/[0.08]">
                        <textarea
                          className="block min-h-[104px] w-full resize-none bg-transparent px-3.5 pb-2 pt-3.5 text-[15px] leading-relaxed text-zinc-800 outline-none placeholder:text-zinc-400 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                          id="voice-clone-text"
                          maxLength={MAX_CLONE_TEXT}
                          onChange={(event) => {
                            setCloneText(event.target.value);
                            if (error) setError(null);
                          }}
                          placeholder="This is my cloned voice speaking a brand new line of script..."
                          value={cloneText}
                        />
                        <div className="flex items-center gap-1.5 px-3.5 pb-3 text-[12.5px] leading-5 text-zinc-500 dark:text-zinc-400">
                          <MicOff
                            className="size-3.5 shrink-0"
                            strokeWidth={1.8}
                          />
                          <span>Shorter scripts clone more accurately.</span>
                        </div>
                      </div>
                    </div>
                  </>
                )}

                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[14px] font-semibold tracking-[-0.01em] text-zinc-700 dark:text-zinc-200">
                      Speed
                    </span>
                    <span className="rounded-md bg-white px-1.5 py-0.5 font-mono text-[11.5px] font-semibold text-emerald-600 ring-1 ring-emerald-200 dark:bg-white/[0.06] dark:text-emerald-400 dark:ring-emerald-400/25">
                      {speed.toFixed(2)}x
                    </span>
                  </div>
                  <input
                    aria-label="Voice speed"
                    className="w-full accent-emerald-500"
                    max={MAX_VOICE_SPEED}
                    min={MIN_VOICE_SPEED}
                    onChange={(event) => setSpeed(Number(event.target.value))}
                    step={0.05}
                    type="range"
                    value={speed}
                  />
                  <div className="mt-1.5 flex items-center justify-between font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                    <span>{MIN_VOICE_SPEED.toFixed(1)}x</span>
                    <button
                      className="rounded px-1.5 py-0.5 font-sans text-[10.5px] font-semibold text-zinc-500 transition hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
                      onClick={() => setSpeed(DEFAULT_VOICE_SPEED)}
                      type="button"
                    >
                      Reset
                    </button>
                    <span>{MAX_VOICE_SPEED.toFixed(1)}x</span>
                  </div>
                </div>

                {voiceLimitReached ? (
                  <div className="flex flex-col gap-2 rounded-xl border border-amber-200/90 bg-amber-50/80 px-3 py-2.5 text-[12px] leading-relaxed text-amber-800 sm:flex-row sm:items-center dark:border-amber-400/25 dark:bg-amber-400/[0.08] dark:text-amber-200">
                    <p className="min-w-0 flex-1">
                      <span className="font-semibold">
                        Free voice generations used up for today.
                      </span>{" "}
                      Add your own Hugging Face token for unlimited voice.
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
                    disabled={isLoading || !text.trim()}
                    type="submit"
                  >
                    <span className="absolute inset-0 bg-gradient-to-r from-transparent via-white/[0.08] to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100 dark:via-zinc-950/[0.04]" />
                    {isLoading ? (
                      <>
                        <Loader2
                          className="size-4 animate-spin"
                          strokeWidth={2}
                        />
                        <span>
                          {tab === "preset"
                            ? "Rendering voice..."
                            : "Cloning and speaking..."}
                        </span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="size-4" strokeWidth={2} />
                        <span>
                          {tab === "preset" ? "Generate Voice" : "Clone & Speak"}
                        </span>
                      </>
                    )}
                  </button>

                  <div className="mt-3 flex items-center justify-center gap-1.5 text-[12px] text-zinc-500 dark:text-zinc-400">
                    {isLoading ? (
                      <button
                        className="flex items-center gap-1.5 font-semibold text-zinc-600 transition hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-white"
                        onClick={cancel}
                        type="button"
                      >
                        <Square className="size-3" strokeWidth={2.4} />
                        Cancel request
                      </button>
                    ) : (
                      <>
                        <ShieldCheck
                          className="size-3.5 text-emerald-500 dark:text-emerald-400"
                          strokeWidth={2}
                        />
                        <span>
                          Free Hugging Face GPU ·{" "}
                          {usage.unlimited
                            ? "unlimited voices"
                            : `${usage.remaining.voice} of ${usage.limits.voice} voices left today`}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </form>

          <div className="min-w-0">
            <div className="relative overflow-hidden rounded-[24px] border border-zinc-200/80 bg-white/80 shadow-[0_1px_2px_rgba(16,24,40,0.03),0_24px_60px_-36px_rgba(16,24,40,0.22)] backdrop-blur-xl dark:border-white/[0.08] dark:bg-[#0d0e12]/85 dark:shadow-[0_1px_0_rgba(255,255,255,0.03)_inset,0_28px_70px_-40px_rgba(0,0,0,0.9)]">
              <div className="flex items-center justify-between gap-3 border-b border-zinc-200/70 px-4 py-3 dark:border-white/[0.07] sm:px-5">
                <div className="flex items-center gap-2.5">
                  <div className="flex size-8 items-center justify-center rounded-lg border border-zinc-200/80 bg-zinc-50 text-zinc-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-300">
                    <AudioLines className="size-[15px]" strokeWidth={1.8} />
                  </div>
                  <div>
                    <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-zinc-900 dark:text-zinc-100">
                      Preview
                    </h2>
                    <p className="mt-0.5 text-[11.5px] text-zinc-500 dark:text-zinc-400">
                      {voice
                        ? `${voice.mode === "clone" ? "Cloned voice" : voice.label} · Ready`
                        : tab === "preset"
                          ? `${activePreset.name} · ${activePreset.tagline}`
                          : "Upload or record a sample"}
                    </p>
                  </div>
                </div>

                {voice ? (
                  <span className="hidden items-center gap-1 rounded-full border border-emerald-200/80 bg-emerald-50/70 px-2 py-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-emerald-700 sm:flex dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300">
                    <BadgeCheck className="size-3" strokeWidth={2.2} />
                    Audio ready
                  </span>
                ) : null}
              </div>

              <div className="p-4 sm:p-5">
                {isLoading && !voice ? (
                  <div
                    aria-label="Generating voice"
                    className="flex min-h-[280px] flex-col items-center justify-center gap-4 rounded-2xl border border-zinc-200/80 bg-zinc-50/50 px-6 py-10 text-center dark:border-white/[0.08] dark:bg-white/[0.02]"
                    role="status"
                  >
                    <div className="flex h-16 items-end gap-[3px]">
                      {fallbackBars()
                        .slice(0, 28)
                        .map((bar, index) => (
                          <span
                            className="w-[3px] animate-pulse rounded-full bg-gradient-to-t from-emerald-500/70 to-teal-400/70 dark:from-emerald-400/60 dark:to-teal-300/60"
                            key={index}
                            style={{
                              height: `${Math.round(bar * 100)}%`,
                              animationDelay: `${index * 40}ms`,
                            }}
                          />
                        ))}
                    </div>
                    <div>
                      <p className="text-[14px] font-semibold text-zinc-700 dark:text-zinc-200">
                        {tab === "preset"
                          ? "Warming up the voice..."
                          : "Cloning your voice..."}
                      </p>
                      <p className="mt-1 text-[12px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                        Free GPUs can queue for a few seconds. Hang tight.
                      </p>
                    </div>
                  </div>
                ) : voice ? (
                  <VoicePlayer
                    isDownloading={isDownloading}
                    key={voice.url}
                    onDownload={() => void downloadVoice()}
                    voice={voice}
                  />
                ) : (
                  <div className="flex min-h-[280px] flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-300/80 bg-zinc-50/50 px-6 py-10 text-center dark:border-white/[0.12] dark:bg-white/[0.02]">
                    <span className="flex size-12 items-center justify-center rounded-2xl border border-zinc-200/80 bg-white text-zinc-400 shadow-sm dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-500">
                      <AudioLines className="size-5" strokeWidth={1.7} />
                    </span>
                    <p className="mt-3 text-[14px] font-semibold text-zinc-700 dark:text-zinc-200">
                      Your voiceover will play here
                    </p>
                    <p className="mt-1 max-w-[280px] text-[12px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                      {tab === "preset"
                        ? "Choose a preset, write your script, set the speed, then hit Generate Voice."
                        : "Add a 10-second voice sample, write a script, then hit Clone & Speak."}
                    </p>
                    <div className="mt-4 flex items-center gap-3 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                      <span className="flex items-center gap-1">
                        <Play className="size-3" strokeWidth={2.2} />
                        Waveform player
                      </span>
                      <span className="size-1 rounded-full bg-zinc-300 dark:bg-zinc-700" />
                      <span className="flex items-center gap-1">
                        <Download className="size-3" strokeWidth={2.2} />
                        One-click download
                      </span>
                    </div>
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
                Preset voices run on the free Kokoro and Edge neural Spaces.
                Cloning runs on Chatterbox. Reference clips are passed to the
                Space for that one request and are not stored by OmniMind.
              </p>
            </div>
          </div>
        </div>

        <footer className="mt-7 flex flex-col items-center justify-between gap-2 border-t border-zinc-200/60 pt-5 text-[12px] text-zinc-500 sm:flex-row dark:border-white/[0.06] dark:text-zinc-400">
          <p>OmniMind · All-in-One AI Workspace</p>
          <p className="flex items-center gap-1.5">
            Kokoro TTS
            <span className="size-1 rounded-full bg-zinc-300 dark:bg-zinc-700" />
            Chatterbox cloning
          </p>
        </footer>
      </main>
    </div>
  );
}
