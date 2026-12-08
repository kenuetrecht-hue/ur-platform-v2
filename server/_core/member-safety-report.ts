/**
 * A member report. Child-safety reports never store a picture.
 * Nudity and child-safety reports hold the named account so they cannot keep posting.
 */

import { randomUUID } from "crypto";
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

const reports: SafetyReport[] = [];
const heldUserIds = new Set<string>();

function skipPersistence(): boolean {
  return process.env.VITEST === "true" || process.env.NODE_ENV === "test";
}

export function _resetMemberSafetyForTests(): void {
  reports.length = 0;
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

export async function fileMemberSafetyReport(params: {
  reason: SafetyReason;
  who: string;
  note: string;
  page: string;
  reporterUserId: string | null;
  reporterEmail: string | null;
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

export function listSafetyReportsForTests(): SafetyReport[] {
  return [...reports];
}

export { NUDITY_BLOCK_MESSAGE };
