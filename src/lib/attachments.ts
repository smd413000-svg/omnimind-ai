export type AttachmentKind = "image" | "pdf" | "text" | "video";

export const MAX_ATTACHMENT_BYTES = 6 * 1024 * 1024;
/** Raw video files stay local; only keyframes are uploaded, so this can be generous. */
export const MAX_VIDEO_ATTACHMENT_BYTES = 60 * 1024 * 1024;

/** Frames extracted from a video before sending it to Gemini Vision. */
export const MIN_VIDEO_FRAMES = 4;
export const MAX_VIDEO_FRAMES = 6;

export const ACCEPTED_ATTACHMENT_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/pdf",
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/json",
  "video/mp4",
  "video/webm",
  "video/quicktime",
] as const;

export const VIDEO_MIME_TYPES = [
  "video/mp4",
  "video/webm",
  "video/quicktime",
] as const;

export const ATTACHMENT_ACCEPT = [
  ...ACCEPTED_ATTACHMENT_TYPES,
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".pdf",
  ".txt",
  ".md",
  ".markdown",
  ".csv",
  ".json",
  ".mp4",
  ".webm",
  ".mov",
].join(",");

export function isVideoMimeType(mimeType: string) {
  return (VIDEO_MIME_TYPES as readonly string[]).includes(mimeType);
}

export function attachmentKind(mimeType: string): AttachmentKind | null {
  if (
    mimeType === "image/png" ||
    mimeType === "image/jpeg" ||
    mimeType === "image/webp"
  ) {
    return "image";
  }

  if (isVideoMimeType(mimeType)) return "video";

  if (mimeType === "application/pdf") return "pdf";

  if (
    mimeType === "text/plain" ||
    mimeType === "text/markdown" ||
    mimeType === "text/csv" ||
    mimeType === "application/json"
  ) {
    return "text";
  }

  return null;
}

const EXTENSION_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  pdf: "application/pdf",
  txt: "text/plain",
  md: "text/markdown",
  markdown: "text/markdown",
  csv: "text/csv",
  json: "application/json",
  mp4: "video/mp4",
  m4v: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
};

/**
 * Files dragged in from some systems arrive with an empty `type`. Fall back to
 * the extension so the upload still validates.
 */
export function resolveAttachmentMime(name: string, type: string): string | null {
  if (type && attachmentKind(type)) return type;

  const extension = name.split(".").pop()?.toLowerCase() ?? "";
  const fromName = EXTENSION_TYPES[extension];

  return fromName && attachmentKind(fromName) ? fromName : null;
}

export function attachmentKindLabel(kind: AttachmentKind) {
  if (kind === "image") return "Image";
  if (kind === "pdf") return "PDF document";
  if (kind === "video") return "Video · analyzed frames";

  return "Text document";
}

export function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDuration(seconds: number) {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0:00";

  const total = Math.round(seconds);
  const minutes = Math.floor(total / 60);
  const rest = total % 60;

  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

/** Extracts the hidden ```video-prompt block the model returns for recreations. */
export function extractVideoPrompt(content: string) {
  const block = /```video-prompt[^\n]*\n([\s\S]*?)(```|$)/i.exec(content);

  if (!block) return { content, prompt: "" };

  const prompt = block[1].replace(/\s+/g, " ").trim().slice(0, 400);
  const cleaned = `${content.slice(0, block.index)}${content.slice(
    block.index + block[0].length,
  )}`
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return { content: cleaned, prompt };
}
