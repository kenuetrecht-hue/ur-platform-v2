import { inflateRawSync } from "zlib";

const MAX_TEXT = 12_000;
const MAX_ENTRY_BYTES = 1_500_000;

function cleanXmlText(xml: string): string {
  return xml
    .replace(/<w:tab\/>/g, "\t")
    .replace(/<w:br\/>/g, "\n")
    .replace(/<\/w:p>/g, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ ]{2,}/g, " ")
    .trim()
    .slice(0, MAX_TEXT);
}

/** Read one file out of a zip. Stops if an entry is larger than the text we need. */
function readZipEntry(bytes: Buffer, wanted: string): string | null {
  let offset = 0;
  let seen = 0;
  while (offset + 30 < bytes.length && seen < 40) {
    if (bytes.readUInt32LE(offset) !== 0x04034b50) break;
    const method = bytes.readUInt16LE(offset + 8);
    const compressed = bytes.readUInt32LE(offset + 18);
    const uncompressed = bytes.readUInt32LE(offset + 22);
    const nameLen = bytes.readUInt16LE(offset + 26);
    const extraLen = bytes.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLen + extraLen;
    const name = bytes.slice(nameStart, nameStart + nameLen).toString("utf8");
    if (dataStart + compressed > bytes.length) return null;
    if (name === wanted) {
      if (uncompressed > MAX_ENTRY_BYTES || compressed > MAX_ENTRY_BYTES) return null;
      const raw = bytes.slice(dataStart, dataStart + compressed);
      if (method === 0) return raw.toString("utf8");
      if (method === 8) {
        try {
          return inflateRawSync(raw, { maxOutputLength: MAX_ENTRY_BYTES }).toString("utf8");
        } catch {
          return null;
        }
      }
      return null;
    }
    offset = dataStart + compressed;
    seen += 1;
  }
  return null;
}

function readableRuns(bytes: Buffer): string {
  const parts: string[] = [];
  let current = "";
  for (const byte of bytes) {
    if (byte >= 32 && byte <= 126) {
      current += String.fromCharCode(byte);
    } else if (current.length >= 5) {
      parts.push(current);
      current = "";
    } else {
      current = "";
    }
  }
  if (current.length >= 5) parts.push(current);
  return parts.join(" ").replace(/\s+/g, " ").trim().slice(0, MAX_TEXT);
}

/** Pull the words out of a Word, text, or spreadsheet file so the AI can read them. */
export function extractChatDocumentText(mimeType: string, base64: string): string {
  const bytes = Buffer.from(base64.replace(/\s/g, ""), "base64");
  if (bytes.length === 0 || bytes.length > 8 * 1024 * 1024) return "";

  if (mimeType === "text/plain" || mimeType === "text/csv") {
    return bytes.toString("utf8").replace(/\u0000/g, "").trim().slice(0, MAX_TEXT);
  }
  if (mimeType === "application/rtf" || mimeType === "text/rtf") {
    return bytes
      .toString("utf8")
      .replace(/\\par[d]?/g, "\n")
      .replace(/\\'[0-9a-fA-F]{2}/g, " ")
      .replace(/\\[a-z]+-?\d* ?/g, "")
      .replace(/[{}]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, MAX_TEXT);
  }
  if (mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
    const xml = readZipEntry(bytes, "word/document.xml");
    return xml ? cleanXmlText(xml) : "";
  }
  if (mimeType === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet") {
    const xml = readZipEntry(bytes, "xl/sharedStrings.xml");
    return xml ? cleanXmlText(xml) : "";
  }
  if (mimeType === "application/msword") {
    return readableRuns(bytes);
  }
  return "";
}
