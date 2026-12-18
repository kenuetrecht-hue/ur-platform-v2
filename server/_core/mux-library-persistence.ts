/**
 * Saves the site's list of class videos and live streams in MySQL.
 * Mux still holds the video file. This list is how the site finds it after a restart.
 * The live stream key stays in this table and is never written to the log.
 * Tests keep the in-memory copy and do not touch the database.
 */

import { sql } from "drizzle-orm";
import { isMuxVideoPurpose, type MuxAssetStatus, type MuxVideoPurpose } from "../../lib/mux-video-engine";
import { getDb } from "../db";
import type { MuxLiveRecord, MuxUploadRecord } from "./mux-video-engine";

const UPLOAD_STATUSES: MuxAssetStatus[] = ["waiting", "preparing", "ready", "errored"];
const LIVE_STATUSES = ["idle", "active", "disabled"] as const;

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

export async function ensureMuxLibraryTables(): Promise<void> {
  const db = await dbOrNull();
  if (!db) return;
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS muxUploadRecords (
      id varchar(64) NOT NULL,
      muxUploadId varchar(128) NOT NULL,
      uploadUrl varchar(2048) NOT NULL,
      purpose varchar(32) NOT NULL,
      ownerUserId varchar(128) NOT NULL,
      sessionId varchar(128) NULL,
      status varchar(32) NOT NULL,
      muxAssetId varchar(128) NULL,
      muxPlaybackId varchar(128) NULL,
      durationSeconds int NULL,
      errorMessage varchar(500) NULL,
      createdAt varchar(40) NOT NULL,
      PRIMARY KEY (id),
      KEY muxUploadRecords_session (sessionId)
    )
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS muxLiveStreams (
      id varchar(64) NOT NULL,
      muxLiveStreamId varchar(128) NOT NULL,
      streamKey varchar(256) NOT NULL,
      ownerUserId varchar(128) NOT NULL,
      sessionId varchar(128) NOT NULL,
      playbackId varchar(128) NULL,
      status varchar(16) NOT NULL,
      createdAt varchar(40) NOT NULL,
      PRIMARY KEY (id),
      KEY muxLiveStreams_session (sessionId)
    )
  `);
}

type UploadRow = {
  id: string;
  muxUploadId: string;
  uploadUrl: string;
  purpose: string;
  ownerUserId: string;
  sessionId: string | null;
  status: string;
  muxAssetId: string | null;
  muxPlaybackId: string | null;
  durationSeconds: number | null;
  errorMessage: string | null;
  createdAt: string;
};

type LiveRow = {
  id: string;
  muxLiveStreamId: string;
  streamKey: string;
  ownerUserId: string;
  sessionId: string;
  playbackId: string | null;
  status: string;
  createdAt: string;
};

function asUpload(row: UploadRow): MuxUploadRecord | null {
  if (!isMuxVideoPurpose(row.purpose)) return null;
  if (!UPLOAD_STATUSES.includes(row.status as MuxAssetStatus)) return null;
  return {
    id: row.id,
    muxUploadId: row.muxUploadId,
    uploadUrl: row.uploadUrl,
    purpose: row.purpose as MuxVideoPurpose,
    ownerUserId: row.ownerUserId,
    sessionId: row.sessionId ?? undefined,
    status: row.status as MuxAssetStatus,
    muxAssetId: row.muxAssetId ?? undefined,
    muxPlaybackId: row.muxPlaybackId ?? undefined,
    durationSeconds: row.durationSeconds ?? undefined,
    errorMessage: row.errorMessage ?? undefined,
    createdAt: row.createdAt,
  };
}

function asLive(row: LiveRow): MuxLiveRecord | null {
  if (!(LIVE_STATUSES as readonly string[]).includes(row.status)) return null;
  if (!row.streamKey) return null;
  return {
    id: row.id,
    muxLiveStreamId: row.muxLiveStreamId,
    streamKey: row.streamKey,
    ownerUserId: row.ownerUserId,
    sessionId: row.sessionId,
    playbackId: row.playbackId ?? undefined,
    status: row.status as MuxLiveRecord["status"],
    createdAt: row.createdAt,
  };
}

export async function saveMuxUploadRecord(record: MuxUploadRecord): Promise<void> {
  const db = await dbOrNull();
  if (!db) return;
  try {
    await ensureMuxLibraryTables();
    await db.execute(sql`
      INSERT INTO muxUploadRecords (
        id, muxUploadId, uploadUrl, purpose, ownerUserId, sessionId, status,
        muxAssetId, muxPlaybackId, durationSeconds, errorMessage, createdAt
      ) VALUES (
        ${record.id},
        ${record.muxUploadId},
        ${record.uploadUrl},
        ${record.purpose},
        ${record.ownerUserId},
        ${record.sessionId ?? null},
        ${record.status},
        ${record.muxAssetId ?? null},
        ${record.muxPlaybackId ?? null},
        ${record.durationSeconds ?? null},
        ${record.errorMessage ?? null},
        ${record.createdAt}
      )
      ON DUPLICATE KEY UPDATE
        muxUploadId = VALUES(muxUploadId),
        uploadUrl = VALUES(uploadUrl),
        purpose = VALUES(purpose),
        ownerUserId = VALUES(ownerUserId),
        sessionId = VALUES(sessionId),
        status = VALUES(status),
        muxAssetId = VALUES(muxAssetId),
        muxPlaybackId = VALUES(muxPlaybackId),
        durationSeconds = VALUES(durationSeconds),
        errorMessage = VALUES(errorMessage)
    `);
  } catch (error) {
    console.warn("[mux] upload list save failed", error instanceof Error ? error.message : "unknown");
  }
}

export async function saveMuxLiveRecord(record: MuxLiveRecord): Promise<void> {
  const db = await dbOrNull();
  if (!db) return;
  try {
    await ensureMuxLibraryTables();
    await db.execute(sql`
      INSERT INTO muxLiveStreams (
        id, muxLiveStreamId, streamKey, ownerUserId, sessionId, playbackId, status, createdAt
      ) VALUES (
        ${record.id},
        ${record.muxLiveStreamId},
        ${record.streamKey},
        ${record.ownerUserId},
        ${record.sessionId},
        ${record.playbackId ?? null},
        ${record.status},
        ${record.createdAt}
      )
      ON DUPLICATE KEY UPDATE
        muxLiveStreamId = VALUES(muxLiveStreamId),
        streamKey = VALUES(streamKey),
        ownerUserId = VALUES(ownerUserId),
        sessionId = VALUES(sessionId),
        playbackId = VALUES(playbackId),
        status = VALUES(status)
    `);
  } catch (error) {
    console.warn("[mux] live list save failed", error instanceof Error ? error.message : "unknown");
  }
}

export async function loadMuxLibrary(): Promise<{ uploads: MuxUploadRecord[]; live: MuxLiveRecord[] }> {
  const db = await dbOrNull();
  if (!db) return { uploads: [], live: [] };
  try {
    await ensureMuxLibraryTables();
    const uploads = await db.execute(sql`SELECT * FROM muxUploadRecords`);
    const live = await db.execute(sql`SELECT id, muxLiveStreamId, streamKey, ownerUserId, sessionId, playbackId, status, createdAt FROM muxLiveStreams`);
    return {
      uploads: rowsOf<UploadRow>(uploads).map(asUpload).filter((row): row is MuxUploadRecord => row !== null),
      live: rowsOf<LiveRow>(live).map(asLive).filter((row): row is MuxLiveRecord => row !== null),
    };
  } catch (error) {
    console.warn("[mux] library load failed", error instanceof Error ? error.message : "unknown");
    return { uploads: [], live: [] };
  }
}
