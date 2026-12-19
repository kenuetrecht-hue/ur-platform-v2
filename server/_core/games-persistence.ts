/**
 * Saves published games, member drafts, weekly review slots, extra moves, and site requests in MySQL.
 * Tests keep the in-memory copy and do not touch the database.
 */

import { sql } from "drizzle-orm";
import { getDb } from "../db";
import type { PlayableGameOrigin, PlayableGameSpec } from "../../lib/match3-game-spec";
import { sanitizePlayableGameSpec } from "../../lib/match3-game-spec";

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

export type StoredExtraMoves = {
  userId: string;
  extraMoves: number;
};

export type StoredWeeklySlot = {
  weekId: string;
  idea: string;
  specJson: string;
  status: "review" | "published";
  builtAt: string;
  publishedAt: string | null;
};

export type StoredWebsiteRequest = {
  id: string;
  userId: string;
  brief: string;
  projectId: string;
  status: "draft" | "awaiting_owner" | "owner_approved" | "rejected";
  createdAt: string;
  publicUrl?: string | null;
};

export type StoredWaitingGameIdea = {
  id: string;
  idea: string;
  queuedAt: string;
};

export type StoredGameBuildControl = {
  buildingEnabled: boolean;
  approvedBuildsRemaining: number;
  lastBuiltAt: string | null;
  waiting: StoredWaitingGameIdea[];
};

type GameRow = {
  id: string;
  userId: string;
  title: string;
  description: string;
  specJson: string;
  origin: string;
  createdAt: string;
};

function asSpec(row: GameRow, origin: PlayableGameOrigin): PlayableGameSpec | null {
  try {
    const parsed = JSON.parse(row.specJson) as unknown;
    return sanitizePlayableGameSpec(parsed, {
      id: row.id,
      origin,
      createdAt: row.createdAt,
    });
  } catch {
    return null;
  }
}

export async function ensureGamesTables(): Promise<void> {
  const db = await dbOrNull();
  if (!db) return;
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS publishedGames (
      id varchar(64) NOT NULL,
      userId varchar(128) NOT NULL,
      title varchar(80) NOT NULL,
      description varchar(400) NOT NULL,
      specJson text NOT NULL,
      origin varchar(16) NOT NULL,
      createdAt varchar(40) NOT NULL,
      PRIMARY KEY (id)
    )
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS memberGameDrafts (
      id varchar(64) NOT NULL,
      userId varchar(128) NOT NULL,
      title varchar(80) NOT NULL,
      description varchar(400) NOT NULL,
      specJson text NOT NULL,
      origin varchar(16) NOT NULL,
      createdAt varchar(40) NOT NULL,
      PRIMARY KEY (id),
      KEY memberGameDrafts_user (userId)
    )
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS gameExtraMoves (
      userId varchar(128) NOT NULL,
      extraMoves int NOT NULL,
      PRIMARY KEY (userId)
    )
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS weeklyGameSlots (
      weekId varchar(16) NOT NULL,
      idea varchar(400) NOT NULL,
      specJson text NOT NULL,
      status varchar(16) NOT NULL,
      builtAt varchar(40) NOT NULL,
      publishedAt varchar(40) NULL,
      PRIMARY KEY (weekId)
    )
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS websiteBuildRequests (
      id varchar(64) NOT NULL,
      userId varchar(128) NOT NULL,
      brief varchar(400) NOT NULL,
      projectId varchar(128) NOT NULL,
      status varchar(24) NOT NULL,
      createdAt varchar(40) NOT NULL,
      publicUrl varchar(400) NULL,
      PRIMARY KEY (id),
      KEY websiteBuildRequests_user (userId)
    )
  `);
  try {
    await db.execute(sql`ALTER TABLE websiteBuildRequests ADD COLUMN publicUrl varchar(400) NULL`);
  } catch {
    /* column already exists */
  }
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS gameBuildControl (
      id varchar(16) NOT NULL,
      buildingEnabled tinyint NOT NULL,
      approvedBuildsRemaining int NOT NULL,
      lastBuiltAt varchar(40) NULL,
      waitingJson text NOT NULL,
      PRIMARY KEY (id)
    )
  `);
}

function specRow(spec: PlayableGameSpec, userId: string) {
  return {
    id: spec.id,
    userId,
    title: spec.title,
    description: spec.description,
    specJson: JSON.stringify(spec),
    origin: spec.origin,
    createdAt: spec.createdAt,
  };
}

export async function savePublishedGame(spec: PlayableGameSpec, userId: string): Promise<void> {
  const db = await dbOrNull();
  if (!db) return;
  try {
    await ensureGamesTables();
    const row = specRow(spec, userId);
    await db.execute(sql`
      INSERT INTO publishedGames (
        id, userId, title, description, specJson, origin, createdAt
      ) VALUES (
        ${row.id}, ${row.userId}, ${row.title}, ${row.description}, ${row.specJson}, ${row.origin}, ${row.createdAt}
      )
      ON DUPLICATE KEY UPDATE
        userId = VALUES(userId),
        title = VALUES(title),
        description = VALUES(description),
        specJson = VALUES(specJson),
        origin = VALUES(origin),
        createdAt = VALUES(createdAt)
    `);
  } catch (error) {
    console.warn("[games] save published failed", error instanceof Error ? error.message : "unknown");
  }
}

export async function loadPublishedGames(): Promise<PlayableGameSpec[]> {
  const db = await dbOrNull();
  if (!db) return [];
  try {
    await ensureGamesTables();
    const result = await db.execute(sql`SELECT * FROM publishedGames`);
    return rowsOf<GameRow>(result)
      .map((row) => asSpec(row, "owner"))
      .filter((row): row is PlayableGameSpec => row !== null);
  } catch (error) {
    console.warn("[games] load published failed", error instanceof Error ? error.message : "unknown");
    return [];
  }
}

export async function saveMemberGameDraft(spec: PlayableGameSpec, userId: string): Promise<void> {
  const db = await dbOrNull();
  if (!db) return;
  try {
    await ensureGamesTables();
    const row = specRow(spec, userId);
    await db.execute(sql`
      INSERT INTO memberGameDrafts (
        id, userId, title, description, specJson, origin, createdAt
      ) VALUES (
        ${row.id}, ${row.userId}, ${row.title}, ${row.description}, ${row.specJson}, ${row.origin}, ${row.createdAt}
      )
      ON DUPLICATE KEY UPDATE
        title = VALUES(title),
        description = VALUES(description),
        specJson = VALUES(specJson)
    `);
  } catch (error) {
    console.warn("[games] save draft failed", error instanceof Error ? error.message : "unknown");
  }
}

export async function loadMemberGameDrafts(): Promise<Array<{ userId: string; spec: PlayableGameSpec }>> {
  const db = await dbOrNull();
  if (!db) return [];
  try {
    await ensureGamesTables();
    const result = await db.execute(sql`SELECT * FROM memberGameDrafts`);
    return rowsOf<GameRow>(result)
      .map((row) => {
        const spec = asSpec(row, "member");
        return spec ? { userId: row.userId, spec } : null;
      })
      .filter((row): row is { userId: string; spec: PlayableGameSpec } => row !== null);
  } catch (error) {
    console.warn("[games] load drafts failed", error instanceof Error ? error.message : "unknown");
    return [];
  }
}

export async function saveGameExtraMoves(row: StoredExtraMoves): Promise<void> {
  const db = await dbOrNull();
  if (!db) return;
  try {
    await ensureGamesTables();
    await db.execute(sql`
      INSERT INTO gameExtraMoves (userId, extraMoves)
      VALUES (${row.userId}, ${row.extraMoves})
      ON DUPLICATE KEY UPDATE extraMoves = VALUES(extraMoves)
    `);
  } catch (error) {
    console.warn("[games] save extra moves failed", error instanceof Error ? error.message : "unknown");
  }
}

export async function loadGameExtraMoves(): Promise<StoredExtraMoves[]> {
  const db = await dbOrNull();
  if (!db) return [];
  try {
    await ensureGamesTables();
    const result = await db.execute(sql`SELECT * FROM gameExtraMoves`);
    return rowsOf<StoredExtraMoves>(result).filter((row) => Number.isFinite(row.extraMoves));
  } catch (error) {
    console.warn("[games] load extra moves failed", error instanceof Error ? error.message : "unknown");
    return [];
  }
}

export async function saveWeeklyGameSlot(slot: StoredWeeklySlot): Promise<void> {
  const db = await dbOrNull();
  if (!db) return;
  try {
    await ensureGamesTables();
    await db.execute(sql`
      INSERT INTO weeklyGameSlots (weekId, idea, specJson, status, builtAt, publishedAt)
      VALUES (${slot.weekId}, ${slot.idea}, ${slot.specJson}, ${slot.status}, ${slot.builtAt}, ${slot.publishedAt})
      ON DUPLICATE KEY UPDATE
        idea = VALUES(idea),
        specJson = VALUES(specJson),
        status = VALUES(status),
        builtAt = VALUES(builtAt),
        publishedAt = VALUES(publishedAt)
    `);
  } catch (error) {
    console.warn("[games] save weekly slot failed", error instanceof Error ? error.message : "unknown");
  }
}

export async function loadWeeklyGameSlots(): Promise<StoredWeeklySlot[]> {
  const db = await dbOrNull();
  if (!db) return [];
  try {
    await ensureGamesTables();
    const result = await db.execute(sql`SELECT * FROM weeklyGameSlots`);
    return rowsOf<StoredWeeklySlot>(result).filter(
      (row) => row.status === "review" || row.status === "published",
    );
  } catch (error) {
    console.warn("[games] load weekly slots failed", error instanceof Error ? error.message : "unknown");
    return [];
  }
}

export async function saveWebsiteBuildRequest(row: StoredWebsiteRequest): Promise<void> {
  const db = await dbOrNull();
  if (!db) return;
  try {
    await ensureGamesTables();
    await db.execute(sql`
      INSERT INTO websiteBuildRequests (id, userId, brief, projectId, status, createdAt, publicUrl)
      VALUES (${row.id}, ${row.userId}, ${row.brief}, ${row.projectId}, ${row.status}, ${row.createdAt}, ${row.publicUrl ?? null})
      ON DUPLICATE KEY UPDATE
        brief = VALUES(brief),
        projectId = VALUES(projectId),
        status = VALUES(status),
        publicUrl = VALUES(publicUrl)
    `);
  } catch (error) {
    console.warn("[games] save site request failed", error instanceof Error ? error.message : "unknown");
  }
}

export async function loadWebsiteBuildRequests(): Promise<StoredWebsiteRequest[]> {
  const db = await dbOrNull();
  if (!db) return [];
  try {
    await ensureGamesTables();
    const result = await db.execute(sql`SELECT * FROM websiteBuildRequests`);
    return rowsOf<StoredWebsiteRequest>(result);
  } catch (error) {
    console.warn("[games] load site requests failed", error instanceof Error ? error.message : "unknown");
    return [];
  }
}

type ControlRow = {
  id: string;
  buildingEnabled: number;
  approvedBuildsRemaining: number;
  lastBuiltAt: string | null;
  waitingJson: string;
};

export async function saveGameBuildControl(row: StoredGameBuildControl): Promise<void> {
  const db = await dbOrNull();
  if (!db) return;
  try {
    await ensureGamesTables();
    const waitingJson = JSON.stringify(row.waiting);
    await db.execute(sql`
      INSERT INTO gameBuildControl (id, buildingEnabled, approvedBuildsRemaining, lastBuiltAt, waitingJson)
      VALUES ('owner', ${row.buildingEnabled ? 1 : 0}, ${row.approvedBuildsRemaining}, ${row.lastBuiltAt}, ${waitingJson})
      ON DUPLICATE KEY UPDATE
        buildingEnabled = VALUES(buildingEnabled),
        approvedBuildsRemaining = VALUES(approvedBuildsRemaining),
        lastBuiltAt = VALUES(lastBuiltAt),
        waitingJson = VALUES(waitingJson)
    `);
  } catch (error) {
    console.warn("[games] save build control failed", error instanceof Error ? error.message : "unknown");
  }
}

export async function loadGameBuildControl(): Promise<StoredGameBuildControl | null> {
  const db = await dbOrNull();
  if (!db) return null;
  try {
    await ensureGamesTables();
    const result = await db.execute(sql`SELECT * FROM gameBuildControl WHERE id = 'owner' LIMIT 1`);
    const row = rowsOf<ControlRow>(result)[0];
    if (!row) return null;
    let waiting: StoredWaitingGameIdea[] = [];
    try {
      const parsed = JSON.parse(row.waitingJson) as unknown;
      if (Array.isArray(parsed)) {
        waiting = parsed.filter(
          (item): item is StoredWaitingGameIdea =>
            Boolean(item) &&
            typeof item === "object" &&
            typeof (item as StoredWaitingGameIdea).id === "string" &&
            typeof (item as StoredWaitingGameIdea).idea === "string",
        );
      }
    } catch {
      waiting = [];
    }
    return {
      buildingEnabled: row.buildingEnabled === 1,
      approvedBuildsRemaining: row.approvedBuildsRemaining,
      lastBuiltAt: row.lastBuiltAt,
      waiting,
    };
  } catch (error) {
    console.warn("[games] load build control failed", error instanceof Error ? error.message : "unknown");
    return null;
  }
}
