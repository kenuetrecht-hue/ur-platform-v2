/**
 * Saves which AIs a person hid from their feed, so a restart keeps that choice.
 * Tests keep the in-memory copy and do not touch the database.
 */

import { sql } from "drizzle-orm";
import { getDb } from "../db";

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

export async function ensureAiFeedMuteTable(): Promise<void> {
  const db = await dbOrNull();
  if (!db) return;
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS aiFeedMutes (
      userId varchar(128) NOT NULL,
      creatorAiId varchar(64) NOT NULL,
      mutedAt varchar(40) NOT NULL,
      PRIMARY KEY (userId, creatorAiId)
    )
  `);
}

export async function saveAiFeedMute(params: {
  userId: string;
  creatorAiId: string;
  muted: boolean;
}): Promise<void> {
  const db = await dbOrNull();
  if (!db) return;
  try {
    await ensureAiFeedMuteTable();
    if (!params.muted) {
      await db.execute(sql`
        DELETE FROM aiFeedMutes
        WHERE userId = ${params.userId} AND creatorAiId = ${params.creatorAiId}
      `);
      return;
    }
    const mutedAt = new Date().toISOString();
    await db.execute(sql`
      INSERT INTO aiFeedMutes (userId, creatorAiId, mutedAt)
      VALUES (${params.userId}, ${params.creatorAiId}, ${mutedAt})
      ON DUPLICATE KEY UPDATE mutedAt = ${mutedAt}
    `);
  } catch {
    console.warn("[ai-feed] could not save a hidden AI");
  }
}

export async function loadAiFeedMutes(): Promise<Array<{ userId: string; creatorAiId: string }>> {
  const db = await dbOrNull();
  if (!db) return [];
  try {
    await ensureAiFeedMuteTable();
    const result = await db.execute(sql`SELECT userId, creatorAiId FROM aiFeedMutes`);
    return rowsOf<{ userId: string; creatorAiId: string }>(result);
  } catch {
    console.warn("[ai-feed] could not load hidden AIs");
    return [];
  }
}
