/**
 * A member report. Child-safety reports never store a picture.
 * Nudity and child-safety reports hold the named account so they cannot keep posting.
 */

import { createCipheriv, randomBytes, randomUUID } from "crypto";
import { sql } from "drizzle-orm";
import { getDb } from "../db";
import { isOwnerEmail } from "./owner-auth";
import { sanitizeUserText } from "./input-sanitize";
import { CHILD_SAFETY_MESSAGE, NUDITY_BLOCK_MESSAGE } from "../../lib/nudity-policy";

export type SafetyReason = "nudity" | "child" | "other";

export type SafetyReport = {
  id: string;
  reason: SafetyReason;
  who: string;
  note: string;
  page: string;
  held: boolean;
  heldUserId: string | null;
  accusedEmail: string | null;
  accusedName: string | null;
  reporterUserId: string | null;
  reporterEmail: string | null;
  reporterIp: string;
  userAgent: string;
  createdAt: string;
};

export type SafetyChannel = "post" | "direct_message" | "mail" | "ai_chat";

/** What the site caught on its own. Never includes the message or a picture. */
export type SafetyIntercept = {
  id: string;
  reason: "nudity" | "child";
  channel: SafetyChannel;
  page: string;
  audience: string;
  senderUserId: string;
  senderEmail: string | null;
  senderName: string | null;
  senderIp: string;
  userAgent: string;
  senderHeld: boolean;
  receiverUserId: string | null;
  receiverEmail: string | null;
  receiverName: string | null;
  createdAt: string;
};

/** The only record the owner or staff can read. No content label, message, or picture. */
export type TurnoverLedgerRow = {
  senderName: string;
  senderEmail: string;
  receiverName: string;
  receiverEmail: string;
  turnedOverAt: string;
  authority: string;
  status: "queued" | "delivered" | "failed";
};

export const CHILD_TURNOVER_AUTHORITY =
  "National Center for Missing & Exploited Children CyberTipline";
export const NUDITY_TURNOVER_AUTHORITY = "law enforcement via the saved UR safety record";

const reports: SafetyReport[] = [];
const intercepts: SafetyIntercept[] = [];
const turnoverLedger: TurnoverLedgerRow[] = [];
const sealedPayloads: string[] = [];
const heldUserIds = new Set<string>();

function skipPersistence(): boolean {
  return process.env.VITEST === "true" || process.env.NODE_ENV === "test";
}

export function _resetMemberSafetyForTests(): void {
  reports.length = 0;
  intercepts.length = 0;
  turnoverLedger.length = 0;
  sealedPayloads.length = 0;
  heldUserIds.clear();
}

export function isMemberHeld(userId: string): boolean {
  return heldUserIds.has(String(userId));
}

export async function ensureSafetyTables(): Promise<void> {
  if (skipPersistence()) return;
  const db = await getDb();
  if (!db) return;
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS memberSafetyReports (
      id varchar(36) NOT NULL,
      reason varchar(16) NOT NULL,
      whoText varchar(200) NOT NULL,
      note varchar(500) NOT NULL,
      pagePath varchar(200) NOT NULL,
      held tinyint NOT NULL DEFAULT 0,
      heldUserId varchar(64) NULL,
      accusedEmail varchar(320) NULL,
      accusedName varchar(200) NULL,
      reporterUserId varchar(64) NULL,
      reporterEmail varchar(320) NULL,
      reporterIp varchar(64) NOT NULL,
      userAgent varchar(300) NOT NULL,
      createdAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id)
    )
  `);
  const extraColumns = [
    "ADD COLUMN held tinyint NOT NULL DEFAULT 0",
    "ADD COLUMN accusedEmail varchar(320) NULL",
    "ADD COLUMN accusedName varchar(200) NULL",
    "ADD COLUMN reporterEmail varchar(320) NULL",
    "ADD COLUMN reporterIp varchar(64) NOT NULL DEFAULT ''",
    "ADD COLUMN userAgent varchar(300) NOT NULL DEFAULT ''",
  ];
  for (const clause of extraColumns) {
    try {
      await db.execute(sql.raw(`ALTER TABLE memberSafetyReports ${clause}`));
    } catch {
      /* The column is already there. */
    }
  }
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS memberSafetyIntercepts (
      id varchar(36) NOT NULL,
      reason varchar(16) NOT NULL,
      channel varchar(32) NOT NULL,
      pagePath varchar(200) NOT NULL,
      audience varchar(40) NOT NULL,
      senderUserId varchar(64) NOT NULL,
      senderEmail varchar(320) NULL,
      senderName varchar(200) NULL,
      senderIp varchar(64) NOT NULL,
      userAgent varchar(300) NOT NULL,
      senderHeld tinyint NOT NULL DEFAULT 0,
      receiverUserId varchar(64) NULL,
      receiverEmail varchar(320) NULL,
      receiverName varchar(200) NULL,
      createdAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id)
    )
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS memberSafetyTurnover (
      id varchar(36) NOT NULL,
      senderName varchar(200) NOT NULL,
      senderEmail varchar(320) NOT NULL,
      receiverName varchar(200) NOT NULL,
      receiverEmail varchar(320) NOT NULL,
      turnedOverAt varchar(40) NOT NULL,
      authority varchar(160) NOT NULL,
      status varchar(16) NOT NULL,
      PRIMARY KEY (id)
    )
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS memberSafetySeals (
      id varchar(36) NOT NULL,
      ciphertext text NOT NULL,
      createdAt varchar(40) NOT NULL,
      PRIMARY KEY (id)
    )
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS memberSafetyHolds (
      userId varchar(64) NOT NULL,
      reason varchar(16) NOT NULL,
      createdAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (userId)
    )
  `);
}

async function rememberHold(userId: string, reason: SafetyReason): Promise<void> {
  heldUserIds.add(userId);
  if (skipPersistence()) return;
  const db = await getDb();
  if (!db) return;
  await ensureSafetyTables();
  await db.execute(sql`
    INSERT INTO memberSafetyHolds (userId, reason)
    VALUES (${userId}, ${reason})
    ON DUPLICATE KEY UPDATE reason = ${reason}
  `);
}

function clip(value: string | null | undefined, max: number): string {
  return sanitizeUserText(value ?? "", max);
}

function readSealKey(): Buffer | null {
  const raw = process.env.SAFETY_SEAL_KEY?.trim() ?? "";
  if (!raw) return null;
  if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, "hex");
  const decoded = Buffer.from(raw, "base64");
  return decoded.length === 32 ? decoded : null;
}

/** Ciphertext only. There is no function that opens this. */
function sealForAuthority(plain: Record<string, string>, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(plain), "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString("hex");
}

async function submitSealedPayload(ciphertext: string): Promise<"delivered" | "failed"> {
  const url = process.env.NCMEC_ESP_REPORT_URL?.trim() ?? "";
  const apiKey = process.env.NCMEC_ESP_API_KEY?.trim() ?? "";
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/octet-stream",
      },
      body: ciphertext,
      signal: AbortSignal.timeout(8000),
    });
    return response.ok ? "delivered" : "failed";
  } catch {
    return "failed";
  }
}

async function queueTurnover(input: {
  reason: "nudity" | "child";
  senderName: string | null;
  senderEmail: string | null;
  receiverName: string | null;
  receiverEmail: string | null;
  channel: string;
  page: string;
}): Promise<void> {
  const turnedOverAt = new Date().toISOString();
  const senderName = clip(input.senderName, 200);
  const senderEmail = clip(input.senderEmail, 320).toLowerCase();
  const receiverName = clip(input.receiverName, 200);
  const receiverEmail = clip(input.receiverEmail, 320).toLowerCase();
  const authority = input.reason === "child" ? CHILD_TURNOVER_AUTHORITY : NUDITY_TURNOVER_AUTHORITY;
  const channel = clip(input.channel, 32);
  const page = clip(input.page, 200);
  let status: TurnoverLedgerRow["status"] = "queued";
  const key = readSealKey();
  let ciphertext: string | null = null;
  if (key) {
    const contentType = input.reason === "child" ? "Child sexual exploitation" : "Nudity";
    ciphertext = sealForAuthority(
      { contentType, senderName, senderEmail, receiverName, receiverEmail, turnedOverAt, channel, page },
      key,
    );
    sealedPayloads.push(ciphertext);
    const ncmecReady = Boolean(
      process.env.NCMEC_ESP_REPORT_URL?.trim() && process.env.NCMEC_ESP_API_KEY?.trim(),
    );
    if (ncmecReady && !skipPersistence()) {
      status = await submitSealedPayload(ciphertext);
    }
  }
  const row: TurnoverLedgerRow = {
    senderName,
    senderEmail,
    receiverName,
    receiverEmail,
    turnedOverAt,
    authority,
    status,
  };
  turnoverLedger.push(row);
  if (skipPersistence()) return;
  const db = await getDb();
  if (!db) return;
  await ensureSafetyTables();
  await db.execute(sql`
    INSERT INTO memberSafetyTurnover (
      id, senderName, senderEmail, receiverName, receiverEmail, turnedOverAt, authority, status
    )
    VALUES (
      ${randomUUID()},
      ${row.senderName},
      ${row.senderEmail},
      ${row.receiverName},
      ${row.receiverEmail},
      ${row.turnedOverAt},
      ${row.authority},
      ${row.status}
    )
  `);
  if (ciphertext) {
    await db.execute(sql`
      INSERT INTO memberSafetySeals (id, ciphertext, createdAt)
      VALUES (${randomUUID()}, ${ciphertext}, ${row.turnedOverAt})
    `);
  }
}

export function listTurnoverLedgerForOwner(): TurnoverLedgerRow[] {
  return turnoverLedger.map((row) => ({
    senderName: row.senderName,
    senderEmail: row.senderEmail,
    receiverName: row.receiverName,
    receiverEmail: row.receiverEmail,
    turnedOverAt: row.turnedOverAt,
    authority: row.authority,
    status: row.status,
  }));
}

/** Test-only view of the sealed bytes. This does not open them. */
export function listSealedCiphertextForTests(): string[] {
  return [...sealedPayloads];
}

export async function fileMemberSafetyReport(params: {
  reason: SafetyReason;
  who: string;
  note: string;
  page: string;
  reporterUserId: string | null;
  reporterEmail: string | null;
  reporterName?: string | null;
  reporterIp: string;
  userAgent: string;
  lookupEmail?: (
    email: string,
  ) => Promise<{ id: number; email: string | null; name: string | null } | undefined>;
}): Promise<{ ok: true; held: boolean; message: string }> {
  const who = clip(params.who, 200);
  const note = clip(params.note, 500);
  const page = clip(params.page, 200);
  const reporterEmail = params.reporterEmail ? clip(params.reporterEmail, 320).toLowerCase() : null;
  const reporterIp = clip(params.reporterIp, 64) || "unknown";
  const userAgent = clip(params.userAgent, 300);
  let heldUserId: string | null = null;
  let accusedEmail: string | null = null;
  let accusedName: string | null = null;

  const email = who.includes("@") ? who.trim().toLowerCase() : "";
  if (email && params.reason !== "other" && !isOwnerEmail(email) && params.lookupEmail) {
    try {
      const found = await params.lookupEmail(email);
      if (found && !isOwnerEmail(found.email)) {
        heldUserId = String(found.id);
        accusedEmail = found.email ? clip(found.email, 320).toLowerCase() : email;
        accusedName = found.name ? clip(found.name, 200) : null;
        await rememberHold(heldUserId, params.reason);
      }
    } catch {
      heldUserId = null;
    }
  }

  const report: SafetyReport = {
    id: randomUUID(),
    reason: params.reason,
    who,
    note,
    page,
    held: Boolean(heldUserId),
    heldUserId,
    accusedEmail,
    accusedName,
    reporterUserId: params.reporterUserId,
    reporterEmail,
    reporterIp,
    userAgent,
    createdAt: new Date().toISOString(),
  };
  reports.push(report);

  if (!skipPersistence()) {
    const db = await getDb();
    if (db) {
      await ensureSafetyTables();
      await db.execute(sql`
        INSERT INTO memberSafetyReports (
          id, reason, whoText, note, pagePath, held, heldUserId, accusedEmail, accusedName,
          reporterUserId, reporterEmail, reporterIp, userAgent
        )
        VALUES (
          ${report.id},
          ${report.reason},
          ${report.who},
          ${report.note},
          ${report.page},
          ${report.held ? 1 : 0},
          ${report.heldUserId},
          ${report.accusedEmail},
          ${report.accusedName},
          ${report.reporterUserId},
          ${report.reporterEmail},
          ${report.reporterIp},
          ${report.userAgent}
        )
      `);
    }
  }

  if (params.reason === "nudity" || params.reason === "child") {
    const senderEmail = accusedEmail || email || "";
    const senderName = accusedName || (email ? "" : who);
    await queueTurnover({
      reason: params.reason,
      senderName,
      senderEmail,
      receiverName: params.reporterName ?? "",
      receiverEmail: reporterEmail ?? "",
      channel: "report",
      page,
    });
  }

  if (params.reason === "child") {
    return { ok: true, held: Boolean(heldUserId), message: CHILD_SAFETY_MESSAGE };
  }
  if (params.reason === "nudity") {
    return {
      ok: true,
      held: Boolean(heldUserId),
      message: heldUserId
        ? "We saved the report and stopped that account from posting. Nudity is not allowed."
        : "We saved the report. Send their account email if you want the account stopped now. Nudity is not allowed.",
    };
  }
  return { ok: true, held: false, message: "We saved the report." };
}

const CHANNEL_PAGE: Record<SafetyChannel, string> = {
  post: "/social",
  direct_message: "/social/messages",
  mail: "/social/mail",
  ai_chat: "/ai",
};

export async function recordSafetyIntercept(params: {
  reason: "nudity" | "child";
  channel: SafetyChannel;
  senderUserId: string;
  senderEmail: string | null;
  senderName: string | null;
  senderIp: string;
  userAgent: string;
  senderIsOwner: boolean;
  receiverUserId?: string | null;
  receiverEmail?: string | null;
  lookupReceiver?: () => Promise<
    { id: string; email: string | null; name: string | null } | undefined
  >;
}): Promise<SafetyIntercept> {
  const senderUserId = clip(params.senderUserId, 64);
  const addressedId = clip(params.receiverUserId, 64);
  const addressedEmail = params.receiverEmail ? clip(params.receiverEmail, 320).toLowerCase() : "";
  let receiverUserId: string | null = addressedId || null;
  let receiverEmail: string | null = addressedEmail || null;
  let receiverName: string | null = null;

  if (params.channel === "post" || params.channel === "ai_chat") {
    receiverUserId = null;
    receiverEmail = null;
  } else if (params.lookupReceiver) {
    try {
      const found = await params.lookupReceiver();
      if (found) {
        receiverUserId = clip(found.id, 64) || receiverUserId;
        receiverEmail = found.email ? clip(found.email, 320).toLowerCase() : receiverEmail;
        receiverName = found.name ? clip(found.name, 200) : null;
      }
    } catch {
      /* Keep the address we already have. */
    }
  }

  const hasReceiver = Boolean(receiverUserId || receiverEmail);
  const audience =
    params.channel === "post" || params.channel === "ai_chat" || !hasReceiver
      ? "no single receiver"
      : params.channel === "mail"
        ? "mail"
        : "direct message";
  if (audience === "no single receiver") {
    receiverUserId = null;
    receiverEmail = null;
    receiverName = null;
  }

  const senderHeld = Boolean(senderUserId) && !params.senderIsOwner && !isOwnerEmail(params.senderEmail);
  if (senderHeld) {
    await rememberHold(senderUserId, params.reason);
  }

  const row: SafetyIntercept = {
    id: randomUUID(),
    reason: params.reason,
    channel: params.channel,
    page: CHANNEL_PAGE[params.channel],
    audience,
    senderUserId: senderUserId || "unknown",
    senderEmail: params.senderEmail ? clip(params.senderEmail, 320).toLowerCase() : null,
    senderName: params.senderName ? clip(params.senderName, 200) : null,
    senderIp: clip(params.senderIp, 64) || "unknown",
    userAgent: clip(params.userAgent, 300),
    senderHeld,
    receiverUserId,
    receiverEmail,
    receiverName,
    createdAt: new Date().toISOString(),
  };
  intercepts.push(row);
  await queueTurnover({
    reason: params.reason,
    senderName: row.senderName,
    senderEmail: row.senderEmail,
    receiverName: row.receiverName,
    receiverEmail: row.receiverEmail,
    channel: row.channel,
    page: row.page,
  });

  if (!skipPersistence()) {
    const db = await getDb();
    if (db) {
      await ensureSafetyTables();
      await db.execute(sql`
        INSERT INTO memberSafetyIntercepts (
          id, reason, channel, pagePath, audience, senderUserId, senderEmail, senderName,
          senderIp, userAgent, senderHeld, receiverUserId, receiverEmail, receiverName
        )
        VALUES (
          ${row.id},
          ${row.reason},
          ${row.channel},
          ${row.page},
          ${row.audience},
          ${row.senderUserId},
          ${row.senderEmail},
          ${row.senderName},
          ${row.senderIp},
          ${row.userAgent},
          ${row.senderHeld ? 1 : 0},
          ${row.receiverUserId},
          ${row.receiverEmail},
          ${row.receiverName}
        )
      `);
    }
  }

  return row;
}

export function listSafetyReportsForTests(): SafetyReport[] {
  return [...reports];
}

export function listSafetyInterceptsForTests(): SafetyIntercept[] {
  return [...intercepts];
}

export { NUDITY_BLOCK_MESSAGE };
