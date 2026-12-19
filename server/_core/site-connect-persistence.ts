/**
 * MySQL copies of GitHub/host connections and website notification choices.
 * Tests keep memory only.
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

export type StoredSiteConnection = {
  userId: string;
  githubLogin: string;
  githubTokenSealed: string;
  hostKind: "none" | "github-pages";
  hostRepo: string;
  hostUrl: string;
  updatedAt: string;
};

export type StoredNotificationChoice = {
  userId: string;
  choice: "yes" | "no";
  updatedAt: string;
};

export async function ensureSiteConnectTables(): Promise<void> {
  const db = await dbOrNull();
  if (!db) return;
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS siteHostConnections (
      userId varchar(128) NOT NULL,
      githubLogin varchar(120) NOT NULL,
      githubTokenSealed text NOT NULL,
      hostKind varchar(32) NOT NULL,
      hostRepo varchar(200) NOT NULL,
      hostUrl varchar(400) NOT NULL,
      updatedAt varchar(40) NOT NULL,
      PRIMARY KEY (userId)
    )
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS websiteNotificationChoices (
      userId varchar(128) NOT NULL,
      choice varchar(8) NOT NULL,
      updatedAt varchar(40) NOT NULL,
      PRIMARY KEY (userId)
    )
  `);
}

export async function saveSiteConnection(row: StoredSiteConnection): Promise<void> {
  const db = await dbOrNull();
  if (!db) return;
  try {
    await ensureSiteConnectTables();
    await db.execute(sql`
      INSERT INTO siteHostConnections (
        userId, githubLogin, githubTokenSealed, hostKind, hostRepo, hostUrl, updatedAt
      ) VALUES (
        ${row.userId}, ${row.githubLogin}, ${row.githubTokenSealed}, ${row.hostKind},
        ${row.hostRepo}, ${row.hostUrl}, ${row.updatedAt}
      )
      ON DUPLICATE KEY UPDATE
        githubLogin = VALUES(githubLogin),
        githubTokenSealed = VALUES(githubTokenSealed),
        hostKind = VALUES(hostKind),
        hostRepo = VALUES(hostRepo),
        hostUrl = VALUES(hostUrl),
        updatedAt = VALUES(updatedAt)
    `);
  } catch (error) {
    console.warn("[site-connect] save failed", error instanceof Error ? error.message : "unknown");
  }
}

export async function deleteSiteConnection(userId: string): Promise<void> {
  const db = await dbOrNull();
  if (!db) return;
  try {
    await ensureSiteConnectTables();
    await db.execute(sql`DELETE FROM siteHostConnections WHERE userId = ${userId}`);
  } catch (error) {
    console.warn("[site-connect] delete failed", error instanceof Error ? error.message : "unknown");
  }
}

export async function loadSiteConnections(): Promise<StoredSiteConnection[]> {
  const db = await dbOrNull();
  if (!db) return [];
  try {
    await ensureSiteConnectTables();
    const result = await db.execute(sql`SELECT * FROM siteHostConnections`);
    return rowsOf<StoredSiteConnection>(result).filter((row) => row.userId && row.githubTokenSealed);
  } catch (error) {
    console.warn("[site-connect] load failed", error instanceof Error ? error.message : "unknown");
    return [];
  }
}

export async function saveNotificationChoice(row: StoredNotificationChoice): Promise<void> {
  const db = await dbOrNull();
  if (!db) return;
  try {
    await ensureSiteConnectTables();
    await db.execute(sql`
      INSERT INTO websiteNotificationChoices (userId, choice, updatedAt)
      VALUES (${row.userId}, ${row.choice}, ${row.updatedAt})
      ON DUPLICATE KEY UPDATE choice = VALUES(choice), updatedAt = VALUES(updatedAt)
    `);
  } catch (error) {
    console.warn("[notify-choice] save failed", error instanceof Error ? error.message : "unknown");
  }
}

export async function loadNotificationChoices(): Promise<StoredNotificationChoice[]> {
  const db = await dbOrNull();
  if (!db) return [];
  try {
    await ensureSiteConnectTables();
    const result = await db.execute(sql`SELECT * FROM websiteNotificationChoices`);
    return rowsOf<StoredNotificationChoice>(result).filter(
      (row) => row.userId && (row.choice === "yes" || row.choice === "no"),
    );
  } catch (error) {
    console.warn("[notify-choice] load failed", error instanceof Error ? error.message : "unknown");
    return [];
  }
}
