import { beforeEach, describe, expect, it } from "vitest";
import { TRPCError } from "@trpc/server";
import {
  _clearPaidMembershipsForTests,
  recordPaidMembership,
} from "../server/_core/access-entitlements";
import { _clearAiSubscriptionsForTests } from "../server/_core/ai-subscription-service";
import {
  _clearGameUnlocksForTests,
  assertCanPlayGames,
  getGamesAccess,
} from "../server/_core/games-access-service";
import {
  _clearGamesCatalogForTests,
  listPublicGames,
  publishOwnerSpec,
  saveMemberDraft,
} from "../server/_core/games-catalog-service";
import {
  _resetGameBuildControlForTests,
  approveNextPublicGame,
  getGameBuildControl,
  queueWaitingGameIdea,
  setGameBuildingEnabled,
} from "../server/_core/game-build-control-service";
import { PULSE_ORBS_SPEC, sanitizePlayableGameSpec } from "../lib/match3-game-spec";

describe("games access and owner publish", () => {
  beforeEach(() => {
    _clearPaidMembershipsForTests();
    _clearAiSubscriptionsForTests();
    _clearGameUnlocksForTests();
    _clearGamesCatalogForTests();
    _resetGameBuildControlForTests();
  });

  it("lets the owner play and keeps UR Glow as the trial", () => {
    const access = getGamesAccess({ userId: "owner", email: "owner@example.com", isPlatformOwner: true });
    expect(access.canPlay).toBe(true);
    expect(listPublicGames()[0]?.id).toBe(PULSE_ORBS_SPEC.id);
    expect(listPublicGames()[0]?.title).toBe("UR Glow");
    expect(getGameBuildControl().trial.id).toBe("pulse-orbs");
    expect(getGameBuildControl().trial.title).toBe("UR Glow");
    expect(getGameBuildControl().approvedNext).toBe(false);
  });

  it("blocks a member without a membership from playing", () => {
    expect(() =>
      assertCanPlayGames({ userId: "member-1", email: "fan@example.com", isPlatformOwner: false }),
    ).toThrow(TRPCError);
    expect(getGamesAccess({ userId: "member-1", email: "fan@example.com", isPlatformOwner: false }).canPlay).toBe(
      false,
    );
  });

  it("lets a paying member play", () => {
    recordPaidMembership({
      userId: "member-2",
      userEmail: "paid@example.com",
      plan: "month",
      durationDays: 30,
    });
    const access = assertCanPlayGames({
      userId: "member-2",
      email: "paid@example.com",
      isPlatformOwner: false,
    });
    expect(access.canPlay).toBe(true);
  });

  it("does not auto-build a second public game until the owner approves", () => {
    setGameBuildingEnabled(true);
    queueWaitingGameIdea("A UR language match for short lessons");
    expect(getGameBuildControl().waiting.length).toBe(1);
    expect(() =>
      publishOwnerSpec({
        ownerUserId: "owner",
        spec: sanitizePlayableGameSpec(
          { title: "UR Language Match", description: "Match three UR language tiles on a small board." },
          { id: "ur-language-match", origin: "owner" },
        ),
      }),
    ).toThrow(/Approve the next game/);
    approveNextPublicGame();
    const published = publishOwnerSpec({
      ownerUserId: "owner",
      spec: sanitizePlayableGameSpec(
        { title: "UR Language Match", description: "Match three UR language tiles on a small board." },
        { id: "ur-language-match", origin: "owner" },
      ),
    });
    expect(published.title).toBe("UR Language Match");
    expect(listPublicGames().some((game) => game.id === "ur-language-match")).toBe(true);
    expect(getGameBuildControl().approvedNext).toBe(false);
  });

  it("keeps member drafts off the public list", async () => {
    recordPaidMembership({
      userId: "member-3",
      userEmail: "maker@example.com",
      plan: "week",
      durationDays: 7,
    });
    const draft = await saveMemberDraft({
      userId: "member-3",
      spec: sanitizePlayableGameSpec(
        { title: "UR Language Match", description: "A private UR board for language practice." },
        { id: "draft-language", origin: "member" },
      ),
    });
    expect(draft.origin).toBe("member");
    expect(listPublicGames().some((game) => game.id === draft.id)).toBe(false);
  });
});
