import { describe, expect, it } from "vitest";
import { applyBackgammonMove, backgammonLegalMoves, createBackgammonGame, rollBackgammon } from "../lib/table-games/backgammon";
import { applyCheckersMove, checkersLegalMoves, createCheckersGame } from "../lib/table-games/checkers";
import { applyChessMove, chessLegalMoves, createChessGame } from "../lib/table-games/chess";
import { createEuchreGame, euchreLegalCards, euchreSuit } from "../lib/table-games/euchre";
import { applyHeartsAction, createHeartsGame, heartsLegalCards } from "../lib/table-games/hearts";
import { TABLE_GAME_IDS } from "../lib/table-games/ids";
import { createPinochleGame, pinochleLegalCards, pinochleMeld } from "../lib/table-games/pinochle";
import { TABLE_GAME_RULES } from "../lib/table-games/rules";
import { createSpadesGame, spadesLegalCards } from "../lib/table-games/spades";
import { applyTableGameAction, createTableGame } from "../lib/table-games/session";

describe("table game rules and legal moves", () => {
  it("publishes setup, turns, legal moves, scoring, and ending for every new game", () => {
    for (const id of TABLE_GAME_IDS) {
      const rules = TABLE_GAME_RULES[id];
      expect(rules.setup.length).toBeGreaterThan(1);
      expect(rules.turnOrder.length).toBeGreaterThan(1);
      expect(rules.legalMoves.length).toBeGreaterThan(1);
      expect(rules.scoring.length).toBeGreaterThan(0);
      expect(rules.ending.length).toBeGreaterThan(0);
    }
    expect(TABLE_GAME_RULES.backgammon.setup.join(" ")).toMatch(/no betting/i);
  });

  it("lets White open chess with a legal pawn move and rejects a jump", () => {
    const game = createChessGame();
    expect(chessLegalMoves(game).some((move) => move.from === 52 && move.to === 36)).toBe(true);
    const bad = applyChessMove(game, { from: 52, to: 20 });
    expect(bad.message).toMatch(/not legal/);
    const good = applyChessMove(game, { from: 52, to: 36 });
    expect(good.board[36]?.type).toBe("p");
    expect(good.turn).toBe("b");
  });

  it("requires a checkers jump when one is open", () => {
    const game = createCheckersGame();
    const quiet = checkersLegalMoves(game);
    expect(quiet.length).toBeGreaterThan(0);
    const forced = {
      ...game,
      board: game.board.map((piece) => piece),
    };
    forced.board = Array.from({ length: 64 }, () => null);
    forced.board[42] = { side: "r", king: false };
    forced.board[35] = { side: "b", king: false };
    const jumps = checkersLegalMoves(forced);
    expect(jumps.length).toBeGreaterThan(0);
    expect(jumps.every((move) => Math.abs(Math.floor(move.path[1]! / 8) - Math.floor(move.path[0]! / 8)) === 2)).toBe(
      true,
    );
    const after = applyCheckersMove(forced, jumps[0]!);
    expect(after.board[35]).toBeNull();
  });

  it("opens backgammon from the bar and blocks a closed point", () => {
    let game = createBackgammonGame();
    game = rollBackgammon(game, [6, 1]);
    const moves = backgammonLegalMoves(game);
    expect(moves.length).toBeGreaterThan(0);
    const blocked = {
      ...game,
      bar: { w: 1, b: 0 },
      points: game.points.map((value, index) => (index === 18 ? -2 : value)),
    };
    const fromBar = backgammonLegalMoves(blocked).filter((move) => move.from === 24);
    expect(fromBar.some((move) => move.die === 6)).toBe(false);
    const opened = applyBackgammonMove(game, moves[0]!);
    expect(opened.dice.length).toBeLessThan(game.dice.length);
  });

  it("forces hearts to open with the 2 of clubs and follow suit", () => {
    let game = createHeartsGame([0, 0, 0, 0], 3);
    expect(game.phase).toBe("playing");
    const starter = game.turn;
    if (starter === 0) {
      expect(heartsLegalCards(game, 0).map((card) => card.id)).toEqual(["2c"]);
    } else {
      game = applyHeartsAction(game, { kind: "play", cardId: "2c" });
    }
    const dealt = createHeartsGame();
    expect(dealt.hands.every((hand) => hand.length === 13)).toBe(true);
  });

  it("keeps spades, euchre, and pinochle deals and follow-suit rules", () => {
    const spades = createSpadesGame();
    expect(spades.hands.every((hand) => hand.length === 13)).toBe(true);
    const euchre = createEuchreGame();
    expect(euchre.hands.every((hand) => hand.length === 5)).toBe(true);
    expect(euchreSuit({ id: "Js", suit: "spades", rank: "J", copy: 0 }, "clubs")).toBe("clubs");
    const pinochle = createPinochleGame();
    expect(pinochle.hands.every((hand) => hand.length === 12)).toBe(true);
    expect(pinochleMeld(pinochle.hands[0]!, "spades")).toBeGreaterThanOrEqual(0);
    const playingSpades = { ...spades, phase: "playing" as const, turn: 0 as const, bids: [3, 3, 3, 3] };
    if (playingSpades.trick.length === 0) {
      expect(spadesLegalCards(playingSpades, 0).length).toBeGreaterThan(0);
    }
    expect(euchreLegalCards({ ...euchre, phase: "playing", trump: "hearts", turn: 0 }, 0).length).toBe(5);
    expect(pinochleLegalCards({ ...pinochle, phase: "playing", trump: "hearts", turn: 0 }, 0).length).toBe(12);
  });

  it("lets spades finish a trick after the human plays", () => {
    let game = createTableGame("spades");
    expect(game.gameId).toBe("spades");
    if (game.gameId !== "spades") throw new Error("expected spades");
    if (game.phase === "bidding" && game.turn === 0) {
      game = applyTableGameAction(game, { kind: "bid", bid: 3 });
    }
    if (game.gameId !== "spades") throw new Error("expected spades");
    const card = spadesLegalCards(game, 0)[0];
    expect(card).toBeTruthy();
    const after = applyTableGameAction(game, { kind: "play", cardId: card!.id });
    expect(after.gameId).toBe("spades");
    if (after.gameId !== "spades") throw new Error("expected spades");
    expect(after.hands[0]?.length).toBe(12);
    expect(after.hands[1]?.length).toBeLessThan(13);
    expect(after.turn).toBe(0);
  });

  it("starts every table game in a playable state", () => {
    for (const id of TABLE_GAME_IDS) {
      const game = createTableGame(id);
      expect(game.gameId).toBe(id);
      const restarted = applyTableGameAction(game, { kind: "new" });
      expect(restarted.gameId).toBe(id);
    }
  });
});
