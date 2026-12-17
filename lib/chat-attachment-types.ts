/** Shared chat attachment types (client + server). */

export const CHAT_ATTACHMENT_MAX_BYTES = 4 * 1024 * 1024;
/** A short clip can ride along in the chat. Longer films stay as a watch link. */
export const CHAT_VIDEO_MAX_BYTES = 6 * 1024 * 1024;
export const CHAT_ATTACHMENT_MAX_COUNT = 2;

export const CHAT_ATTACHMENT_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "application/pdf",
  "text/plain",
  "text/csv",
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "audio/mpeg",
  "audio/wav",
  "audio/mp4",
  "audio/webm",
  "audio/ogg",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/rtf",
] as const;

export type ChatAttachmentMimeType = (typeof CHAT_ATTACHMENT_MIME_TYPES)[number];

/** Photos, short videos, PDFs, and plain text go to the AI. Word files stay on screen. */
export function chatAttachmentGoesToModel(mimeType: string): boolean {
  return (
    mimeType.startsWith("image/") ||
    mimeType.startsWith("video/") ||
    mimeType.startsWith("audio/") ||
    mimeType === "application/pdf" ||
    mimeType === "text/plain" ||
    mimeType === "text/csv"
  );
}

export type ChatAttachmentInput = {
  mimeType: string;
  /** Raw base64 or data-URL — server strips prefix. */
  base64: string;
  fileName?: string;
};

export type ChatSearchCitation = {
  title: string;
  description: string;
  url: string;
  source: string;
};

export type ChatMessageAttachmentPreview = {
  mimeType: string;
  /** Local blob/data URI for UI preview. */
  previewUri: string;
  fileName?: string;
};
