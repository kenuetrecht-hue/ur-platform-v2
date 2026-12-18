/**
 * Saves paid day, week, month, and year memberships in MySQL.
 * Stripe still holds the payment. This is the site's copy, so a restart
 * still knows who paid. Tests keep the in-memory copy and do not touch the database.
 */

import { sql } from "drizzle-orm";
import { getDb } from "../db";
import type { PaidMembership } from "./access-entitlements";

const PLANS = ["day", "week", "month", "year"] as const;
const SOURCES = ["stripe", "manual"] as const;

function skipPersistence(): boolean {
  return process.env.VITEST === "true" || process.env.NODE_ENV === "test";
}

function rowsOf<T>(result: unknown): T[] {
  const list = result as unknown as T[][];
  return Array.isArray(list?.[0]) ? list[0] : [];
}

async function dbOrNull() {
  if (skipPersistence()) return null;
  return getDb();
}

export async function ensurePaidMembershipTable(): Promise<void> {
  const db = await dbOrNull();
  if (!db) return;
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS paidMemberships (
      id varchar(64) NOT NULL,
      userId varchar(128) NOT NULL,
      userEmail varchar(320) NOT NULL,
      plan varchar(16) NOT NULL,
      startedAt varchar(40) NOT NULL,
      expiresAt varchar(40) NOT NULL,
      source varchar(16) NOT NULL,
      active tinyint NOT NULL,
      PRIMARY KEY (id),
      KEY paidMemberships_email (userEmail)
    )
  `);
}

type MembershipRow = {
  id: string;
  userId: string;
  userEmail: string;
  plan: string;
  startedAt: string;
  expiresAt: string;
  source: string;
  active: number;
};

function asMembership(row: MembershipRow): PaidMembership | null {
  if (!(PLANS as readonly string[]).includes(row.plan)) return null;
  if (!(SOURCES as readonly string[]).includes(row.source)) return null;
  return {
    id: row.id,
    userId: row.userId,
    userEmail: row.userEmail,
    plan: row.plan as PaidMembership["plan"],
    startedAt: row.startedAt,
    expiresAt: row.expiresAt,
    source: row.source as PaidMembership["source"],
    active: row.active === 1,
  };
}

export async function savePaidMembership(membership: PaidMembership): Promise<void> {
  const db = await dbOrNull();
  if (!db) return;
  try {
    await ensurePaidMembershipTable();
    await db.execute(sql`
      INSERT INTO paidMemberships (
        id, userId, userEmail, plan, startedAt, expiresAt, source, active
      ) VALUES (
        ${membership.id},
        ${membership.userId},
        ${membership.userEmail},
        ${membership.plan},
        ${membership.startedAt},
        ${membership.expiresAt},
        ${membership.source},
        ${membership.active ? 1 : 0}
      )
      ON DUPLICATE KEY UPDATE
        userId = VALUES(userId),
        userEmail = VALUES(userEmail),
        plan = VALUES(plan),
        startedAt = VALUES(startedAt),
        expiresAt = VALUES(expiresAt),
        source = VALUES(source),
        active = VALUES(active)
    `);
  } catch (error) {
    console.warn("[membership] save failed", error instanceof Error ? error.message : "unknown");
  }
}

export async function loadPaidMemberships(): Promise<PaidMembership[]> {
  const db = await dbOrNull();
  if (!db) return [];
  try {
    await ensurePaidMembershipTable();
    const result = await db.execute(sql`SELECT * FROM paidMemberships`);
    return rowsOf<MembershipRow>(result)
      .map(asMembership)
      .filter((row): row is PaidMembership => row !== null);
  } catch (error) {
    console.warn("[membership] load failed", error instanceof Error ? error.message : "unknown");
    return [];
  }
}
