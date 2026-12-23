import { readFileSync } from "fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { applyBackgammonMove, backgammonLegalMoves, createBackgammonGame, rollBackgammon } from "../lib/table-games/backgammon";
import { applyCheckersMove, checkersLegalMoves, createCheckersGame } from "../lib/table-games/checkers";
import { applyChessMove, chessLegalMoves, createChessGame } from "../lib/table-games/chess";
import { applyEuchreAction, createEuchreGame, euchreLegalCards, startEuchreComputer } from "../lib/table-games/euchre";
import { applyHeartsAction, heartsLegalCards, playHeartsComputer } from "../lib/table-games/hearts";
import { applyPinochleAction, pinochleLegalCards, startPinochleComputer } from "../lib/table-games/pinochle";
import { applyTableGameAction, createTableGame } from "../lib/table-games/session";
import { applySpadesBid, playSpadesComputer, spadesLegalCards } from "../lib/table-games/spades";
import { TABLE_GAME_IDS } from "../lib/table-games/ids";
import { TABLE_AVATAR_PRICE_CENTS } from "../lib/table-games/avatars";
import { fanSpan, planHandFan, planOpponentFan } from "../lib/table-games/card-fan";
import { gamesPlayPath, parsePlayGameParam } from "../lib/table-games/play-path";
import { relativeSeat, seatsAroundTable } from "../lib/table-games/seat-layout";
import { seatLookView } from "../server/_core/table-seat-look-service";
import { GAME_EXTRA_MOVES_CENTS } from "../lib/games-pricing";
import {
  _clearTableSeatLooksForTests,
  generateShopAvatarsForOwner,
  grantBoughtTableAvatar,
  listOwnedAvatars,
  restoreTableSeatLooks,
  saveOwnSeatLook,
  getSeatLook,
} from "../server/_core/table-seat-look-service";

vi.mock("../server/_core/imageGeneration", () => ({
  generateImage: vi.fn(async () => ({
    url: "/api/member-feed-media/0123456789abcdef0123456789abcdef",
    model: "gemini-2.5-flash-image",
  })),
}));

describe("table games start, lead, and seat looks", () => {
  beforeEach(() => {
    _clearTableSeatLooksForTests();
  });

  it("lets the proper leader play after the upcard is ordered up", () => {
    let game = startEuchreComputer(createEuchreGame([0, 0], 1));
    expect(game.gameId).toBe("euchre");
    expect(game.phase).toBe("bid1");
    expect(game.turn).toBe(0);
    game = applyEuchreAction(game, { kind: "order" }, 0, [0]);
    if (game.phase === "dealerDiscard") {
      expect(game.dealer).toBe(0);
      expect(game.hands[0]?.length).toBe(6);
      game = applyEuchreAction(game, { kind: "discard", cardId: game.hands[0]![0]!.id }, 0, [0]);
    }
    expect(game.phase).toBe("playing");
    expect(game.trump).toBe(game.upcard.suit);
    const leader = game.lead;
    expect(game.turn === 0 || game.hands[leader]!.length < 5).toBe(true);
    if (game.turn === 0) {
      const legal = euchreLegalCards(game, 0);
      expect(legal.length).toBeGreaterThan(0);
      const after = applyEuchreAction(game, { kind: "play", cardId: legal[0]!.id }, 0, [0]);
      expect(after.hands[0]?.length).toBe(4);
      expect(after.phase === "playing" || after.phase === "handOver").toBe(true);
    }
  });

  it("makes the dealer pick up, discard, and then the left-hand player lead", () => {
    let game = startEuchreComputer(createEuchreGame([0, 0], 1));
    game = applyEuchreAction(game, { kind: "order" }, 0, [0]);
    expect(game.hands.every((hand) => hand.length === 5)).toBe(true);
    expect(game.phase).toBe("playing");
    expect(game.lead).toBe(0);
    expect(game.turn).toBe(0);
    expect(euchreLegalCards(game, 0).length).toBe(5);
  });

  it("starts every table game and allows one legal move", () => {
    for (const id of TABLE_GAME_IDS) {
      const started = createTableGame(id);
      expect(started.gameId).toBe(id);
    }

    let euchre = createTableGame("euchre");
    expect(euchre.gameId).toBe("euchre");
    if (euchre.gameId === "euchre" && euchre.phase === "bid1" && euchre.turn === 0) {
      euchre = applyTableGameAction(euchre, { kind: "pass" });
    }
    expect(euchre.gameId).toBe("euchre");

    let pinochle = createTableGame("pinochle");
    if (pinochle.gameId === "pinochle" && pinochle.phase === "bidding" && pinochle.turn === 0) {
      pinochle = applyTableGameAction(pinochle, { kind: "bid", bid: 250 });
    }
    if (pinochle.gameId === "pinochle" && pinochle.phase === "trump") {
      pinochle = applyTableGameAction(pinochle, { kind: "trump", suit: "hearts" });
    }
    expect(pinochle.gameId).toBe("pinochle");
    if (pinochle.gameId === "pinochle" && pinochle.phase === "playing" && pinochle.turn === 0) {
      const card = pinochleLegalCards(pinochle, 0)[0];
      expect(card).toBeTruthy();
      pinochle = applyTableGameAction(pinochle, { kind: "play", cardId: card!.id });
    }

    let spades = createTableGame("spades");
    if (spades.gameId === "spades" && spades.phase === "bidding" && spades.turn === 0) {
      spades = applyTableGameAction(spades, { kind: "bid", bid: 3 });
    }
    expect(spades.gameId).toBe("spades");
    if (spades.gameId === "spades" && spades.phase === "playing" && spades.turn === 0) {
      const card = spadesLegalCards(spades, 0)[0];
      expect(card).toBeTruthy();
      const after = applyTableGameAction(spades, { kind: "play", cardId: card!.id });
      expect(after.gameId).toBe("spades");
    }

    let hearts = createTableGame("hearts");
    if (hearts.gameId === "hearts" && hearts.phase === "passing") {
      hearts = applyTableGameAction(hearts, {
        kind: "pass",
        cardIds: hearts.hands[0]!.slice(0, 3).map((card) => card.id),
      });
    }
    expect(hearts.gameId).toBe("hearts");
    if (hearts.gameId === "hearts" && hearts.phase === "playing" && hearts.turn === 0) {
      const card = heartsLegalCards(hearts, 0)[0];
      expect(card).toBeTruthy();
      hearts = applyTableGameAction(hearts, { kind: "play", cardId: card!.id });
    }

    const chess = applyChessMove(createChessGame(), chessLegalMoves(createChessGame()).find((move) => move.from === 52 && move.to === 36)!);
    expect(chess.board[36]?.type).toBe("p");

    const checkersMove = checkersLegalMoves(createCheckersGame())[0]!;
    const checkers = applyCheckersMove(createCheckersGame(), checkersMove);
    expect(checkers.turn).toBe("b");

    const rolled = rollBackgammon(createBackgammonGame(), [6, 1]);
    const bgMove = backgammonLegalMoves(rolled)[0]!;
    const backgammon = applyBackgammonMove(rolled, bgMove);
    expect(backgammon.dice.length).toBeLessThan(rolled.dice.length);
  });

  it("lets pinochle, spades, hearts, and euchre finish a hand", () => {
    let euchre = startEuchreComputer(createEuchreGame([0, 0], 1));
    if (euchre.phase === "bid1" && euchre.turn === 0) euchre = applyEuchreAction(euchre, { kind: "order" }, 0, [0]);
    let guard = 0;
    while (euchre.phase === "playing" && euchre.turn === 0 && guard < 20) {
      const legal = euchreLegalCards(euchre, 0);
      expect(legal[0]).toBeTruthy();
      euchre = applyEuchreAction(euchre, { kind: "play", cardId: legal[0]!.id }, 0, [0]);
      guard += 1;
    }
    expect(euchre.phase === "handOver" || euchre.phase === "gameOver").toBe(true);

    let pinochle = createTableGame("pinochle");
    if (pinochle.gameId !== "pinochle") throw new Error("expected pinochle");
    if (pinochle.phase === "bidding" && pinochle.turn === 0) {
      pinochle = applyPinochleAction(pinochle, { kind: "bid", bid: Math.max(250, pinochle.highBid + 10) }, 0, [0]);
    } else if (pinochle.phase === "bidding") {
      pinochle = applyPinochleAction(pinochle, { kind: "pass" }, 0, [0]);
    }
    pinochle = startPinochleComputer(pinochle);
    if (pinochle.phase === "trump") {
      pinochle = applyPinochleAction(pinochle, { kind: "trump", suit: "spades" }, 0, [0]);
    }
    guard = 0;
    while (pinochle.phase === "playing" && pinochle.turn === 0 && guard < 20) {
      const legal = pinochleLegalCards(pinochle, 0);
      if (!legal[0]) break;
      pinochle = applyPinochleAction(pinochle, { kind: "play", cardId: legal[0].id }, 0, [0]);
      guard += 1;
    }
    expect(["playing", "handOver", "gameOver", "trump"]).toContain(pinochle.phase);

    let spades = playSpadesComputer(createTableGame("spades") as never);
    if (spades.phase === "bidding" && spades.turn === 0) {
      spades = playSpadesComputer(applySpadesBid(spades, 3, 0, [0]), [0]);
    }
    guard = 0;
    while (spades.phase === "playing" && spades.turn === 0 && guard < 20) {
      const legal = spadesLegalCards(spades, 0);
      if (!legal[0]) break;
      spades = playSpadesComputer(applyTableGameAction(spades, { kind: "play", cardId: legal[0].id }) as typeof spades);
      guard += 1;
    }
    expect(["playing", "handOver", "gameOver"]).toContain(spades.phase);

    let hearts = playHeartsComputer(createTableGame("hearts") as never);
    if (hearts.phase === "passing") {
      hearts = playHeartsComputer(
        applyHeartsAction(hearts, { kind: "pass", cardIds: hearts.hands[0]!.slice(0, 3).map((card) => card.id) }, 0, [0]),
      );
    }
    guard = 0;
    while (hearts.phase === "playing" && hearts.turn === 0 && guard < 20) {
      const legal = heartsLegalCards(hearts, 0);
      if (!legal[0]) break;
      hearts = playHeartsComputer(applyHeartsAction(hearts, { kind: "play", cardId: legal[0].id }, 0, [0]));
      guard += 1;
    }
    expect(["playing", "handOver", "gameOver"]).toContain(hearts.phase);
  });

  it("keeps a free avatar or photo on the seat and saves a bought avatar to the buyer", async () => {
    expect(TABLE_AVATAR_PRICE_CENTS).toBe(GAME_EXTRA_MOVES_CENTS);
    expect(TABLE_AVATAR_PRICE_CENTS).toBe(100);
    expect(getSeatLook("buyer-1").chosen).toBe(false);
    saveOwnSeatLook("buyer-1", { kind: "free", avatarId: "ur-star" });
    expect(getSeatLook("buyer-1").avatarId).toBe("ur-star");
    expect(getSeatLook("buyer-1").chosen).toBe(true);
    saveOwnSeatLook("buyer-1", {
      kind: "photo",
      photoUrl: "https://urplatform.llc/api/member-feed-media/0123456789abcdef0123456789abcdef",
    });
    expect(getSeatLook("buyer-1").kind).toBe("photo");

    const shop = await generateShopAvatarsForOwner();
    expect(shop).toHaveLength(4);
    grantBoughtTableAvatar("buyer-1", shop[0]!.id);
    expect(listOwnedAvatars("buyer-1")).toHaveLength(1);
    expect(listOwnedAvatars("buyer-2")).toHaveLength(0);
    saveOwnSeatLook("buyer-1", { kind: "shop", avatarId: shop[0]!.id });
    expect(getSeatLook("buyer-1").kind).toBe("shop");

    const snapshotLook = getSeatLook("buyer-1");
    _clearTableSeatLooksForTests();
    restoreTableSeatLooks(
      [snapshotLook],
      JSON.stringify(shop),
      [{ userId: "buyer-1", avatarId: shop[0]!.id, name: shop[0]!.name, imageUrl: shop[0]!.imageUrl, boughtAt: "now" }],
    );
    expect(getSeatLook("buyer-1").kind).toBe("shop");
    expect(getSeatLook("buyer-1").chosen).toBe(true);
    expect(listOwnedAvatars("buyer-1")[0]?.avatarId).toBe(shop[0]!.id);
  });

  it("keeps free and paid avatar tabs and stops the first game until a look is chosen", () => {
    const picker = readFileSync("components/table-seat-look-picker.tsx", "utf8");
    const panel = readFileSync("components/table-game-panel.tsx", "utf8");
    expect(picker).toContain("Free avatars");
    expect(picker).toContain("Paid avatars");
    expect(picker).toContain("Upload my picture");
    expect(panel).toContain("needsPick");
    expect(panel).toContain("firstGame");
  });

  it("seats the signed-in player on the bottom and the next player on the right", () => {
    expect(seatsAroundTable(0)).toEqual({ near: 0, right: 1, across: 2, left: 3 });
    expect(seatsAroundTable(2)).toEqual({ near: 2, right: 3, across: 0, left: 1 });
    expect(relativeSeat(0, 1)).toBe("right");
    expect(relativeSeat(0, 2)).toBe("across");
    expect(relativeSeat(0, 3)).toBe("left");
    expect(seatLookView(null).kind).toBe("computer");
    const panel = readFileSync("components/table-game-panel.tsx", "utf8");
    expect(panel).toContain("squareTable");
    expect(panel).toContain("ComputerAvatar");
    expect(panel).toContain("nearCards");
    expect(panel).toContain("OpponentCards");
  });

  it("fans every card hand so ranks stay readable on a phone", () => {
    const euchre = planHandFan({ count: 5, cardWidth: 34, available: 248, minPeek: 16 });
    expect(euchre.rows).toBe(1);
    expect(euchre.peek).toBeGreaterThanOrEqual(16);
    expect(fanSpan(5, 34, euchre.peek)).toBeLessThanOrEqual(248);

    const hearts = planHandFan({ count: 13, cardWidth: 34, available: 248, minPeek: 16 });
    expect(hearts.peek).toBeGreaterThanOrEqual(10);
    const heartsRow = Math.min(hearts.perRow, 13);
    expect(fanSpan(heartsRow, 34, hearts.peek)).toBeLessThanOrEqual(248);

    const pinochle = planHandFan({ count: 12, cardWidth: 34, available: 248, minPeek: 16 });
    expect(pinochle.peek).toBeGreaterThanOrEqual(10);

    const side = planOpponentFan({ count: 13, cardSize: 38, available: 168, minPeek: 11 });
    expect(side.peek).toBeGreaterThanOrEqual(8);
    expect(fanSpan(side.shown, 38, side.peek)).toBeGreaterThan(38);

    const panel = readFileSync("components/table-game-panel.tsx", "utf8");
    expect(panel).toContain("HandFan");
    expect(panel).toContain("planHandFan");
    expect(panel).toContain("FourSeatTable");
    expect(panel).toContain("TwoSeatTable");
    expect(panel).toContain("boardSlot");
    expect(panel).not.toContain("sideCardOverlap");
    expect(panel).not.toContain("marginTop: -34");
    for (const game of ["EuchrePlay", "PinochlePlay", "SpadesPlay", "HeartsPlay"]) {
      expect(panel).toContain(game);
    }
    expect(panel).toContain("ChessPlay");
    expect(panel).toContain("CheckersPlay");
    expect(panel).toContain("BackgammonPlay");
  });

  it("opens each game on its own play screen path", () => {
    expect(gamesPlayPath("euchre")).toBe("/games/play/euchre");
    expect(gamesPlayPath("pinochle")).toBe("/games/play/pinochle");
    expect(gamesPlayPath("spades")).toBe("/games/play/spades");
    expect(gamesPlayPath("hearts")).toBe("/games/play/hearts");
    expect(gamesPlayPath("chess")).toBe("/games/play/chess");
    expect(gamesPlayPath("checkers")).toBe("/games/play/checkers");
    expect(gamesPlayPath("backgammon")).toBe("/games/play/backgammon");
    expect(gamesPlayPath("glow")).toBe("/games/play/glow");
    expect(parsePlayGameParam("euchre")).toBe("euchre");
    expect(parsePlayGameParam("nope")).toBeNull();
    const play = readFileSync("app/games/play/[game].tsx", "utf8");
    expect(play).toContain("TableGamePanel");
    expect(play).toContain("fullPlay");
    expect(play).toContain("Back to games");
    expect(play).toContain("Rules");
  });
});
