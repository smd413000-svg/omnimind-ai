import {
  ACCEPTED_ATTACHMENT_TYPES,
  MAX_ATTACHMENT_BYTES,
  attachmentKind,
  type AttachmentKind,
} from "@/lib/attachments";

export type ChatAttachment = {
  name: string;
  mimeType: string;
  kind: AttachmentKind;
  bytes: number;
  /** Base64 payload for images and PDFs. */
  base64?: string;
  /** Decoded text for text documents. */
  text?: string;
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
const BASE64_PATTERN = /^[A-Za-z0-9+/]*={0,2}$/;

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

/**
 * Validates an attachment sent from the client and normalizes it for Gemini.
 * Accepts `{ name, mimeType, dataUrl }`; returns `null` when no attachment was
 * provided.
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
      "Attach a PNG, JPG, WEBP image, a PDF, or a text document.",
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
