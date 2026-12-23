/**
 * In-progress card and board games. Memory is the live copy.
 * MySQL keeps the same rows when the database is up. Tests stay in memory.
 */

import { TRPCError } from "@trpc/server";
import { isGamesPageTab, isTableGameId, type GamesPageTab, type TableGameId } from "../../lib/table-games/ids";
import { TABLE_STATE_JSON_MAX } from "../../lib/table-games/save-schema";
import {
  applyTableGameAction,
  createTableGame,
  type TableGameAction,
  type TableGameState,
} from "../../lib/table-games/session";
import {
  loadMemberTableGames,
  loadMemberTableGamesUi,
  saveMemberTableGame,
  saveMemberTableGamesUi,
} from "./games-persistence";
import {
  _clearTableInvitesForTests,
  findSharedTableForUser,
  hydrateSharedTablesFromDatabase,
  playSharedTableAction,
  saveSharedTableState,
  viewForUser,
} from "./table-invite-service";
import { hidePrivateTableState } from "../../lib/table-games/session";
import { startEuchreComputer } from "../../lib/table-games/euchre";
import { startPinochleComputer } from "../../lib/table-games/pinochle";
import { playSpadesComputer } from "../../lib/table-games/spades";
import { playHeartsComputer } from "../../lib/table-games/hearts";
import {
  _clearTableSeatLooksForTests,
  hydrateTableSeatLooksFromDatabase,
  seatLookView,
} from "./table-seat-look-service";

export type TableGameView = "rules" | "play";

type SavedGame = {
  state: TableGameState;
  viewTab: TableGameView;
  updatedAt: string;
};

const gamesByUser = new Map<string, Map<TableGameId, SavedGame>>();
const uiByUser = new Map<string, GamesPageTab>();

function keyOf(userId: string): string {
  return userId.slice(0, 128);
}

function userGames(userId: string): Map<TableGameId, SavedGame> {
  const key = keyOf(userId);
  const existing = gamesByUser.get(key);
  if (existing) return existing;
  const created = new Map<TableGameId, SavedGame>();
  gamesByUser.set(key, created);
  return created;
}

function parseState(gameId: TableGameId, raw: string): TableGameState | null {
  if (raw.length > TABLE_STATE_JSON_MAX) return null;
  try {
    const parsed = JSON.parse(raw) as TableGameState;
    if (!parsed || parsed.gameId !== gameId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function _clearTableGamesForTests(): void {
  gamesByUser.clear();
  uiByUser.clear();
  _clearTableInvitesForTests();
  _clearTableSeatLooksForTests();
}

export function restoreTableGames(
  rows: Array<{ userId: string; gameId: string; stateJson: string; viewTab: string; updatedAt: string }>,
): void {
  gamesByUser.clear();
  for (const row of rows) {
    if (!isTableGameId(row.gameId)) continue;
    const state = parseState(row.gameId, row.stateJson);
    if (!state) continue;
    userGames(row.userId).set(row.gameId, {
      state,
      viewTab: row.viewTab === "play" ? "play" : "rules",
      updatedAt: row.updatedAt,
    });
  }
}

export function restoreTableGamesUi(rows: Array<{ userId: string; selectedTab: string }>): void {
  uiByUser.clear();
  for (const row of rows) {
    if (isGamesPageTab(row.selectedTab)) uiByUser.set(keyOf(row.userId), row.selectedTab);
  }
}

export async function hydrateTableGamesFromDatabase(): Promise<void> {
  restoreTableGames(await loadMemberTableGames());
  restoreTableGamesUi(await loadMemberTableGamesUi());
  await hydrateSharedTablesFromDatabase();
  await hydrateTableSeatLooksFromDatabase();
}

function resumeCardGame(state: TableGameState): TableGameState {
  if (state.gameId === "euchre") return startEuchreComputer(state);
  if (state.gameId === "pinochle") return startPinochleComputer(state);
  if (state.gameId === "spades") return playSpadesComputer(state);
  if (state.gameId === "hearts") return playHeartsComputer(state);
  return state;
}

function persistGame(userId: string, gameId: TableGameId, saved: SavedGame): void {
  void saveMemberTableGame({
    userId: keyOf(userId),
    gameId,
    stateJson: JSON.stringify(saved.state),
    viewTab: saved.viewTab,
    updatedAt: saved.updatedAt,
  });
}

function persistUi(userId: string, selectedTab: GamesPageTab): void {
  void saveMemberTableGamesUi({
    userId: keyOf(userId),
    selectedTab,
    updatedAt: new Date().toISOString(),
  });
}

export function getTableGamesUi(userId: string): { selectedTab: GamesPageTab } {
  return { selectedTab: uiByUser.get(keyOf(userId)) ?? "glow" };
}

export function saveTableGamesUi(userId: string, selectedTab: GamesPageTab): { selectedTab: GamesPageTab } {
  if (!isGamesPageTab(selectedTab)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "That games tab is not on this page." });
  }
  uiByUser.set(keyOf(userId), selectedTab);
  persistUi(userId, selectedTab);
  return { selectedTab };
}

export function loadOrStartTableGame(userId: string, gameId: TableGameId): SavedGame {
  const shared = findSharedTableForUser(userId, gameId);
  if (shared) {
    return {
      state: shared.state,
      viewTab: shared.views[userId] ?? "rules",
      updatedAt: shared.updatedAt,
    };
  }
  const existing = userGames(userId).get(gameId);
  if (existing) {
    const resumed = resumeCardGame(existing.state);
    if (JSON.stringify(resumed) !== JSON.stringify(existing.state)) {
      const saved: SavedGame = { ...existing, state: resumed, updatedAt: new Date().toISOString() };
      userGames(userId).set(gameId, saved);
      persistGame(userId, gameId, saved);
      return saved;
    }
    return existing;
  }
  const saved: SavedGame = {
    state: createTableGame(gameId),
    viewTab: "rules",
    updatedAt: new Date().toISOString(),
  };
  userGames(userId).set(gameId, saved);
  persistGame(userId, gameId, saved);
  return saved;
}

export function saveTableGameView(userId: string, gameId: TableGameId, viewTab: TableGameView): SavedGame {
  const shared = findSharedTableForUser(userId, gameId);
  if (shared) {
    const next = saveSharedTableState(shared, shared.state, viewTab, userId);
    return { state: next.state, viewTab, updatedAt: next.updatedAt };
  }
  const current = loadOrStartTableGame(userId, gameId);
  const saved: SavedGame = { ...current, viewTab, updatedAt: new Date().toISOString() };
  userGames(userId).set(gameId, saved);
  persistGame(userId, gameId, saved);
  return saved;
}

export function playTableGameAction(userId: string, gameId: TableGameId, action: TableGameAction): SavedGame {
  const shared = findSharedTableForUser(userId, gameId);
  if (shared) {
    const next = playSharedTableAction(userId, gameId, action);
    return { state: next.state, viewTab: "play", updatedAt: next.updatedAt };
  }
  const current = loadOrStartTableGame(userId, gameId);
  const nextState = applyTableGameAction(current.state, action);
  const json = JSON.stringify(nextState);
  if (json.length > TABLE_STATE_JSON_MAX) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "That game could not be saved." });
  }
  const saved: SavedGame = {
    state: nextState,
    viewTab: "play",
    updatedAt: new Date().toISOString(),
  };
  userGames(userId).set(gameId, saved);
  persistGame(userId, gameId, saved);
  return saved;
}

export function peekTableGame(userId: string, gameId: TableGameId): SavedGame | null {
  const shared = findSharedTableForUser(userId, gameId);
  if (shared) {
    return {
      state: shared.state,
      viewTab: shared.views[userId] ?? "rules",
      updatedAt: shared.updatedAt,
    };
  }
  return userGames(userId).get(gameId) ?? null;
}

export function loadTableGameForViewer(userId: string, gameId: TableGameId) {
  const shared = findSharedTableForUser(userId, gameId);
  if (shared) return viewForUser(shared, userId);
  const saved = loadOrStartTableGame(userId, gameId);
  return {
    tableId: null as string | null,
    mySeat: 0,
    seats: [
      { seat: 0, userId, name: "You", kind: "human" as const, look: seatLookView(userId) },
      ...Array.from({ length: gameId === "chess" || gameId === "checkers" || gameId === "backgammon" ? 1 : 3 }, (_, i) => ({
        seat: i + 1,
        userId: null,
        name: "Computer",
        kind: "computer" as const,
        look: seatLookView(null),
      })),
    ],
    state: hidePrivateTableState(saved.state, 0),
    viewTab: saved.viewTab,
    updatedAt: saved.updatedAt,
  };
}
