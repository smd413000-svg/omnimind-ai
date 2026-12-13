import {
  ACCEPTED_ATTACHMENT_TYPES,
  MAX_ATTACHMENT_BYTES,
  MAX_VIDEO_FRAMES,
  MIN_VIDEO_FRAMES,
  attachmentKind,
  type AttachmentKind,
} from "@/lib/attachments";

export type ChatVideoFrame = {
  mimeType: string;
  base64: string;
};

export type ChatAttachment = {
  name: string;
  mimeType: string;
  kind: AttachmentKind;
  bytes: number;
  /** Base64 payload for images and PDFs. */
  base64?: string;
  /** Decoded text for text documents. */
  text?: string;
  /** Evenly spaced JPEG keyframes for video attachments. */
  frames?: ChatVideoFrame[];
  /** Source clip length in seconds. */
  duration?: number;
};

export class AttachmentError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 400, code = "bad_attachment") {
    super(message);
    this.name = "AttachmentError";
    this.status = status;
    this.code = code;
  }
}

const ACCEPTED = new Set<string>(ACCEPTED_ATTACHMENT_TYPES);
const MAX_TEXT_CHARS = 18000;
const MAX_FRAME_BYTES = 2 * 1024 * 1024;
const MAX_FRAMES_TOTAL_BYTES = 8 * 1024 * 1024;
const MAX_VIDEO_SECONDS = 60 * 60;
const BASE64_PATTERN = /^[A-Za-z0-9+/]*={0,2}$/;
const FRAME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function sanitizeName(value: unknown): string {
  if (typeof value !== "string") return "attachment";

  const cleaned = value
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);

  return cleaned || "attachment";
}

function extractBase64(dataUrl: string): string {
  const marker = dataUrl.indexOf(",");
  if (!dataUrl.startsWith("data:") || marker === -1) {
    throw new AttachmentError(
      "That upload looks corrupted. Please attach the file again.",
      400,
      "bad_attachment",
    );
  }

  const base64 = dataUrl.slice(marker + 1).replace(/\s+/g, "");

  if (!base64 || !BASE64_PATTERN.test(base64)) {
    throw new AttachmentError(
      "That upload looks corrupted. Please attach the file again.",
      400,
      "bad_attachment",
    );
  }

  return base64;
}

function parseVideoFrames(value: unknown): ChatVideoFrame[] {
  if (!Array.isArray(value)) {
    throw new AttachmentError(
      "The video keyframes are missing. Attach the video again.",
      400,
      "bad_video_frames",
    );
  }

  if (value.length < MIN_VIDEO_FRAMES - 1 || value.length > MAX_VIDEO_FRAMES) {
    throw new AttachmentError(
      `Send between ${MIN_VIDEO_FRAMES} and ${MAX_VIDEO_FRAMES} extracted video frames.`,
      400,
      "bad_video_frames",
    );
  }

  const frames: ChatVideoFrame[] = [];
  let totalBytes = 0;

  for (const item of value) {
    if (!item || typeof item !== "object") {
      throw new AttachmentError(
        "A video keyframe is invalid. Attach the video again.",
        400,
        "bad_video_frames",
      );
    }

    const candidate = item as Record<string, unknown>;
    const mimeType =
      typeof candidate.mimeType === "string" ? candidate.mimeType.trim() : "";
    const dataUrl = typeof candidate.dataUrl === "string" ? candidate.dataUrl : "";

    if (!FRAME_TYPES.has(mimeType)) {
      throw new AttachmentError(
        "Video keyframes must be JPEG, PNG, or WEBP images.",
        400,
        "bad_video_frames",
      );
    }

    const base64 = extractBase64(dataUrl);
    const bytes = Buffer.from(base64, "base64").byteLength;

    if (bytes === 0) {
      throw new AttachmentError(
        "A video keyframe is empty. Attach the video again.",
        400,
        "bad_video_frames",
      );
    }

    if (bytes > MAX_FRAME_BYTES) {
      throw new AttachmentError(
        "A video keyframe is too large. Try a shorter clip.",
        413,
        "attachment_too_large",
      );
    }

    totalBytes += bytes;

    if (totalBytes > MAX_FRAMES_TOTAL_BYTES) {
      throw new AttachmentError(
        "Those video keyframes are too large. Try a shorter clip.",
        413,
        "attachment_too_large",
      );
    }

    frames.push({ mimeType, base64 });
  }

  return frames;
}

function parseDuration(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return undefined;
  }

  return Math.min(MAX_VIDEO_SECONDS, Math.round(value * 10) / 10);
}

/**
 * Validates an attachment sent from the client and normalizes it for Gemini.
 * Accepts `{ name, mimeType, dataUrl }`; returns `null` when no attachment was
 * provided. Videos arrive as extracted JPEG keyframes plus a duration.
 */
export function parseChatAttachment(value: unknown): ChatAttachment | null {
  if (value === undefined || value === null) return null;

  if (typeof value !== "object") {
    throw new AttachmentError("The attachment payload is invalid.", 400, "bad_attachment");
  }

  const candidate = value as Record<string, unknown>;
  const mimeType =
    typeof candidate.mimeType === "string" ? candidate.mimeType.trim() : "";
  const dataUrl = typeof candidate.dataUrl === "string" ? candidate.dataUrl : "";

  if (!ACCEPTED.has(mimeType)) {
    throw new AttachmentError(
      "Attach a PNG, JPG, WEBP image, an MP4, WEBM or MOV video, a PDF, or a text document.",
      400,
      "bad_attachment_type",
    );
  }

  const kind = attachmentKind(mimeType);
  if (!kind) {
    throw new AttachmentError(
      "That file type is not supported.",
      400,
      "bad_attachment_type",
    );
  }

  if (kind === "video") {
    const frames = parseVideoFrames(candidate.frames);
    const attachment: ChatAttachment = {
      name: sanitizeName(candidate.name),
      mimeType,
      kind,
      bytes: frames.reduce(
        (total, frame) =>
          total + Buffer.from(frame.base64, "base64").byteLength,
        0,
      ),
      frames,
    };
    const duration = parseDuration(candidate.duration);

    if (duration) attachment.duration = duration;

    return attachment;
  }

  const base64 = extractBase64(dataUrl);
  const buffer = Buffer.from(base64, "base64");

  if (buffer.byteLength === 0) {
    throw new AttachmentError("That file is empty.", 400, "empty_attachment");
  }

  if (buffer.byteLength > MAX_ATTACHMENT_BYTES) {
    throw new AttachmentError(
      "That file is too large. Attach a file smaller than 6 MB.",
      413,
      "attachment_too_large",
    );
  }

  const attachment: ChatAttachment = {
    name: sanitizeName(candidate.name),
    mimeType,
    kind,
    bytes: buffer.byteLength,
  };

  if (kind === "text") {
    const decoded = buffer.toString("utf8");
    const text = decoded.trim().slice(0, MAX_TEXT_CHARS);

    if (!text) {
      throw new AttachmentError("That document has no readable text.", 400, "empty_attachment");
    }

    attachment.text = text;
    return attachment;
  }

  attachment.base64 = buffer.toString("base64");
  return attachment;
}
