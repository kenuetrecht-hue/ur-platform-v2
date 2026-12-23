/**
 * Friend invites for private table games. Accepted friends only.
 * Empty chairs stay computers until a friend accepts.
 */

import { randomUUID } from "crypto";
import { TRPCError } from "@trpc/server";
import { isTableGameId, type TableGameId } from "../../lib/table-games/ids";
import { cardSeatCount } from "../../lib/table-games/seats";
import {
  applyTableGameAction,
  createTableGame,
  hidePrivateTableState,
  type TableGameAction,
  type TableGameState,
} from "../../lib/table-games/session";
import { TABLE_STATE_JSON_MAX } from "../../lib/table-games/save-schema";
import { sanitizeUserText } from "./input-sanitize";
import { listFriends } from "./social-service";
import { seatLookView } from "./table-seat-look-service";
import {
  loadSharedGameInvites,
  loadSharedGameTables,
  saveSharedGameInvite,
  saveSharedGameTable,
} from "./games-persistence";

export type SharedSeat = {
  seat: number;
  userId: string | null;
  name: string;
  kind: "human" | "computer";
};

export type SharedTable = {
  id: string;
  gameId: TableGameId;
  hostUserId: string;
  seats: SharedSeat[];
  state: TableGameState;
  views: Record<string, "rules" | "play">;
  updatedAt: string;
};

export type SharedInvite = {
  id: string;
  tableId: string;
  gameId: TableGameId;
  fromUserId: string;
  toUserId: string;
  seat: number;
  status: "pending" | "accepted" | "declined";
  createdAt: string;
};

const tables = new Map<string, SharedTable>();
const invites = new Map<string, SharedInvite>();
const tableByUserGame = new Map<string, string>();

function userGameKey(userId: string, gameId: TableGameId): string {
  return `${userId.slice(0, 128)}:${gameId}`;
}

function persistTable(table: SharedTable): void {
  void saveSharedGameTable({
    id: table.id,
    gameId: table.gameId,
    hostUserId: table.hostUserId,
    payloadJson: JSON.stringify(table),
    updatedAt: table.updatedAt,
  });
}

function persistInvite(invite: SharedInvite): void {
  void saveSharedGameInvite(invite);
}

function indexTable(table: SharedTable): void {
  tables.set(table.id, table);
  for (const seat of table.seats) {
    if (seat.userId) tableByUserGame.set(userGameKey(seat.userId, table.gameId), table.id);
  }
}

export function _clearTableInvitesForTests(): void {
  tables.clear();
  invites.clear();
  tableByUserGame.clear();
}

export function restoreSharedTables(rows: Array<{ payloadJson: string }>): void {
  tables.clear();
  tableByUserGame.clear();
  for (const row of rows) {
    try {
      const parsed = JSON.parse(row.payloadJson) as SharedTable;
      if (!parsed?.id || !isTableGameId(parsed.gameId) || !parsed.state) continue;
      indexTable(parsed);
    } catch {
      /* skip broken rows */
    }
  }
}

export function restoreSharedInvites(rows: SharedInvite[]): void {
  invites.clear();
  for (const row of rows) {
    if (!isTableGameId(row.gameId)) continue;
    invites.set(row.id, row);
  }
}

export async function hydrateSharedTablesFromDatabase(): Promise<void> {
  restoreSharedTables(await loadSharedGameTables());
  restoreSharedInvites(
    (await loadSharedGameInvites())
      .filter((row) => row.status === "pending" || row.status === "accepted" || row.status === "declined")
      .map((row) => ({
        ...row,
        gameId: row.gameId as TableGameId,
        status: row.status as SharedInvite["status"],
      })),
  );
}

export function areAcceptedFriends(userId: string, friendUserId: string): boolean {
  return listFriends(userId).some((friend) => friend.peerUserId === friendUserId);
}

export function listInviteFriends(userId: string): Array<{ userId: string; name: string }> {
  return listFriends(userId).map((friend) => ({
    userId: friend.peerUserId,
    name: sanitizeUserText(friend.peerName || "Friend", 80),
  }));
}

function humanSeatsOf(table: SharedTable): number[] {
  return table.seats.filter((seat) => seat.kind === "human" && seat.userId).map((seat) => seat.seat);
}

function seatOf(table: SharedTable, userId: string): SharedSeat | undefined {
  return table.seats.find((seat) => seat.userId === userId);
}

export function findSharedTableForUser(userId: string, gameId: TableGameId): SharedTable | null {
  const id = tableByUserGame.get(userGameKey(userId, gameId));
  return id ? tables.get(id) ?? null : null;
}

export function getSharedTable(tableId: string): SharedTable | null {
  return tables.get(tableId) ?? null;
}

function makeSoloSeats(gameId: TableGameId, hostUserId: string, hostName: string): SharedSeat[] {
  const count = cardSeatCount(gameId);
  return Array.from({ length: count }, (_, seat) =>
    seat === 0
      ? { seat, userId: hostUserId, name: sanitizeUserText(hostName, 80) || "You", kind: "human" as const }
      : { seat, userId: null, name: "Computer", kind: "computer" as const },
  );
}

export function ensureSharedTable(params: {
  userId: string;
  userName: string;
  gameId: TableGameId;
  state: TableGameState;
  viewTab: "rules" | "play";
}): SharedTable {
  const existing = findSharedTableForUser(params.userId, params.gameId);
  if (existing) return existing;
  const table: SharedTable = {
    id: randomUUID(),
    gameId: params.gameId,
    hostUserId: params.userId,
    seats: makeSoloSeats(params.gameId, params.userId, params.userName),
    state: params.state,
    views: { [params.userId]: params.viewTab },
    updatedAt: new Date().toISOString(),
  };
  indexTable(table);
  persistTable(table);
  return table;
}

export function saveSharedTableState(table: SharedTable, state: TableGameState, viewTab?: "rules" | "play", userId?: string): SharedTable {
  const json = JSON.stringify(state);
  if (json.length > TABLE_STATE_JSON_MAX) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "That game could not be saved." });
  }
  const next: SharedTable = {
    ...table,
    state,
    views: userId && viewTab ? { ...table.views, [userId]: viewTab } : table.views,
    updatedAt: new Date().toISOString(),
  };
  indexTable(next);
  persistTable(next);
  return next;
}

export function inviteFriendToTable(params: {
  userId: string;
  userName: string;
  gameId: TableGameId;
  friendUserId: string;
  state: TableGameState;
  viewTab: "rules" | "play";
}): { table: SharedTable; invite: SharedInvite } {
  if (params.friendUserId === params.userId) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "You cannot invite yourself." });
  }
  if (!areAcceptedFriends(params.userId, params.friendUserId)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "You can only invite an accepted friend." });
  }
  const table = ensureSharedTable(params);
  if (!seatOf(table, params.userId)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "You are not seated at this table." });
  }
  if (seatOf(table, params.friendUserId)) {
    throw new TRPCError({ code: "CONFLICT", message: "That friend is already at this table." });
  }
  const open = table.seats.find((seat) => seat.kind === "computer");
  if (!open) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "This table has no open seat." });
  }
  const pending = [...invites.values()].find(
    (row) => row.tableId === table.id && row.toUserId === params.friendUserId && row.status === "pending",
  );
  if (pending) return { table, invite: pending };
  const invite: SharedInvite = {
    id: randomUUID(),
    tableId: table.id,
    gameId: table.gameId,
    fromUserId: params.userId,
    toUserId: params.friendUserId,
    seat: open.seat,
    status: "pending",
    createdAt: new Date().toISOString(),
  };
  invites.set(invite.id, invite);
  persistInvite(invite);
  return { table, invite };
}

export function listInvitesForUser(userId: string): SharedInvite[] {
  return [...invites.values()].filter(
    (row) => row.status === "pending" && (row.toUserId === userId || row.fromUserId === userId),
  );
}

export function acceptTableInvite(userId: string, inviteId: string, userName: string): SharedTable {
  const invite = invites.get(inviteId);
  if (!invite || invite.toUserId !== userId) {
    throw new TRPCError({ code: "NOT_FOUND", message: "That invite is not for you." });
  }
  if (invite.status !== "pending") {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "That invite is no longer open." });
  }
  const table = tables.get(invite.tableId);
  if (!table) throw new TRPCError({ code: "NOT_FOUND", message: "That table is gone." });
  const seat = table.seats.find((row) => row.seat === invite.seat);
  if (!seat || seat.kind !== "computer") {
    throw new TRPCError({ code: "CONFLICT", message: "That seat is no longer open." });
  }
  const next: SharedTable = {
    ...table,
    seats: table.seats.map((row) =>
      row.seat === invite.seat
        ? { seat: row.seat, userId, name: sanitizeUserText(userName, 80) || "Friend", kind: "human" }
        : row,
    ),
    views: { ...table.views, [userId]: "play" },
    updatedAt: new Date().toISOString(),
  };
  invite.status = "accepted";
  persistInvite(invite);
  indexTable(next);
  persistTable(next);
  return next;
}

export function declineTableInvite(userId: string, inviteId: string): SharedInvite {
  const invite = invites.get(inviteId);
  if (!invite || invite.toUserId !== userId) {
    throw new TRPCError({ code: "NOT_FOUND", message: "That invite is not for you." });
  }
  invite.status = "declined";
  persistInvite(invite);
  return invite;
}

export function assertCanSeeTable(userId: string, tableId: string): SharedTable {
  const table = tables.get(tableId);
  if (!table) throw new TRPCError({ code: "NOT_FOUND", message: "That table was not found." });
  if (seatOf(table, userId)) return table;
  const invited = [...invites.values()].some(
    (row) => row.tableId === tableId && row.toUserId === userId && row.status === "pending",
  );
  if (invited) return table;
  throw new TRPCError({ code: "FORBIDDEN", message: "You cannot open a table you are not invited to." });
}

export function playSharedTableAction(userId: string, gameId: TableGameId, action: TableGameAction): SharedTable {
  const table = findSharedTableForUser(userId, gameId);
  if (!table) throw new TRPCError({ code: "NOT_FOUND", message: "That table was not found." });
  const seat = seatOf(table, userId);
  if (!seat) throw new TRPCError({ code: "FORBIDDEN", message: "You are not seated at this table." });
  const nextState = applyTableGameAction(table.state, action, {
    actingSeat: seat.seat,
    humanSeats: humanSeatsOf(table),
  });
  return saveSharedTableState(table, nextState, "play", userId);
}

export function viewForUser(table: SharedTable, userId: string): {
  tableId: string;
  mySeat: number;
  seats: SharedSeat[];
  state: TableGameState;
  viewTab: "rules" | "play";
  updatedAt: string;
} {
  const seat = seatOf(table, userId);
  if (!seat) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Accept the invite before you sit at this table." });
  }
  return {
    tableId: table.id,
    mySeat: seat.seat,
    seats: table.seats.map((row) => ({
      ...row,
      name: sanitizeUserText(row.name, 80),
      look: seatLookView(row.userId),
    })),
    state: hidePrivateTableState(table.state, seat.seat),
    viewTab: table.views[userId] ?? "rules",
    updatedAt: table.updatedAt,
  };
}

export function startFreshSharedGame(table: SharedTable): SharedTable {
  return saveSharedTableState(table, createTableGame(table.gameId, humanSeatsOf(table)));
}
