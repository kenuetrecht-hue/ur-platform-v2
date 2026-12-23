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
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS memberTableGames (
      userId varchar(128) NOT NULL,
      gameId varchar(32) NOT NULL,
      stateJson text NOT NULL,
      viewTab varchar(8) NOT NULL,
      updatedAt varchar(40) NOT NULL,
      PRIMARY KEY (userId, gameId)
    )
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS memberTableGamesUi (
      userId varchar(128) NOT NULL,
      selectedTab varchar(32) NOT NULL,
      updatedAt varchar(40) NOT NULL,
      PRIMARY KEY (userId)
    )
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS sharedGameTables (
      id varchar(64) NOT NULL,
      gameId varchar(32) NOT NULL,
      hostUserId varchar(128) NOT NULL,
      payloadJson text NOT NULL,
      updatedAt varchar(40) NOT NULL,
      PRIMARY KEY (id),
      KEY sharedGameTables_host (hostUserId)
    )
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS sharedGameInvites (
      id varchar(64) NOT NULL,
      tableId varchar(64) NOT NULL,
      gameId varchar(32) NOT NULL,
      fromUserId varchar(128) NOT NULL,
      toUserId varchar(128) NOT NULL,
      seat int NOT NULL,
      status varchar(16) NOT NULL,
      createdAt varchar(40) NOT NULL,
      PRIMARY KEY (id),
      KEY sharedGameInvites_to (toUserId),
      KEY sharedGameInvites_table (tableId)
    )
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS memberTableSeatLooks (
      userId varchar(128) NOT NULL,
      kind varchar(16) NOT NULL,
      photoUrl varchar(400) NULL,
      avatarId varchar(64) NULL,
      chosen tinyint NOT NULL DEFAULT 1,
      updatedAt varchar(40) NOT NULL,
      PRIMARY KEY (userId)
    )
  `);
  try {
    await db.execute(sql`ALTER TABLE memberTableSeatLooks ADD COLUMN chosen tinyint NOT NULL DEFAULT 1`);
  } catch {
    /* column already exists */
  }
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS tableAvatarShop (
      id varchar(16) NOT NULL,
      payloadJson text NOT NULL,
      updatedAt varchar(40) NOT NULL,
      PRIMARY KEY (id)
    )
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS memberTableAvatars (
      userId varchar(128) NOT NULL,
      avatarId varchar(64) NOT NULL,
      name varchar(80) NOT NULL,
      imageUrl varchar(400) NOT NULL,
      boughtAt varchar(40) NOT NULL,
      PRIMARY KEY (userId, avatarId)
    )
  `);
}

export type StoredTableGame = {
  userId: string;
  gameId: string;
  stateJson: string;
  viewTab: string;
  updatedAt: string;
};

export type StoredTableGamesUi = {
  userId: string;
  selectedTab: string;
  updatedAt: string;
};

export async function saveMemberTableGame(row: StoredTableGame): Promise<void> {
  const db = await dbOrNull();
  if (!db) return;
  try {
    await ensureGamesTables();
    await db.execute(sql`
      INSERT INTO memberTableGames (userId, gameId, stateJson, viewTab, updatedAt)
      VALUES (${row.userId}, ${row.gameId}, ${row.stateJson}, ${row.viewTab}, ${row.updatedAt})
      ON DUPLICATE KEY UPDATE
        stateJson = VALUES(stateJson),
        viewTab = VALUES(viewTab),
        updatedAt = VALUES(updatedAt)
    `);
  } catch (error) {
    console.warn("[games] save table game failed", error instanceof Error ? error.message : "unknown");
  }
}

export async function loadMemberTableGames(): Promise<StoredTableGame[]> {
  const db = await dbOrNull();
  if (!db) return [];
  try {
    await ensureGamesTables();
    const result = await db.execute(sql`SELECT * FROM memberTableGames`);
    return rowsOf<StoredTableGame>(result).filter(
      (row) => typeof row.userId === "string" && typeof row.gameId === "string" && typeof row.stateJson === "string",
    );
  } catch (error) {
    console.warn("[games] load table games failed", error instanceof Error ? error.message : "unknown");
    return [];
  }
}

export async function saveMemberTableGamesUi(row: StoredTableGamesUi): Promise<void> {
  const db = await dbOrNull();
  if (!db) return;
  try {
    await ensureGamesTables();
    await db.execute(sql`
      INSERT INTO memberTableGamesUi (userId, selectedTab, updatedAt)
      VALUES (${row.userId}, ${row.selectedTab}, ${row.updatedAt})
      ON DUPLICATE KEY UPDATE
        selectedTab = VALUES(selectedTab),
        updatedAt = VALUES(updatedAt)
    `);
  } catch (error) {
    console.warn("[games] save table ui failed", error instanceof Error ? error.message : "unknown");
  }
}

export type StoredSharedGameTable = {
  id: string;
  gameId: string;
  hostUserId: string;
  payloadJson: string;
  updatedAt: string;
};

export type StoredSharedGameInvite = {
  id: string;
  tableId: string;
  gameId: string;
  fromUserId: string;
  toUserId: string;
  seat: number;
  status: string;
  createdAt: string;
};

export async function saveSharedGameTable(row: StoredSharedGameTable): Promise<void> {
  const db = await dbOrNull();
  if (!db) return;
  try {
    await ensureGamesTables();
    await db.execute(sql`
      INSERT INTO sharedGameTables (id, gameId, hostUserId, payloadJson, updatedAt)
      VALUES (${row.id}, ${row.gameId}, ${row.hostUserId}, ${row.payloadJson}, ${row.updatedAt})
      ON DUPLICATE KEY UPDATE
        payloadJson = VALUES(payloadJson),
        updatedAt = VALUES(updatedAt)
    `);
  } catch (error) {
    console.warn("[games] save shared table failed", error instanceof Error ? error.message : "unknown");
  }
}

export async function loadSharedGameTables(): Promise<StoredSharedGameTable[]> {
  const db = await dbOrNull();
  if (!db) return [];
  try {
    await ensureGamesTables();
    const result = await db.execute(sql`SELECT * FROM sharedGameTables`);
    return rowsOf<StoredSharedGameTable>(result).filter(
      (row) => typeof row.id === "string" && typeof row.payloadJson === "string",
    );
  } catch (error) {
    console.warn("[games] load shared tables failed", error instanceof Error ? error.message : "unknown");
    return [];
  }
}

export async function saveSharedGameInvite(row: StoredSharedGameInvite): Promise<void> {
  const db = await dbOrNull();
  if (!db) return;
  try {
    await ensureGamesTables();
    await db.execute(sql`
      INSERT INTO sharedGameInvites (id, tableId, gameId, fromUserId, toUserId, seat, status, createdAt)
      VALUES (${row.id}, ${row.tableId}, ${row.gameId}, ${row.fromUserId}, ${row.toUserId}, ${row.seat}, ${row.status}, ${row.createdAt})
      ON DUPLICATE KEY UPDATE
        status = VALUES(status),
        seat = VALUES(seat)
    `);
  } catch (error) {
    console.warn("[games] save table invite failed", error instanceof Error ? error.message : "unknown");
  }
}

export async function loadSharedGameInvites(): Promise<StoredSharedGameInvite[]> {
  const db = await dbOrNull();
  if (!db) return [];
  try {
    await ensureGamesTables();
    const result = await db.execute(sql`SELECT * FROM sharedGameInvites`);
    return rowsOf<StoredSharedGameInvite>(result).filter(
      (row) => typeof row.id === "string" && typeof row.tableId === "string",
    );
  } catch (error) {
    console.warn("[games] load table invites failed", error instanceof Error ? error.message : "unknown");
    return [];
  }
}

export type StoredTableSeatLook = {
  userId: string;
  kind: string;
  photoUrl: string | null;
  avatarId: string | null;
  chosen: number | boolean;
  updatedAt: string;
};

export type StoredTableAvatarShop = {
  id: string;
  payloadJson: string;
  updatedAt: string;
};

export type StoredMemberTableAvatar = {
  userId: string;
  avatarId: string;
  name: string;
  imageUrl: string;
  boughtAt: string;
};

export async function saveMemberTableSeatLook(row: StoredTableSeatLook): Promise<void> {
  const db = await dbOrNull();
  if (!db) return;
  try {
    await ensureGamesTables();
    await db.execute(sql`
      INSERT INTO memberTableSeatLooks (userId, kind, photoUrl, avatarId, chosen, updatedAt)
      VALUES (${row.userId}, ${row.kind}, ${row.photoUrl}, ${row.avatarId}, ${row.chosen ? 1 : 0}, ${row.updatedAt})
      ON DUPLICATE KEY UPDATE
        kind = VALUES(kind),
        photoUrl = VALUES(photoUrl),
        avatarId = VALUES(avatarId),
        chosen = VALUES(chosen),
        updatedAt = VALUES(updatedAt)
    `);
  } catch (error) {
    console.warn("[games] save seat look failed", error instanceof Error ? error.message : "unknown");
  }
}

export async function loadMemberTableSeatLooks(): Promise<StoredTableSeatLook[]> {
  const db = await dbOrNull();
  if (!db) return [];
  try {
    await ensureGamesTables();
    const result = await db.execute(sql`SELECT * FROM memberTableSeatLooks`);
    return rowsOf<StoredTableSeatLook>(result).filter((row) => typeof row.userId === "string");
  } catch (error) {
    console.warn("[games] load seat looks failed", error instanceof Error ? error.message : "unknown");
    return [];
  }
}

export async function saveTableAvatarShop(row: StoredTableAvatarShop): Promise<void> {
  const db = await dbOrNull();
  if (!db) return;
  try {
    await ensureGamesTables();
    await db.execute(sql`
      INSERT INTO tableAvatarShop (id, payloadJson, updatedAt)
      VALUES (${row.id}, ${row.payloadJson}, ${row.updatedAt})
      ON DUPLICATE KEY UPDATE
        payloadJson = VALUES(payloadJson),
        updatedAt = VALUES(updatedAt)
    `);
  } catch (error) {
    console.warn("[games] save avatar shop failed", error instanceof Error ? error.message : "unknown");
  }
}

export async function loadTableAvatarShop(): Promise<StoredTableAvatarShop | null> {
  const db = await dbOrNull();
  if (!db) return null;
  try {
    await ensureGamesTables();
    const result = await db.execute(sql`SELECT * FROM tableAvatarShop WHERE id = ${"current"} LIMIT 1`);
    return rowsOf<StoredTableAvatarShop>(result)[0] ?? null;
  } catch (error) {
    console.warn("[games] load avatar shop failed", error instanceof Error ? error.message : "unknown");
    return null;
  }
}

export async function saveMemberTableAvatar(row: StoredMemberTableAvatar): Promise<void> {
  const db = await dbOrNull();
  if (!db) return;
  try {
    await ensureGamesTables();
    await db.execute(sql`
      INSERT INTO memberTableAvatars (userId, avatarId, name, imageUrl, boughtAt)
      VALUES (${row.userId}, ${row.avatarId}, ${row.name}, ${row.imageUrl}, ${row.boughtAt})
      ON DUPLICATE KEY UPDATE
        name = VALUES(name),
        imageUrl = VALUES(imageUrl)
    `);
  } catch (error) {
    console.warn("[games] save owned avatar failed", error instanceof Error ? error.message : "unknown");
  }
}

export async function loadMemberTableAvatars(): Promise<StoredMemberTableAvatar[]> {
  const db = await dbOrNull();
  if (!db) return [];
  try {
    await ensureGamesTables();
    const result = await db.execute(sql`SELECT * FROM memberTableAvatars`);
    return rowsOf<StoredMemberTableAvatar>(result).filter(
      (row) => typeof row.userId === "string" && typeof row.avatarId === "string",
    );
  } catch (error) {
    console.warn("[games] load owned avatars failed", error instanceof Error ? error.message : "unknown");
    return [];
  }
}

export async function loadMemberTableGamesUi(): Promise<StoredTableGamesUi[]> {
  const db = await dbOrNull();
  if (!db) return [];
  try {
    await ensureGamesTables();
    const result = await db.execute(sql`SELECT * FROM memberTableGamesUi`);
    return rowsOf<StoredTableGamesUi>(result).filter(
      (row) => typeof row.userId === "string" && typeof row.selectedTab === "string",
    );
  } catch (error) {
    console.warn("[games] load table ui failed", error instanceof Error ? error.message : "unknown");
    return [];
  }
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
