/**
 * Saves the owner's free-texting list in MySQL so a restart brings it back.
 * Tests keep the in-memory copy and do not touch the database.
 */

import { sql } from "drizzle-orm";
import { getDb } from "../db";
import type { AccessGrant, PlatformFeature } from "./access-entitlements";

const FEATURES: PlatformFeature[] = ["ai_chat", "ai_learn", "ai_hive", "ai_sandbox"];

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

export async function ensureOwnerAccessTables(): Promise<void> {
  const db = await dbOrNull();
  if (!db) return;
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS ownerFreeTextGrants (
      id varchar(64) NOT NULL,
      userEmail varchar(320) NOT NULL,
      userId varchar(128) NULL,
      reason varchar(500) NULL,
      features varchar(80) NOT NULL,
      grantedAt varchar(40) NOT NULL,
      expiresAt varchar(40) NULL,
      revokedAt varchar(40) NULL,
      PRIMARY KEY (id)
    )
  `);
}

type GrantRow = {
  id: string;
  userEmail: string;
  userId: string | null;
  reason: string | null;
  features: string;
  grantedAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
};

function featuresFrom(raw: string): PlatformFeature[] {
  const picked = raw
    .split(",")
    .map((item) => item.trim())
    .filter((item): item is PlatformFeature => FEATURES.includes(item as PlatformFeature));
  return picked.length ? picked : [...FEATURES];
}

export async function saveAccessGrant(grant: AccessGrant): Promise<void> {
  const db = await dbOrNull();
  if (!db) return;
  try {
    await ensureOwnerAccessTables();
    if (!grant.revokedAt) {
      await db.execute(sql`
        UPDATE ownerFreeTextGrants
        SET revokedAt = ${grant.grantedAt}
        WHERE userEmail = ${grant.userEmail} AND revokedAt IS NULL AND id <> ${grant.id}
      `);
    }
    await db.execute(sql`
      INSERT INTO ownerFreeTextGrants (
        id, userEmail, userId, reason, features, grantedAt, expiresAt, revokedAt
      ) VALUES (
        ${grant.id},
        ${grant.userEmail},
        ${grant.userId ?? null},
        ${grant.reason ?? null},
        ${grant.features.join(",")},
        ${grant.grantedAt},
        ${grant.expiresAt ?? null},
        ${grant.revokedAt ?? null}
      )
      ON DUPLICATE KEY UPDATE
        userEmail = ${grant.userEmail},
        userId = ${grant.userId ?? null},
        reason = ${grant.reason ?? null},
        features = ${grant.features.join(",")},
        expiresAt = ${grant.expiresAt ?? null},
        revokedAt = ${grant.revokedAt ?? null}
    `);
  } catch {
    console.warn("[owner-access] could not save a free-texting grant");
  }
}

export async function loadAccessGrants(): Promise<AccessGrant[]> {
  const db = await dbOrNull();
  if (!db) return [];
  try {
    await ensureOwnerAccessTables();
    const result = await db.execute(sql`
      SELECT id, userEmail, userId, reason, features, grantedAt, expiresAt, revokedAt
      FROM ownerFreeTextGrants
      ORDER BY grantedAt ASC
    `);
    return rowsOf<GrantRow>(result).map((row) => ({
      id: row.id,
      userEmail: row.userEmail,
      userId: row.userId ?? undefined,
      reason: row.reason ?? undefined,
      features: featuresFrom(row.features),
      grantedAt: row.grantedAt,
      expiresAt: row.expiresAt ?? undefined,
      revokedAt: row.revokedAt ?? undefined,
      grantedBy: "platform_owner" as const,
    }));
  } catch {
    console.warn("[owner-access] could not load free-texting grants");
    return [];
  }
}
