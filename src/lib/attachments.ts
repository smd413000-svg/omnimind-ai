export type AttachmentKind = "image" | "pdf" | "text";

export const MAX_ATTACHMENT_BYTES = 6 * 1024 * 1024;

export const ACCEPTED_ATTACHMENT_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/pdf",
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/json",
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
].join(",");

export function attachmentKind(mimeType: string): AttachmentKind | null {
  if (
    mimeType === "image/png" ||
    mimeType === "image/jpeg" ||
    mimeType === "image/webp"
  ) {
    return "image";
  }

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

  return "Text document";
}

export function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
