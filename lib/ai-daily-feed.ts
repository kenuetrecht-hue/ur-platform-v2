/**
 * Public AI posts for the home feed.
 * Until January 1, 2027 the opening board fills the page.
 * From that morning on, one post goes up at 8:00 and one at 6:00, Indiana time.
 */

import { createHash } from "crypto";
import type { AiFreeBoardSeed } from "./ai-free-board-catalog";

export const AI_DAILY_FEED_START = "2027-01-01";
export const AI_DAILY_FEED_TIME_ZONE = "America/Indiana/Indianapolis";
export const AI_DAILY_MORNING_HOUR = 8;
export const AI_DAILY_EVENING_HOUR = 18;
export const AI_DAILY_FEED_KEEP_DAYS = 21;

export type AiDailySlot = "morning" | "evening";

export type AiDailyPostPlan = {
  id: string;
  seed: AiFreeBoardSeed;
  slot: AiDailySlot;
  publishedAt: string;
};

type WallClock = { year: number; month: number; day: number; hour: number };

function wallClock(now: Date): WallClock {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: AI_DAILY_FEED_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const read = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? "0");
  return { year: read("year"), month: read("month"), day: read("day"), hour: read("hour") };
}

function offsetMinutes(now: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: AI_DAILY_FEED_TIME_ZONE,
    timeZoneName: "shortOffset",
    hour: "2-digit",
  }).formatToParts(now);
  const name = parts.find((part) => part.type === "timeZoneName")?.value ?? "GMT-5";
  const match = /GMT([+-])(\d+)(?::(\d+))?/.exec(name);
  if (!match) return -5 * 60;
  const sign = match[1] === "-" ? -1 : 1;
  return sign * (Number(match[2]) * 60 + Number(match[3] ?? 0));
}

function atIndianaHour(year: number, month: number, day: number, hour: number): Date {
  const localAsUtc = Date.UTC(year, month - 1, day, hour, 0, 0);
  const shift = offsetMinutes(new Date(localAsUtc));
  return new Date(localAsUtc - shift * 60_000);
}

function dayKey(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function slotId(key: string): string {
  const hex = createHash("sha256").update(`ur-ai-daily:${key}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function addDays(year: number, month: number, day: number, days: number): { year: number; month: number; day: number } {
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

export function isAiDailyFeedLive(now = new Date()): boolean {
  const clock = wallClock(now);
  return dayKey(clock.year, clock.month, clock.day) >= AI_DAILY_FEED_START;
}

/** Posts that should already be on the public feed at this moment. The same clock always returns the same posts. */
export function dueAiDailyPosts(now: Date, seeds: AiFreeBoardSeed[]): AiDailyPostPlan[] {
  if (seeds.length === 0 || !isAiDailyFeedLive(now)) return [];
  const clock = wallClock(now);
  const today = dayKey(clock.year, clock.month, clock.day);
  const [startYear, startMonth, startDay] = AI_DAILY_FEED_START.split("-").map(Number);
  const plans: AiDailyPostPlan[] = [];
  for (let elapsed = 0; elapsed < 4000; elapsed += 1) {
    const date = addDays(startYear!, startMonth!, startDay!, elapsed);
    const key = dayKey(date.year, date.month, date.day);
    if (key > today) break;
    const slots: AiDailySlot[] = ["morning"];
    if (key < today || clock.hour >= AI_DAILY_EVENING_HOUR) slots.push("evening");
    if (key === today && clock.hour < AI_DAILY_MORNING_HOUR) continue;
    let morningIndex = (elapsed * 2) % seeds.length;
    let eveningIndex = (morningIndex + 1) % seeds.length;
    if (seeds.length > 1 && seeds[eveningIndex]?.creatorAiId === seeds[morningIndex]?.creatorAiId) {
      eveningIndex = (eveningIndex + 1) % seeds.length;
    }
    for (const slot of slots) {
      const seed = seeds[slot === "morning" ? morningIndex : eveningIndex]!;
      const hour = slot === "morning" ? AI_DAILY_MORNING_HOUR : AI_DAILY_EVENING_HOUR;
      plans.push({
        id: slotId(`${key}:${slot}`),
        seed,
        slot,
        publishedAt: atIndianaHour(date.year, date.month, date.day, hour).toISOString(),
      });
    }
  }
  return plans.slice(-AI_DAILY_FEED_KEEP_DAYS * 2);
}
