/**
 * Owner-only GameForge public-build control.
 * One trial game exists (UR Glow). Nothing else builds until the owner says yes.
 */

import { randomUUID } from "crypto";
import { TRPCError } from "@trpc/server";
import { PULSE_ORBS_SPEC, type PlayableGameSpec } from "../../lib/match3-game-spec";
import { sanitizeUserText } from "./input-sanitize";
import { GAME_IDEA_MAX } from "../../lib/match3-game-spec";
import {
  loadGameBuildControl,
  saveGameBuildControl,
  type StoredGameBuildControl,
  type StoredWaitingGameIdea,
} from "./games-persistence";

export type GameBuildControlView = {
  trial: PlayableGameSpec;
  trialNote: string;
  buildingEnabled: boolean;
  approvedNext: boolean;
  waiting: StoredWaitingGameIdea[];
  lastBuiltAt: string | null;
  message: string;
};

const DEFAULT: StoredGameBuildControl = {
  buildingEnabled: false,
  approvedBuildsRemaining: 0,
  lastBuiltAt: null,
  waiting: [],
};

let control: StoredGameBuildControl = { ...DEFAULT, waiting: [] };

export function _resetGameBuildControlForTests(): void {
  control = { ...DEFAULT, waiting: [] };
}

export function restoreGameBuildControl(row: StoredGameBuildControl | null): void {
  control = row
    ? {
        buildingEnabled: row.buildingEnabled,
        approvedBuildsRemaining: Math.max(0, row.approvedBuildsRemaining),
        lastBuiltAt: row.lastBuiltAt,
        waiting: row.waiting ?? [],
      }
    : { ...DEFAULT, waiting: [] };
}

export async function hydrateGameBuildControlFromDatabase(): Promise<void> {
  restoreGameBuildControl(await loadGameBuildControl());
}

function persist(): void {
  void saveGameBuildControl({
    ...control,
    waiting: control.waiting.slice(0, 20),
  });
}

export function getGameBuildControl(): GameBuildControlView {
  const approvedNext = control.approvedBuildsRemaining > 0 && control.buildingEnabled;
  return {
    trial: PULSE_ORBS_SPEC,
    trialNote:
      "UR Glow is the one trial so you can try the engine. Every game stays on the UR look — site colors, the UR name, learning and specialist subjects. Nothing else builds until you say yes.",
    buildingEnabled: control.buildingEnabled,
    approvedNext,
    waiting: control.waiting,
    lastBuiltAt: control.lastBuiltAt,
    message: control.buildingEnabled
      ? approvedNext
        ? "Building is on and you approved the next game. Build that one, then it waits again."
        : "Building is on, but it is waiting. Approve the next game when you want one."
      : "Building is off. The trial stays. No new public games until you turn building on and approve the next one.",
  };
}

export function setGameBuildingEnabled(enabled: boolean): GameBuildControlView {
  control.buildingEnabled = enabled;
  if (!enabled) control.approvedBuildsRemaining = 0;
  persist();
  return getGameBuildControl();
}

export function queueWaitingGameIdea(idea: string): GameBuildControlView {
  const cleaned = sanitizeUserText(idea, GAME_IDEA_MAX);
  if (cleaned.length < 8) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Type a longer game idea." });
  }
  control.waiting = [
    { id: `wait-${randomUUID().slice(0, 10)}`, idea: cleaned, queuedAt: new Date().toISOString() },
    ...control.waiting,
  ].slice(0, 20);
  persist();
  return getGameBuildControl();
}

export function approveNextPublicGame(): GameBuildControlView {
  if (!control.buildingEnabled) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Turn building on first, then approve the next game.",
    });
  }
  control.approvedBuildsRemaining = 1;
  persist();
  return getGameBuildControl();
}

export function dismissWaitingGameIdea(id: string): GameBuildControlView {
  control.waiting = control.waiting.filter((row) => row.id !== id);
  persist();
  return getGameBuildControl();
}

/** Call before an owner public build. Consumes the one approval. */
export function assertAndConsumeApprovedBuild(): StoredWaitingGameIdea | null {
  if (!control.buildingEnabled) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Building is off. Turn it on in Administration → Games, then approve the next game.",
    });
  }
  if (control.approvedBuildsRemaining < 1) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "The trial is done. Approve the next game in Administration before GameForge builds another.",
    });
  }
  control.approvedBuildsRemaining = 0;
  control.lastBuiltAt = new Date().toISOString();
  const next = control.waiting[0] ?? null;
  if (next) control.waiting = control.waiting.slice(1);
  persist();
  return next;
}
