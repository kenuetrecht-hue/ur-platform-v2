/**
 * A date the member asked an AI to bring back. Stored per account.
 */

import { randomUUID } from "crypto";
import { sql } from "drizzle-orm";
import { getDb } from "../db";

export type MemberReminder = {
  id: string;
  note: string;
  dueOn: string;
};

const memory = new Map<string, MemberReminder[]>();

function skipPersistence(): boolean {
  return process.env.VITEST === "true" || process.env.NODE_ENV === "test";
}

function dueOnOk(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export async function ensureReminderTable(): Promise<void> {
  if (skipPersistence()) return;
  const db = await getDb();
  if (!db) return;
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS memberReminders (
      id varchar(36) NOT NULL,
      userId varchar(128) NOT NULL,
      note varchar(400) NOT NULL,
      dueOn char(10) NOT NULL,
      createdAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY memberReminders_user (userId, dueOn)
    )
  `);
}

export async function listMemberReminders(userId: string): Promise<MemberReminder[]> {
  if (skipPersistence()) return memory.get(userId) ?? [];
  const db = await getDb();
  if (!db) return memory.get(userId) ?? [];
  await ensureReminderTable();
  const result = await db.execute(sql`
    SELECT id, note, dueOn FROM memberReminders WHERE userId = ${userId} ORDER BY dueOn ASC LIMIT 30
  `);
  const rows = (result as unknown as Array<Array<{ id: string; note: string; dueOn: string }>>)[0] ?? [];
  return rows.map((row) => ({ id: row.id, note: row.note, dueOn: String(row.dueOn).slice(0, 10) }));
}

export async function addMemberReminder(userId: string, note: string, dueOn: string): Promise<MemberReminder> {
  if (!dueOnOk(dueOn)) {
    throw new Error("Use a date like 2026-12-07.");
  }
  const item = { id: randomUUID(), note: note.slice(0, 400), dueOn };
  if (skipPersistence()) {
    const list = memory.get(userId) ?? [];
    list.push(item);
    memory.set(userId, list.slice(-30));
    return item;
  }
  const db = await getDb();
  if (!db) {
    const list = memory.get(userId) ?? [];
    list.push(item);
    memory.set(userId, list.slice(-30));
    return item;
  }
  await ensureReminderTable();
  await db.execute(sql`
    INSERT INTO memberReminders (id, userId, note, dueOn) VALUES (${item.id}, ${userId}, ${item.note}, ${item.dueOn})
  `);
  return item;
}

export async function deleteMemberReminder(userId: string, id: string): Promise<void> {
  if (skipPersistence()) {
    memory.set(
      userId,
      (memory.get(userId) ?? []).filter((item) => item.id !== id),
    );
    return;
  }
  const db = await getDb();
  if (!db) return;
  await db.execute(sql`DELETE FROM memberReminders WHERE id = ${id} AND userId = ${userId}`);
}
