/**
 * Public games catalog + private member drafts. Specs only — no art or video blobs.
 */

import { randomUUID } from "crypto";
import { TRPCError } from "@trpc/server";
import { isoWeekId } from "../../lib/games-week";
import {
  PULSE_ORBS_SPEC,
  playableSpecHasNoCode,
  sanitizePlayableGameSpec,
  type PlayableGameSpec,
} from "../../lib/match3-game-spec";
import { sanitizeUserText } from "./input-sanitize";
import { GAME_IDEA_MAX } from "../../lib/match3-game-spec";
import { buildPlayableSpecFromIdea } from "./game-forge-spec-service";
import {
  loadMemberGameDrafts,
  loadPublishedGames,
  loadWeeklyGameSlots,
  saveMemberGameDraft,
  savePublishedGame,
  saveWeeklyGameSlot,
  type StoredWeeklySlot,
} from "./games-persistence";
import { assertAndConsumeApprovedBuild } from "./game-build-control-service";

const published = new Map<string, PlayableGameSpec>();
const drafts = new Map<string, { userId: string; spec: PlayableGameSpec }>();
const weekly = new Map<string, StoredWeeklySlot>();
const MEMBER_DRAFT_MAX = 8;

export function _clearGamesCatalogForTests(): void {
  published.clear();
  drafts.clear();
  weekly.clear();
}

export function restorePublishedGames(specs: PlayableGameSpec[]): void {
  published.clear();
  for (const spec of specs) {
    if (playableSpecHasNoCode(spec)) published.set(spec.id, spec);
  }
}

export function restoreMemberDrafts(rows: Array<{ userId: string; spec: PlayableGameSpec }>): void {
  drafts.clear();
  for (const row of rows) drafts.set(row.spec.id, row);
}

export function restoreWeeklySlots(rows: StoredWeeklySlot[]): void {
  weekly.clear();
  for (const row of rows) weekly.set(row.weekId, row);
}

export async function hydrateGamesCatalogFromDatabase(): Promise<void> {
  restorePublishedGames(await loadPublishedGames());
  restoreMemberDrafts(await loadMemberGameDrafts());
  restoreWeeklySlots(await loadWeeklyGameSlots());
}

export function listPublicGames(): PlayableGameSpec[] {
  const extras = [...published.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return [PULSE_ORBS_SPEC, ...extras.filter((g) => g.id !== PULSE_ORBS_SPEC.id)];
}

export function getPublicOrOwnedGame(params: {
  gameId: string;
  userId: string;
  isPlatformOwner: boolean;
}): PlayableGameSpec {
  if (params.gameId === PULSE_ORBS_SPEC.id) return PULSE_ORBS_SPEC;
  const pub = published.get(params.gameId);
  if (pub) return pub;
  const draft = drafts.get(params.gameId);
  if (draft && (draft.userId === params.userId || params.isPlatformOwner)) return draft.spec;
  const slot = [...weekly.values()].find((row) => {
    try {
      const spec = JSON.parse(row.specJson) as PlayableGameSpec;
      return spec.id === params.gameId;
    } catch {
      return false;
    }
  });
  if (slot && params.isPlatformOwner) {
    return sanitizePlayableGameSpec(JSON.parse(slot.specJson), {
      id: params.gameId,
      origin: "owner",
    });
  }
  throw new TRPCError({ code: "NOT_FOUND", message: "Game not found." });
}

export function listMemberDrafts(userId: string): PlayableGameSpec[] {
  return [...drafts.values()]
    .filter((row) => row.userId === userId)
    .map((row) => row.spec)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function saveMemberDraft(params: {
  userId: string;
  spec: PlayableGameSpec;
}): Promise<PlayableGameSpec> {
  const mine = listMemberDrafts(params.userId);
  if (mine.length >= MEMBER_DRAFT_MAX) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "You already have several private games. Play one of those, or delete is not in this first version — wait until a slot frees.",
    });
  }
  const spec = sanitizePlayableGameSpec(params.spec, {
    id: params.spec.id || `draft-${randomUUID().slice(0, 12)}`,
    origin: "member",
    createdAt: params.spec.createdAt,
  });
  if (!playableSpecHasNoCode(spec)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "That spec was not safe to save." });
  }
  drafts.set(spec.id, { userId: params.userId, spec });
  void saveMemberGameDraft(spec, params.userId);
  return spec;
}

export function getWeeklySlot(at = new Date()): {
  weekId: string;
  status: "empty" | "review" | "published";
  idea: string | null;
  spec: PlayableGameSpec | null;
  usedThisWeek: boolean;
} {
  const weekId = isoWeekId(at);
  const slot = weekly.get(weekId);
  if (!slot) {
    return { weekId, status: "empty", idea: null, spec: null, usedThisWeek: false };
  }
  let spec: PlayableGameSpec | null = null;
  try {
    spec = sanitizePlayableGameSpec(JSON.parse(slot.specJson), { id: JSON.parse(slot.specJson).id, origin: "owner" });
  } catch {
    spec = null;
  }
  return {
    weekId,
    status: slot.status,
    idea: slot.idea,
    spec,
    usedThisWeek: true,
  };
}

export async function buildWeeklyReview(params: {
  ownerUserId: string;
  idea: string;
  at?: Date;
}): Promise<{ weekId: string; spec: PlayableGameSpec; status: "review" }> {
  const weekId = isoWeekId(params.at ?? new Date());
  const existing = weekly.get(weekId);
  if (existing?.status === "published") {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "This week's public game is already published. Next week you get another slot.",
    });
  }
  const waiting = assertAndConsumeApprovedBuild();
  const idea = sanitizeUserText(waiting?.idea || params.idea, GAME_IDEA_MAX);
  const spec = await buildPlayableSpecFromIdea({
    idea,
    origin: "owner",
    isPlatformOwner: true,
  });
  const slot: StoredWeeklySlot = {
    weekId,
    idea,
    specJson: JSON.stringify(spec),
    status: "review",
    builtAt: new Date().toISOString(),
    publishedAt: null,
  };
  weekly.set(weekId, slot);
  void saveWeeklyGameSlot(slot);
  return { weekId, spec, status: "review" };
}

export function publishWeeklyReview(params: {
  ownerUserId: string;
  at?: Date;
}): PlayableGameSpec {
  const weekId = isoWeekId(params.at ?? new Date());
  const slot = weekly.get(weekId);
  if (!slot || slot.status !== "review") {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "Build this week's game and review it before you publish.",
    });
  }
  let raw: unknown;
  try {
    raw = JSON.parse(slot.specJson);
  } catch {
    throw new TRPCError({ code: "BAD_REQUEST", message: "That weekly spec was not safe." });
  }
  const spec = sanitizePlayableGameSpec(raw, {
    id: (raw as { id?: string }).id ?? `week-${weekId}`,
    origin: "owner",
  });
  if (!playableSpecHasNoCode(spec)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "That spec was not safe to publish." });
  }
  published.set(spec.id, spec);
  const next: StoredWeeklySlot = {
    ...slot,
    status: "published",
    publishedAt: new Date().toISOString(),
  };
  weekly.set(weekId, next);
  void savePublishedGame(spec, params.ownerUserId);
  void saveWeeklyGameSlot(next);
  return spec;
}

/** Owner may publish a reviewed spec (weekly or an explicit safe spec). Members cannot. */
export function publishOwnerSpec(params: {
  ownerUserId: string;
  spec: PlayableGameSpec;
}): PlayableGameSpec {
  assertAndConsumeApprovedBuild();
  const spec = sanitizePlayableGameSpec(params.spec, {
    id: params.spec.id || `game-${randomUUID().slice(0, 12)}`,
    origin: "owner",
    createdAt: params.spec.createdAt,
  });
  if (!playableSpecHasNoCode(spec)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "That spec was not safe to publish." });
  }
  published.set(spec.id, spec);
  void savePublishedGame(spec, params.ownerUserId);
  return spec;
}
