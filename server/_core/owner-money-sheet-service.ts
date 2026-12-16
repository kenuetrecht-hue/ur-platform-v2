/**
 * Owner-only money sheet. Reads Stripe's ledger and never logs the response.
 */

import { getStripeSecretKey } from "./secrets";
import {
  buildOwnerMoneySheet,
  type OwnerMoneySheet,
  type OwnerMoneyTxn,
} from "../../lib/owner-money-sheet";

const PAGE_LIMIT = 100;
const MAX_PAGES = 3;
const FETCH_MS = 15_000;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value != null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001F]/g, "").trim().slice(0, max);
}

function asCents(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.round(value) : 0;
}

function optionalCents(value: unknown): number | null {
  if (typeof value !== "string" || !/^-?\d+$/.test(value)) return null;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

function whoFromSource(source: Record<string, unknown> | null): string {
  const billing = asRecord(source?.billing_details);
  const email = asString(source?.receipt_email, 120) || asString(billing?.email, 120);
  const name = asString(billing?.name, 80);
  const who = email || name;
  if (!who || /\d{12,}/.test(who)) return "Customer";
  return who;
}

function feeDetail(row: Record<string, unknown>): string {
  const details = Array.isArray(row.fee_details) ? row.fee_details : [];
  const parts: string[] = [];
  for (const item of details) {
    const detail = asRecord(item);
    const text = asString(detail?.description, 80);
    if (text) parts.push(text);
  }
  return parts.join(", ").slice(0, 160);
}

function parseTxn(value: unknown): OwnerMoneyTxn | null {
  const row = asRecord(value);
  if (!row) return null;
  const id = asString(row.id, 80);
  if (!id.startsWith("txn_")) return null;
  const source = asRecord(row.source);
  const metadata = asRecord(source?.metadata);
  return {
    id,
    amountCents: asCents(row.amount),
    feeCents: asCents(row.fee),
    netCents: asCents(row.net),
    type: asString(row.type, 40),
    created: asCents(row.created),
    description: asString(row.description, 160) || asString(source?.description, 160),
    feeDetail: feeDetail(row),
    who: whoFromSource(source),
    creatorCents: optionalCents(metadata?.creatorCents),
    platformFeeCents: optionalCents(metadata?.platformFeeCents),
    priceCents: optionalCents(metadata?.priceCents),
  };
}

async function fetchStripeBalanceTransactions(secret: string): Promise<OwnerMoneyTxn[]> {
  const txns: OwnerMoneyTxn[] = [];
  let startingAfter = "";
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const params = new URLSearchParams({ limit: String(PAGE_LIMIT) });
    params.append("expand[]", "data.source");
    if (startingAfter) params.set("starting_after", startingAfter);
    const response = await fetch(`https://api.stripe.com/v1/balance_transactions?${params}`, {
      headers: { Authorization: `Bearer ${secret}` },
      signal: AbortSignal.timeout(FETCH_MS),
    });
    if (!response.ok) {
      throw new Error("stripe-ledger-unavailable");
    }
    const json = asRecord(await response.json());
    const data = Array.isArray(json?.data) ? json.data : [];
    for (const item of data) {
      const txn = parseTxn(item);
      if (txn) txns.push(txn);
    }
    const hasMore = json?.has_more === true;
    const last = asRecord(data[data.length - 1]);
    const lastId = asString(last?.id, 80);
    if (!hasMore || !lastId) break;
    startingAfter = lastId;
  }
  return txns;
}

export async function loadOwnerMoneySheet(): Promise<OwnerMoneySheet> {
  const pulledAt = new Date().toISOString();
  const secret = getStripeSecretKey();
  if (!secret.startsWith("sk_live_") && !secret.startsWith("sk_test_")) {
    return buildOwnerMoneySheet([], {
      pulledAt,
      notice: "Card payments are not connected on the server yet. The company list is still here.",
    });
  }
  try {
    const txns = await fetchStripeBalanceTransactions(secret);
    return buildOwnerMoneySheet(txns, { pulledAt, notice: null });
  } catch {
    return buildOwnerMoneySheet([], {
      pulledAt,
      notice: "The payment list could not be read just now. The company list is still here.",
    });
  }
}
