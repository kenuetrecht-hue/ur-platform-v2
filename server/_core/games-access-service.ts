/**
 * Who may play games. Owner always. Members need an existing paid membership or text pass.
 * No non-production bypass — tests can prove a member without access cannot play.
 */

import { TRPCError } from "@trpc/server";
import { getAccessStatus } from "./access-entitlements";
import { hasActiveAiSubscription, listUserAiSubscriptions } from "./ai-subscription-service";
import { PLATFORM_PASS_ID } from "../../lib/ai-subscription-pricing";
import { GAME_EXTRA_MOVES_COUNT } from "../../lib/games-pricing";
import { loadGameExtraMoves, saveGameExtraMoves } from "./games-persistence";

const extraMovesByUser = new Map<string, number>();
let extraMovesHydrated = false;

export function _clearGameUnlocksForTests(): void {
  extraMovesByUser.clear();
  extraMovesHydrated = true;
}

export function restoreGameExtraMoves(rows: Array<{ userId: string; extraMoves: number }>): void {
  extraMovesByUser.clear();
  for (const row of rows) extraMovesByUser.set(row.userId, Math.max(0, row.extraMoves));
}

export async function hydrateGameUnlocksFromDatabase(): Promise<void> {
  const rows = await loadGameExtraMoves();
  restoreGameExtraMoves(rows);
  extraMovesHydrated = true;
}

function extraMovesOf(userId: string): number {
  return extraMovesByUser.get(userId) ?? 0;
}

export type GamesAccessStatus = {
  canPlay: boolean;
  canBuildPrivate: boolean;
  source: "owner" | "membership" | "text_pass" | "none";
  extraMoves: number;
};

export function getGamesAccess(params: {
  userId: string;
  email?: string | null;
  isPlatformOwner: boolean;
}): GamesAccessStatus {
  if (params.isPlatformOwner) {
    return { canPlay: true, canBuildPrivate: true, source: "owner", extraMoves: extraMovesOf(params.userId) };
  }
  const platform = getAccessStatus({
    userId: params.userId,
    email: params.email,
    isPlatformOwner: false,
  });
  if (platform.hasAiAccess) {
    return {
      canPlay: true,
      canBuildPrivate: true,
      source: "membership",
      extraMoves: extraMovesOf(params.userId),
    };
  }
  if (
    hasActiveAiSubscription(params.userId, params.email, PLATFORM_PASS_ID) ||
    listUserAiSubscriptions(params.userId).length > 0
  ) {
    return {
      canPlay: true,
      canBuildPrivate: true,
      source: "text_pass",
      extraMoves: extraMovesOf(params.userId),
    };
  }
  return { canPlay: false, canBuildPrivate: false, source: "none", extraMoves: extraMovesOf(params.userId) };
}

export function assertCanPlayGames(params: {
  userId: string;
  email?: string | null;
  isPlatformOwner: boolean;
}): GamesAccessStatus {
  const access = getGamesAccess(params);
  if (!access.canPlay) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message:
        "Play requires an active membership or platform text pass. Buy one on the website. The owner can play without paying.",
    });
  }
  return access;
}

export function grantExtraMoves(userId: string, amount = GAME_EXTRA_MOVES_COUNT): number {
  const next = extraMovesOf(userId) + Math.max(0, amount);
  extraMovesByUser.set(userId, next);
  void saveGameExtraMoves({ userId, extraMoves: next });
  return next;
}

export function claimExtraMoves(userId: string, amount = GAME_EXTRA_MOVES_COUNT): number {
  const have = extraMovesOf(userId);
  if (have < amount) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "Buy extra moves on the website first.",
    });
  }
  const next = have - amount;
  extraMovesByUser.set(userId, next);
  void saveGameExtraMoves({ userId, extraMoves: next });
  return amount;
}

export function extraMovesBalance(userId: string): number {
  if (!extraMovesHydrated) return extraMovesOf(userId);
  return extraMovesOf(userId);
}
