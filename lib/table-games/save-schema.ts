import { z } from "zod";
import { TABLE_GAME_IDS } from "./ids";

export const tableGameIdSchema = z.enum(TABLE_GAME_IDS);
export const gamesPageTabSchema = z.enum(["glow", ...TABLE_GAME_IDS]);
export const tableViewSchema = z.enum(["rules", "play"]);

const suitSchema = z.enum(["clubs", "diamonds", "hearts", "spades"]);

export const tableGameActionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("new") }),
  z.object({ kind: z.literal("nextHand") }),
  z.object({
    kind: z.literal("pass"),
    cardIds: z.array(z.string().trim().min(1).max(8)).max(3).optional(),
  }),
  z.object({ kind: z.literal("play"), cardId: z.string().trim().min(1).max(8) }),
  z.object({ kind: z.literal("bid"), bid: z.number().int().min(0).max(1000) }),
  z.object({ kind: z.literal("order"), alone: z.boolean().optional() }),
  z.object({ kind: z.literal("call"), suit: suitSchema, alone: z.boolean().optional() }),
  z.object({ kind: z.literal("discard"), cardId: z.string().trim().min(1).max(8) }),
  z.object({ kind: z.literal("trump"), suit: suitSchema }),
  z.object({
    kind: z.literal("chess"),
    from: z.number().int().min(0).max(63),
    to: z.number().int().min(0).max(63),
    promote: z.enum(["q", "r", "b", "n"]).optional(),
  }),
  z.object({
    kind: z.literal("checkers"),
    path: z.array(z.number().int().min(0).max(63)).min(2).max(13),
  }),
  z.object({ kind: z.literal("roll") }),
  z.object({
    kind: z.literal("backgammon"),
    from: z.number().int().min(0).max(24),
    die: z.number().int().min(1).max(6),
  }),
]);

export const TABLE_STATE_JSON_MAX = 24000;
