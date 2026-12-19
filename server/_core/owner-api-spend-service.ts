/**
 * Owner out-of-pocket API use. Hosting and Railway are not listed.
 * Dollar amounts stay blank until a real API price lives in the code.
 */

import { sql } from "drizzle-orm";
import { getDb } from "../db";
import { listActiveMemberships } from "./access-entitlements";

type SpendKind = "gemini_chat" | "gemini_image";

export type OwnerApiSpendRow = {
  kind: SpendKind;
  label: string;
  calls: number;
  costCents: number | null;
  costNote: string;
};

export type OwnerApiSpendSnapshot = {
  monthKey: string;
  rows: OwnerApiSpendRow[];
  broughtInNote: string;
  recordedPassPurchases: number;
  compareNote: string;
};

const COST_UNKNOWN = "Dollar cost is not set yet.";
const counts = new Map<string, number>();

function skipPersistence(): boolean {
  return process.env.VITEST === "true" || process.env.NODE_ENV === "test";
}

export function _resetOwnerApiSpendForTests(): void {
  counts.clear();
}

export function monthKey(at = new Date()): string {
  return `${at.getUTCFullYear()}-${String(at.getUTCMonth() + 1).padStart(2, "0")}`;
}

function keyOf(kind: SpendKind, month = monthKey()): string {
  return `${month}:${kind}`;
}

export function recordOwnerApiCall(kind: SpendKind): void {
  const key = keyOf(kind);
  counts.set(key, (counts.get(key) ?? 0) + 1);
  if (skipPersistence()) return;
  void persistCount(kind, monthKey(), counts.get(key) ?? 0);
}

async function persistCount(kind: SpendKind, month: string, calls: number): Promise<void> {
  try {
    const db = await getDb();
    if (!db) return;
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS ownerApiSpend (
        monthKey varchar(8) NOT NULL,
        kind varchar(32) NOT NULL,
        calls int NOT NULL,
        PRIMARY KEY (monthKey, kind)
      )
    `);
    await db.execute(sql`
      INSERT INTO ownerApiSpend (monthKey, kind, calls)
      VALUES (${month}, ${kind}, ${calls})
      ON DUPLICATE KEY UPDATE calls = VALUES(calls)
    `);
  } catch (error) {
    console.warn("[spend] save failed", error instanceof Error ? error.message : "unknown");
  }
}

export async function hydrateOwnerApiSpendFromDatabase(): Promise<void> {
  if (skipPersistence()) return;
  try {
    const db = await getDb();
    if (!db) return;
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS ownerApiSpend (
        monthKey varchar(8) NOT NULL,
        kind varchar(32) NOT NULL,
        calls int NOT NULL,
        PRIMARY KEY (monthKey, kind)
      )
    `);
    const result = await db.execute(sql`SELECT monthKey, kind, calls FROM ownerApiSpend`);
    const list = result as unknown as Array<{ monthKey: string; kind: string; calls: number }>[];
    const rows = Array.isArray(list?.[0]) ? list[0] : [];
    for (const row of rows) {
      if (row.kind === "gemini_chat" || row.kind === "gemini_image") {
        counts.set(`${row.monthKey}:${row.kind}`, row.calls);
      }
    }
  } catch {
    /* keep memory copy */
  }
}

function row(kind: SpendKind, label: string): OwnerApiSpendRow {
  return {
    kind,
    label,
    calls: counts.get(keyOf(kind)) ?? 0,
    costCents: null,
    costNote: COST_UNKNOWN,
  };
}

export function getOwnerApiSpendSnapshot(): OwnerApiSpendSnapshot {
  const passes = listActiveMemberships().length;
  return {
    monthKey: monthKey(),
    rows: [
      row("gemini_chat", "Gemini chat (your use of the AI key)"),
      row("gemini_image", "Gemini / Imagen pictures"),
    ],
    recordedPassPurchases: passes,
    broughtInNote:
      passes > 0
        ? `${passes} active paid membership(s) on file. That is people paying you, not your API bill.`
        : "No active paid memberships on file this moment.",
    compareNote:
      "API dollar cost is not set yet, so this board cannot say whether your own use costs more than money in. Hosting, Railway, and storing the website are left off on purpose.",
  };
}
