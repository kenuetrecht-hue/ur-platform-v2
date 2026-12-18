/**
 * Saves member-feed pictures and videos in MySQL, in pieces, so a restart
 * can put the file back. The disk copy is what the site serves. Tests keep
 * an in-memory copy and do not touch the database.
 */

import fs from "fs";
import path from "path";
import { sql } from "drizzle-orm";
import { getDb } from "../db";

export const MEDIA_CHUNK_BYTES = 4_000_000;

const TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "video/mp4",
  "video/quicktime",
  "video/webm",
]);

export type StoredFeedMedia = {
  contentType: string;
  extension: string;
  bytes: Buffer;
};

type MemoryRow = StoredFeedMedia;

const memoryMedia = new Map<string, MemoryRow>();

function skipPersistence(): boolean {
  return process.env.VITEST === "true" || process.env.NODE_ENV === "test";
}

function rowsOf<T>(result: unknown): T[] {
  const list = result as unknown as T[][];
  return Array.isArray(list?.[0]) ? list[0] : [];
}

function bytesFrom(value: unknown): Buffer {
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) return Buffer.from(value);
  return Buffer.alloc(0);
}

export function sliceMediaChunks(bytes: Buffer, size = MEDIA_CHUNK_BYTES): Buffer[] {
  if (bytes.length === 0) return [Buffer.alloc(0)];
  const chunks: Buffer[] = [];
  for (let offset = 0; offset < bytes.length; offset += size) {
    chunks.push(Buffer.from(bytes.subarray(offset, Math.min(bytes.length, offset + size))));
  }
  return chunks;
}

export function _clearFeedMediaMemoryForTests(): void {
  memoryMedia.clear();
}

async function dbOrNull() {
  if (skipPersistence()) return null;
  return getDb();
}

async function ensureTables(): Promise<void> {
  const db = await dbOrNull();
  if (!db) return;
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS memberFeedMedia (
      id varchar(64) NOT NULL,
      contentType varchar(64) NOT NULL,
      extension varchar(16) NOT NULL,
      totalBytes int NOT NULL,
      PRIMARY KEY (id)
    )
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS memberFeedMediaChunks (
      id varchar(64) NOT NULL,
      chunkIndex int NOT NULL,
      bytes LONGBLOB NOT NULL,
      PRIMARY KEY (id, chunkIndex)
    )
  `);
}

export async function saveMemberFeedMediaRecord(params: {
  id: string;
  contentType: string;
  extension: string;
  bytes: Buffer;
}): Promise<void> {
  if (!TYPES.has(params.contentType) || !/^[a-z0-9]+$/.test(params.extension)) return;
  if (skipPersistence()) {
    memoryMedia.set(params.id, {
      contentType: params.contentType,
      extension: params.extension,
      bytes: Buffer.from(params.bytes),
    });
    return;
  }
  const db = await dbOrNull();
  if (!db) return;
  try {
    await ensureTables();
    await db.execute(sql`DELETE FROM memberFeedMediaChunks WHERE id = ${params.id}`);
    const chunks = sliceMediaChunks(params.bytes);
    for (let index = 0; index < chunks.length; index += 1) {
      const chunk = chunks[index]!;
      await db.execute(sql`
        INSERT INTO memberFeedMediaChunks (id, chunkIndex, bytes)
        VALUES (${params.id}, ${index}, UNHEX(${chunk.toString("hex")}))
      `);
    }
    await db.execute(sql`
      INSERT INTO memberFeedMedia (id, contentType, extension, totalBytes)
      VALUES (${params.id}, ${params.contentType}, ${params.extension}, ${params.bytes.length})
      ON DUPLICATE KEY UPDATE
        contentType = VALUES(contentType),
        extension = VALUES(extension),
        totalBytes = VALUES(totalBytes)
    `);
  } catch (error) {
    console.warn("[feed-media] save failed", error instanceof Error ? error.message : "unknown");
  }
}

export async function loadMemberFeedMediaRecord(id: string): Promise<StoredFeedMedia | null> {
  if (!/^[a-f0-9]{32}$/.test(id)) return null;
  const remembered = memoryMedia.get(id);
  if (remembered) return remembered;
  const db = await dbOrNull();
  if (!db) return null;
  try {
    await ensureTables();
    const metaResult = await db.execute(sql`
      SELECT contentType, extension, totalBytes FROM memberFeedMedia WHERE id = ${id} LIMIT 1
    `);
    const meta = rowsOf<{ contentType: string; extension: string; totalBytes: number }>(metaResult)[0];
    if (!meta || !TYPES.has(meta.contentType) || !/^[a-z0-9]+$/.test(meta.extension)) return null;
    const chunkResult = await db.execute(sql`
      SELECT chunkIndex, bytes FROM memberFeedMediaChunks WHERE id = ${id} ORDER BY chunkIndex ASC
    `);
    const chunks = rowsOf<{ chunkIndex: number; bytes: Buffer }>(chunkResult);
    const bytes = Buffer.concat(chunks.map((chunk) => bytesFrom(chunk.bytes)));
    if (meta.totalBytes && bytes.length !== Number(meta.totalBytes)) return null;
    return { contentType: meta.contentType, extension: meta.extension, bytes };
  } catch (error) {
    console.warn("[feed-media] load failed", error instanceof Error ? error.message : "unknown");
    return null;
  }
}

/** Writes a saved picture or video back onto disk after the temporary folder was wiped. */
export async function restoreMemberFeedMediaFile(id: string, dir: string): Promise<boolean> {
  const record = await loadMemberFeedMediaRecord(id);
  if (!record) return false;
  await fs.promises.mkdir(dir, { recursive: true });
  await fs.promises.writeFile(path.join(dir, `${id}.${record.extension}`), record.bytes);
  await fs.promises.writeFile(
    path.join(dir, `${id}.json`),
    JSON.stringify({ contentType: record.contentType, extension: record.extension }),
  );
  return true;
}
