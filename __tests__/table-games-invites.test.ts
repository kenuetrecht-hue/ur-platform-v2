import { beforeEach, describe, expect, it } from "vitest";
import { TRPCError } from "@trpc/server";
import {
  _resetSocialStateForTests,
  acceptFriendRequest,
  registerSocialUser,
  sendFriendRequest,
} from "../server/_core/social-service";
import { _clearTableGamesForTests, loadOrStartTableGame, playTableGameAction } from "../server/_core/table-games-service";
import {
  acceptTableInvite,
  assertCanSeeTable,
  findSharedTableForUser,
  inviteFriendToTable,
  restoreSharedInvites,
  restoreSharedTables,
  viewForUser,
} from "../server/_core/table-invite-service";

function makeFriends(a: string, b: string) {
  registerSocialUser({ userId: a, email: `${a}@ur.test`, displayName: a });
  registerSocialUser({ userId: b, email: `${b}@ur.test`, displayName: b });
  const request = sendFriendRequest({
    fromUserId: a,
    fromEmail: `${a}@ur.test`,
    fromName: a,
    toEmail: `${b}@ur.test`,
  });
  acceptFriendRequest({ userId: b, friendshipId: request.id });
}

describe("table game friend invites", () => {
  beforeEach(() => {
    _resetSocialStateForTests();
    _clearTableGamesForTests();
  });

  it("lets a player invite an accepted friend, and the friend must accept before sitting", () => {
    makeFriends("host-1", "friend-1");
    const started = loadOrStartTableGame("host-1", "chess");
    const invited = inviteFriendToTable({
      userId: "host-1",
      userName: "Host",
      gameId: "chess",
      friendUserId: "friend-1",
      state: started.state,
      viewTab: "play",
    });
    expect(invited.invite.status).toBe("pending");
    expect(findSharedTableForUser("friend-1", "chess")).toBeNull();
    expect(() => viewForUser(invited.table, "friend-1")).toThrow(TRPCError);

    const seated = acceptTableInvite("friend-1", invited.invite.id, "Friend");
    expect(seated.seats.some((seat) => seat.userId === "friend-1" && seat.kind === "human")).toBe(true);
    expect(findSharedTableForUser("friend-1", "chess")?.id).toBe(seated.id);
  });

  it("keeps the same shared board after a reload for both seated players", () => {
    makeFriends("host-2", "friend-2");
    const started = loadOrStartTableGame("host-2", "chess");
    const invited = inviteFriendToTable({
      userId: "host-2",
      userName: "Host",
      gameId: "chess",
      friendUserId: "friend-2",
      state: started.state,
      viewTab: "play",
    });
    acceptTableInvite("friend-2", invited.invite.id, "Friend");
    const shared = findSharedTableForUser("host-2", "chess");
    expect(shared?.state.gameId).toBe("chess");
    if (shared?.state.gameId !== "chess") throw new Error("chess");
    if (shared.state.board[52]?.type === "p") {
      const whiteSeat = shared.state.human === "w" ? 0 : 1;
      const mover = whiteSeat === 0 ? "host-2" : "friend-2";
      playTableGameAction(mover, "chess", { kind: "chess", from: 52, to: 36 });
    }
    const hostView = viewForUser(findSharedTableForUser("host-2", "chess")!, "host-2");
    const friendView = viewForUser(findSharedTableForUser("friend-2", "chess")!, "friend-2");
    expect(hostView.state.gameId).toBe("chess");
    expect(friendView.state.gameId).toBe("chess");
    if (hostView.state.gameId !== "chess" || friendView.state.gameId !== "chess") throw new Error("chess");
    expect(hostView.state.board).toEqual(friendView.state.board);
    expect(hostView.state.opening?.rounds).toEqual(friendView.state.opening?.rounds);
    expect(hostView.tableId).toBe(friendView.tableId);

    const payload = JSON.stringify(findSharedTableForUser("host-2", "chess"));
    _clearTableGamesForTests();
    restoreSharedTables([{ payloadJson: payload }]);
    restoreSharedInvites([]);
    const reloadedHost = findSharedTableForUser("host-2", "chess");
    const reloadedFriend = findSharedTableForUser("friend-2", "chess");
    expect(reloadedHost?.id).toBe(reloadedFriend?.id);
    expect(reloadedHost?.state.gameId).toBe("chess");
    if (reloadedHost?.state.gameId !== "chess") throw new Error("chess");
    if (hostView.state.gameId !== "chess") throw new Error("chess");
    expect(reloadedHost.state.board).toEqual(hostView.state.board);
    expect(reloadedHost.state.opening?.firstSeat).toBe(hostView.state.opening?.firstSeat);
  });

  it("refuses a stranger and a non-friend invite", () => {
    makeFriends("host-3", "friend-3");
    registerSocialUser({ userId: "stranger-3", email: "stranger-3@ur.test", displayName: "Stranger" });
    const started = loadOrStartTableGame("host-3", "hearts");
    expect(() =>
      inviteFriendToTable({
        userId: "host-3",
        userName: "Host",
        gameId: "hearts",
        friendUserId: "stranger-3",
        state: started.state,
        viewTab: "play",
      }),
    ).toThrow(TRPCError);

    const invited = inviteFriendToTable({
      userId: "host-3",
      userName: "Host",
      gameId: "hearts",
      friendUserId: "friend-3",
      state: started.state,
      viewTab: "play",
    });
    expect(() => assertCanSeeTable("stranger-3", invited.table.id)).toThrow(TRPCError);
    expect(() => acceptTableInvite("stranger-3", invited.invite.id, "Stranger")).toThrow(TRPCError);
  });

  it("fills empty card seats with computers and still lets a friend take one chair", () => {
    makeFriends("host-4", "friend-4");
    const started = loadOrStartTableGame("host-4", "spades");
    const invited = inviteFriendToTable({
      userId: "host-4",
      userName: "Host",
      gameId: "spades",
      friendUserId: "friend-4",
      state: started.state,
      viewTab: "play",
    });
    const seated = acceptTableInvite("friend-4", invited.invite.id, "Friend");
    expect(seated.seats.filter((seat) => seat.kind === "human")).toHaveLength(2);
    expect(seated.seats.filter((seat) => seat.kind === "computer")).toHaveLength(2);
  });
});
