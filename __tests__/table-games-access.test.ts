import { beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { TRPCError } from "@trpc/server";
import {
  _clearPaidMembershipsForTests,
  recordPaidMembership,
} from "../server/_core/access-entitlements";
import { _clearAiSubscriptionsForTests } from "../server/_core/ai-subscription-service";
import { _clearGameUnlocksForTests, assertCanPlayGames, getGamesAccess } from "../server/_core/games-access-service";
import { _clearTableGamesForTests, loadOrStartTableGame } from "../server/_core/table-games-service";
import { tableGameActionSchema, tableGameIdSchema } from "../lib/table-games/save-schema";

describe("table games access", () => {
  beforeEach(() => {
    _clearPaidMembershipsForTests();
    _clearAiSubscriptionsForTests();
    _clearGameUnlocksForTests();
    _clearTableGamesForTests();
  });

  it("lets the owner play table games", () => {
    const access = getGamesAccess({ userId: "owner", email: "owner@example.com", isPlatformOwner: true });
    expect(access.canPlay).toBe(true);
    const game = loadOrStartTableGame("owner", "backgammon");
    expect(game.state.gameId).toBe("backgammon");
  });

  it("blocks a member without a membership from table games", () => {
    expect(() =>
      assertCanPlayGames({ userId: "member-1", email: "fan@example.com", isPlatformOwner: false }),
    ).toThrow(TRPCError);
  });

  it("lets a paying member start a saved table", () => {
    recordPaidMembership({
      userId: "member-2",
      userEmail: "paid@example.com",
      plan: "month",
      durationDays: 30,
    });
    expect(
      assertCanPlayGames({ userId: "member-2", email: "paid@example.com", isPlatformOwner: false }).canPlay,
    ).toBe(true);
    expect(loadOrStartTableGame("member-2", "euchre").state.gameId).toBe("euchre");
  });

  it("keeps table routes on secure games procedures and server user ids", () => {
    const router = readFileSync("server/routers/games-router.ts", "utf8");
    expect(router).toContain("tableSession: secureProcedure(\"games\")");
    expect(router).toContain("playTableGame: secureProcedure(\"games\")");
    expect(router).toContain("loadTableGame: secureProcedure(\"games\")");
    expect(router).toContain("String(ctx.user.id)");
    expect(router).not.toContain("input.userId");
    expect(tableGameIdSchema.safeParse("chess").success).toBe(true);
    expect(tableGameIdSchema.safeParse("poker-cash").success).toBe(false);
    expect(tableGameActionSchema.safeParse({ kind: "chess", from: 1, to: 99 }).success).toBe(false);
  });

  it("puts each new game on its own games-page tab with rules", () => {
    const page = readFileSync("app/games.tsx", "utf8");
    expect(page).toContain("GAMES_PAGE_TABS");
    expect(page).toContain("gamesPlayPath");
    expect(page).not.toContain("TableGamePanel");
    const play = readFileSync("app/games/play/[game].tsx", "utf8");
    expect(play).toContain("TableGamePanel");
    expect(play).toContain("Match3Board");
    expect(play).toContain("Back to games");
    expect(play).toContain("fullPlay");
    const panel = readFileSync("components/table-game-panel.tsx", "utf8");
    expect(panel).toContain("TableGameRules");
    const ids = readFileSync("lib/table-games/ids.ts", "utf8");
    for (const name of ["pinochle", "euchre", "spades", "hearts", "chess", "checkers", "backgammon"]) {
      expect(ids).toContain(`"${name}"`);
    }
  });

  it("keeps cards and boards on UR gold and indigo", () => {
    const look = readFileSync("lib/table-games/ur-look.ts", "utf8");
    const panel = readFileSync("components/table-game-panel.tsx", "utf8");
    expect(look).toContain("#4F46E5");
    expect(look).toContain("#FFD700");
    expect(panel).toContain("UR_TABLE_LOOK");
    expect(panel).toContain("cardBack");
    expect(panel).toContain("FourSeatTable");
    expect(panel).toContain("TwoSeatTable");
    expect(panel).toContain("squareTable");
    expect(panel).toContain("HandFan");
    expect(panel).toContain("boardSlot");
    expect(panel).toContain("ComputerAvatar");
    expect(panel).toContain("seatTop");
    expect(panel).toContain("seatRight");
    expect(panel).toContain("seatBottom");
    expect(panel).toContain("seatLeft");
    const layout = readFileSync("lib/table-games/seat-layout.ts", "utf8");
    expect(layout).toContain("right: (mySeat + 1) % seatCount");
    const router = readFileSync("server/routers/games-router.ts", "utf8");
    expect(router).toContain("generateTableAvatars: ownerProcedure");
    expect(router).toContain("buyTableAvatar: secureCheckoutProcedure");
    expect(panel).not.toMatch(/felt|casino|#15803d|#166534|green felt/i);
    expect(panel).not.toContain("#B45309");
  });
});
