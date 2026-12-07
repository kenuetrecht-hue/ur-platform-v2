/**
 * Saves lesson progress in MySQL. Tests keep the in-memory copy.
 */

import { randomUUID } from "crypto";
import { sql } from "drizzle-orm";
import { getDb } from "../db";
import type { LearningProgressRecord } from "./ai-learning-progress-service";

function skipPersistence(): boolean {
  return process.env.VITEST === "true" || process.env.NODE_ENV === "test";
}

export async function ensureLearningProgressTable(): Promise<void> {
  if (skipPersistence()) return;
  const db = await getDb();
  if (!db) return;
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS aiLearningProgress (
      id varchar(36) NOT NULL,
      userId varchar(128) NOT NULL,
      creatorId varchar(64) NOT NULL,
      level varchar(16) NOT NULL DEFAULT 'beginner',
      completedTopicsJson text,
      lessonsCompleted int NOT NULL DEFAULT 0,
      practiceSessions int NOT NULL DEFAULT 0,
      lastTopic varchar(200) DEFAULT NULL,
      lastMode varchar(32) DEFAULT NULL,
      createdAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updatedAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY aiLearningProgress_user_creator (userId, creatorId)
    )
  `);
}

type ProgressRow = {
  creatorId: string;
  level: string;
  completedTopicsJson: string | null;
  lessonsCompleted: number;
  practiceSessions: number;
  lastTopic: string | null;
  lastMode: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
};

function rowsOf<T>(result: unknown): T[] {
  const list = result as T[][];
  return Array.isArray(list?.[0]) ? list[0] : [];
}

export async function loadLearningProgress(userId: string): Promise<LearningProgressRecord[]> {
  if (skipPersistence()) return [];
  const db = await getDb();
  if (!db) return [];
  await ensureLearningProgressTable();
  const result = await db.execute(sql`
    SELECT creatorId, level, completedTopicsJson, lessonsCompleted, practiceSessions, lastTopic, lastMode, createdAt, updatedAt
    FROM aiLearningProgress
    WHERE userId = ${userId}
  `);
  return rowsOf<ProgressRow>(result).map((row) => {
    let topics: string[] = [];
    try {
      const parsed = row.completedTopicsJson ? JSON.parse(row.completedTopicsJson) : [];
      if (Array.isArray(parsed)) topics = parsed.filter((item) => typeof item === "string").slice(0, 40);
    } catch {
      topics = [];
    }
    const level = row.level === "intermediate" || row.level === "advanced" ? row.level : "beginner";
    return {
      userId,
      creatorId: row.creatorId,
      level,
      completedTopics: topics,
      lessonsCompleted: Number(row.lessonsCompleted) || 0,
      practiceSessions: Number(row.practiceSessions) || 0,
      lastTopic: row.lastTopic ?? undefined,
      lastMode: row.lastMode ?? undefined,
      createdAt: new Date(row.createdAt).toISOString(),
      updatedAt: new Date(row.updatedAt).toISOString(),
    };
  });
}

export async function saveLearningProgress(record: LearningProgressRecord): Promise<void> {
  if (skipPersistence() || record.userId.startsWith("guest:")) return;
  const db = await getDb();
  if (!db) return;
  await ensureLearningProgressTable();
  const topics = JSON.stringify(record.completedTopics.slice(0, 40));
  await db.execute(sql`
    INSERT INTO aiLearningProgress
      (id, userId, creatorId, level, completedTopicsJson, lessonsCompleted, practiceSessions, lastTopic, lastMode)
    VALUES
      (${randomUUID()}, ${record.userId}, ${record.creatorId}, ${record.level}, ${topics},
       ${record.lessonsCompleted}, ${record.practiceSessions}, ${record.lastTopic ?? null}, ${record.lastMode ?? null})
    ON DUPLICATE KEY UPDATE
      level = VALUES(level),
      completedTopicsJson = VALUES(completedTopicsJson),
      lessonsCompleted = VALUES(lessonsCompleted),
      practiceSessions = VALUES(practiceSessions),
      lastTopic = VALUES(lastTopic),
      lastMode = VALUES(lastMode)
  `);
}
