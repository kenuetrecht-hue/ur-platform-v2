/**
 * Saves paid text passes in MySQL so a restart does not take them away.
 * Tests keep the in-memory copy and do not touch the database.
 */

import { sql } from "drizzle-orm";
import { getDb } from "../db";
import type { AiSubscriptionRecord } from "./ai-subscription-service";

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

export async function ensureAiSubscriptionTable(): Promise<void> {
  const db = await dbOrNull();
  if (!db) return;
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS aiTextPasses (
      id varchar(64) NOT NULL,
      userId varchar(128) NOT NULL,
      userEmail varchar(320) NOT NULL,
      creatorId varchar(64) NOT NULL,
      homeCreatorId varchar(64) NULL,
      scope varchar(16) NOT NULL,
      plan varchar(16) NOT NULL,
      priceCents int NOT NULL,
      priceTier varchar(16) NOT NULL,
      startedAt varchar(40) NOT NULL,
      expiresAt varchar(40) NOT NULL,
      active tinyint NOT NULL,
      autoRenew tinyint NOT NULL,
      source varchar(24) NOT NULL,
      creatorShareCents int NOT NULL,
      platformShareCents int NOT NULL,
      messagesIncluded int NOT NULL,
      messagesUsed int NOT NULL,
      stripeFeeCents int NOT NULL,
      totalChargedCents int NOT NULL,
      billingStateCode varchar(8) NOT NULL,
      salesTaxCents int NOT NULL,
      stateFeeCents int NOT NULL,
      PRIMARY KEY (id),
      KEY aiTextPasses_user (userId)
    )
  `);
}

type PassRow = {
  id: string;
  userId: string;
  userEmail: string;
  creatorId: string;
  homeCreatorId: string | null;
  scope: string;
  plan: string;
  priceCents: number;
  priceTier: string;
  startedAt: string;
  expiresAt: string;
  active: number;
  autoRenew: number;
  source: string;
  creatorShareCents: number;
  platformShareCents: number;
  messagesIncluded: number;
  messagesUsed: number;
  stripeFeeCents: number;
  totalChargedCents: number;
  billingStateCode: string;
  salesTaxCents: number;
  stateFeeCents: number;
};

function asRecord(row: PassRow): AiSubscriptionRecord | null {
  const plan = row.plan === "day" || row.plan === "week" || row.plan === "month" ? row.plan : null;
  const scope = row.scope === "platform" || row.scope === "specialist" ? row.scope : null;
  const source = row.source === "stripe" || row.source === "simulated" || row.source === "loyalty_reward" ? row.source : null;
  const tier = row.priceTier === "standard" || row.priceTier === "professional" || row.priceTier === "premium" ? row.priceTier : "standard";
  if (!plan || !scope || !source) return null;
  return {
    id: row.id,
    userId: row.userId,
    userEmail: row.userEmail,
    creatorId: row.creatorId,
    homeCreatorId: row.homeCreatorId ?? undefined,
    scope,
    plan,
    priceCents: Number(row.priceCents) || 0,
    priceTier: tier,
    startedAt: row.startedAt,
    expiresAt: row.expiresAt,
    active: Number(row.active) === 1,
    autoRenew: Number(row.autoRenew) === 1,
    source,
    creatorShareCents: Number(row.creatorShareCents) || 0,
    platformShareCents: Number(row.platformShareCents) || 0,
    messagesIncluded: Number(row.messagesIncluded) || 0,
    messagesUsed: Number(row.messagesUsed) || 0,
    stripeFeeCents: Number(row.stripeFeeCents) || 0,
    totalChargedCents: Number(row.totalChargedCents) || 0,
    billingStateCode: row.billingStateCode,
    salesTaxCents: Number(row.salesTaxCents) || 0,
    stateFeeCents: Number(row.stateFeeCents) || 0,
  };
}

export async function saveAiSubscription(record: AiSubscriptionRecord): Promise<void> {
  const db = await dbOrNull();
  if (!db) return;
  try {
    await ensureAiSubscriptionTable();
    if (record.active) {
      await db.execute(sql`
        UPDATE aiTextPasses SET active = 0
        WHERE userId = ${record.userId} AND id <> ${record.id}
      `);
    }
    await db.execute(sql`
      INSERT INTO aiTextPasses (
        id, userId, userEmail, creatorId, homeCreatorId, scope, plan, priceCents, priceTier,
        startedAt, expiresAt, active, autoRenew, source, creatorShareCents, platformShareCents,
        messagesIncluded, messagesUsed, stripeFeeCents, totalChargedCents, billingStateCode,
        salesTaxCents, stateFeeCents
      ) VALUES (
        ${record.id}, ${record.userId}, ${record.userEmail}, ${record.creatorId},
        ${record.homeCreatorId ?? null}, ${record.scope}, ${record.plan}, ${record.priceCents},
        ${record.priceTier}, ${record.startedAt}, ${record.expiresAt}, ${record.active ? 1 : 0},
        ${record.autoRenew ? 1 : 0}, ${record.source}, ${record.creatorShareCents},
        ${record.platformShareCents}, ${record.messagesIncluded}, ${record.messagesUsed},
        ${record.stripeFeeCents}, ${record.totalChargedCents}, ${record.billingStateCode},
        ${record.salesTaxCents}, ${record.stateFeeCents}
      )
      ON DUPLICATE KEY UPDATE
        active = ${record.active ? 1 : 0},
        messagesUsed = ${record.messagesUsed},
        expiresAt = ${record.expiresAt},
        autoRenew = ${record.autoRenew ? 1 : 0}
    `);
  } catch {
    console.warn("[ai-text-pass] could not save a text pass");
  }
}

export async function loadAiSubscriptions(): Promise<AiSubscriptionRecord[]> {
  const db = await dbOrNull();
  if (!db) return [];
  try {
    await ensureAiSubscriptionTable();
    const result = await db.execute(sql`
      SELECT id, userId, userEmail, creatorId, homeCreatorId, scope, plan, priceCents, priceTier,
        startedAt, expiresAt, active, autoRenew, source, creatorShareCents, platformShareCents,
        messagesIncluded, messagesUsed, stripeFeeCents, totalChargedCents, billingStateCode,
        salesTaxCents, stateFeeCents
      FROM aiTextPasses
      ORDER BY startedAt ASC
    `);
    return rowsOf<PassRow>(result)
      .map(asRecord)
      .filter((row): row is AiSubscriptionRecord => row !== null);
  } catch {
    console.warn("[ai-text-pass] could not load text passes");
    return [];
  }
}
