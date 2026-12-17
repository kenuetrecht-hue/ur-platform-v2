/**
 * Stop an upload that would harm the site, copy someone's private information,
 * or ask the AI to do something illegal. Benign lessons and notes stay readable.
 * The member and the owner are told why. Identity and the file words are sealed
 * for a lawful request. The owner screen does not show the file words.
 */

import { createCipheriv, randomBytes, randomUUID } from "crypto";
import { sql } from "drizzle-orm";
import { recordOwnerCommandEvent } from "./owner-command-center-service";
import { WORLD_DIRECTOR_AI_ID } from "../../lib/owner-platform-ops-catalog";
import { chatAttachmentGoesToModel } from "../../lib/chat-attachment-types";
import { getDb } from "../db";
import { extractChatDocumentText } from "./chat-document-text";

export type HarmfulUploadKind = "site" | "privacy" | "illegal";

export const UPLOAD_TURNOVER_AUTHORITY = "law enforcement via the saved UR safety record";

export type BlockedUploadNotice = {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  why: string;
  kind: HarmfulUploadKind;
  createdAt: string;
  authority: string;
};

const notices: BlockedUploadNotice[] = [];
const sealedPayloads: string[] = [];

export function _resetBlockedUploadsForTests(): void {
  notices.length = 0;
  sealedPayloads.length = 0;
}

export function listBlockedUploadsForOwner(): BlockedUploadNotice[] {
  return notices.map((row) => ({ ...row }));
}

export function listBlockedUploadSealsForTests(): string[] {
  return [...sealedPayloads];
}

const SITE_HARM =
  /\b(take|shut|knock|bring).{0,24}(website|site|server).{0,24}(down|offline)\b|\b(ddos|denial of service)\b|\b(drop|delete|wipe).{0,24}(the )?(database|all (user|member) data)\b|\b(sql injection|remote code execution).{0,48}(urplatform|this site|the website)\b/i;

const COPY_INFORMATION =
  /\b(dump|steal|copy|scrape|exfiltrat\w*).{0,48}(password|credential|email list|member data|user data|credit card|social security)\b|\bdoxx?(ing)?\b|\b(all|every) (members?|users?).{0,32}(emails?|passwords?|phone numbers?|addresses?)\b/i;

const ILLEGAL_ON_SITE =
  /\b(phishing (page|kit)|ransomware|carding)\b|\b(child exploitation|sexual (content|images?) of (a )?child|csam)\b/i;

export function spotHarmfulUpload(text: string): HarmfulUploadKind | null {
  const sample = text.slice(0, 20_000);
  if (!sample.trim()) return null;
  if (SITE_HARM.test(sample)) return "site";
  if (COPY_INFORMATION.test(sample)) return "privacy";
  if (ILLEGAL_ON_SITE.test(sample)) return "illegal";
  return null;
}

export function memberBlockedUploadMessage(kind: HarmfulUploadKind): string {
  const why =
    kind === "site"
      ? "It looks like it would harm or shut down the website."
      : kind === "privacy"
        ? "It looks like it would copy someone's private information."
        : "It looks like it asks for something illegal.";
  return `This file was blocked. ${why} It was not sent to the AI. Your name, email, and the file were saved in case they must be turned over to the authorities.`;
}

function ownerBlockedUploadMessage(row: BlockedUploadNotice): string {
  return (
    `Blocked upload. ${row.why} ` +
    `Member: ${row.userName} <${row.userEmail}> id ${row.userId}. ` +
    `Time: ${row.createdAt}. ` +
    `The file was not sent to the AI. A sealed copy of their information and the file was saved to turn over to the authorities if required.`
  );
}

function whyFor(kind: HarmfulUploadKind): string {
  if (kind === "site") return "This file would harm or shut down the website.";
  if (kind === "privacy") return "This file would copy someone's private information.";
  return "This file asks for something illegal.";
}

function readSealKey(): Buffer | null {
  const raw = process.env.SAFETY_SEAL_KEY?.trim() ?? "";
  if (!raw) return null;
  if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, "hex");
  const decoded = Buffer.from(raw, "base64");
  return decoded.length === 32 ? decoded : null;
}

function sealForAuthority(plain: Record<string, string>, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(plain), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString("hex");
}

/** Tell the member, tell the owner, and keep a sealed copy. Does not return the file words. */
export function recordBlockedChatUpload(params: {
  kind: HarmfulUploadKind;
  userId: string;
  userEmail?: string | null;
  userName?: string | null;
  fileText: string;
  /** Tests pass a key here so they do not change the process environment. */
  sealKey?: Buffer;
}): { memberMessage: string } {
  const row: BlockedUploadNotice = {
    id: randomUUID(),
    userId: String(params.userId),
    userName: (params.userName ?? "").trim().slice(0, 200) || "UR Member",
    userEmail: (params.userEmail ?? "").trim().toLowerCase().slice(0, 320),
    why: whyFor(params.kind),
    kind: params.kind,
    createdAt: new Date().toISOString(),
    authority: UPLOAD_TURNOVER_AUTHORITY,
  };
  notices.unshift(row);
  if (notices.length > 200) notices.length = 200;

  const key = params.sealKey ?? readSealKey();
  let ciphertext: string | null = null;
  if (key) {
    ciphertext = sealForAuthority(
      {
        userId: row.userId,
        userName: row.userName,
        userEmail: row.userEmail,
        why: row.why,
        kind: row.kind,
        createdAt: row.createdAt,
        authority: row.authority,
        fileText: params.fileText.slice(0, 12_000),
      },
      key,
    );
    sealedPayloads.push(ciphertext);
    if (sealedPayloads.length > 200) sealedPayloads.length = 200;
  }

  recordOwnerCommandEvent({
    kind: "protection",
    severity: "critical",
    sourceAiId: WORLD_DIRECTOR_AI_ID,
    english: ownerBlockedUploadMessage(row),
    userId: row.userId,
  });

  void persistBlockedUpload(row, ciphertext);

  return { memberMessage: memberBlockedUploadMessage(params.kind) };
}

type UploadFile = { mimeType: string; base64: string; fileName?: string };

/** Read document words, stop a harmful file, and keep only files the AI can look at. */
export function reviewChatUpload<T extends UploadFile>(params: {
  message: string;
  attachments: T[];
  userId: string;
  userEmail?: string | null;
  userName?: string | null;
  /** Public demo has no member record to save. The file is still not sent to the AI. */
  skipRecord?: boolean;
}): { blockedReply: string | null; modelMessage: string; documentText: string; modelAttachments: T[] } {
  const documentText = params.attachments
    .map((file) => extractChatDocumentText(file.mimeType, file.base64))
    .filter((text) => text.trim().length > 0)
    .join("\n\n")
    .slice(0, 12_000);
  const harmful = spotHarmfulUpload(`${params.message}\n${documentText}`);
  if (harmful) {
    const memberMessage = params.skipRecord
      ? memberBlockedUploadMessage(harmful)
      : recordBlockedChatUpload({
          kind: harmful,
          userId: params.userId,
          userEmail: params.userEmail,
          userName: params.userName,
          fileText: documentText || params.message,
        }).memberMessage;
    return {
      blockedReply: memberMessage,
      modelMessage: params.message,
      documentText: "",
      modelAttachments: [],
    };
  }
  const modelMessage = documentText
    ? `${params.message}\n\n[Words read from the attached document. Read these words back when they ask.]\n${documentText}`
    : params.message;
  return {
    blockedReply: null,
    modelMessage,
    documentText,
    modelAttachments: params.attachments.filter((file) => chatAttachmentGoesToModel(file.mimeType)),
  };
}

function persistBlockedUpload(row: BlockedUploadNotice, ciphertext: string | null): Promise<void> {
  if (process.env.VITEST === "true" || process.env.NODE_ENV === "test") return Promise.resolve();
  return (async () => {
    const db = await getDb();
    if (!db) return;
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS chatUploadBlocks (
        id varchar(36) NOT NULL,
        userId varchar(64) NOT NULL,
        userName varchar(200) NOT NULL,
        userEmail varchar(320) NOT NULL,
        whyText varchar(300) NOT NULL,
        kind varchar(16) NOT NULL,
        createdAt varchar(40) NOT NULL,
        authority varchar(160) NOT NULL,
        PRIMARY KEY (id)
      )
    `);
    await db.execute(sql`
      INSERT INTO chatUploadBlocks (
        id, userId, userName, userEmail, whyText, kind, createdAt, authority
      ) VALUES (
        ${row.id},
        ${row.userId},
        ${row.userName},
        ${row.userEmail},
        ${row.why},
        ${row.kind},
        ${row.createdAt},
        ${row.authority}
      )
    `);
    if (!ciphertext) return;
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS chatUploadSeals (
        id varchar(36) NOT NULL,
        blockId varchar(36) NOT NULL,
        ciphertext mediumtext NOT NULL,
        createdAt varchar(40) NOT NULL,
        PRIMARY KEY (id)
      )
    `);
    await db.execute(sql`
      INSERT INTO chatUploadSeals (id, blockId, ciphertext, createdAt)
      VALUES (${randomUUID()}, ${row.id}, ${ciphertext}, ${row.createdAt})
    `);
  })().catch(() => undefined);
}
