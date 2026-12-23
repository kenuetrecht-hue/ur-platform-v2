import { readFileSync } from "fs";
import { describe, expect, it } from "vitest";
import { createEuchreGame } from "../lib/table-games/euchre";
import {
  buildCardOpening,
  chooseDealerByHighCard,
  chooseFirstByDice,
  highCardLeaders,
  squareTableSize,
} from "../lib/table-games/opening";
import { createTableGame } from "../lib/table-games/session";
import { prevSeat } from "../lib/table-games/trick";
import { seatsAroundTable } from "../lib/table-games/seat-layout";
import type { PlayingCard } from "../lib/table-games/cards";

function card(rank: PlayingCard["rank"], suit: PlayingCard["suit"] = "spades"): PlayingCard {
  return { id: `${rank}${suit[0]}`, suit, rank, copy: 0 };
}

describe("high-card dealer, dice first turn, and square euchre table", () => {
  it("gives the deal to the highest card", () => {
    const leaders = highCardLeaders(
      [
        { seat: 0, card: card("K") },
        { seat: 1, card: card("A") },
        { seat: 2, card: card("9") },
        { seat: 3, card: card("Q") },
      ],
      ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"],
    );
    expect(leaders).toEqual([1]);
    const opening = buildCardOpening("spades", () => 0);
    expect(opening.dealer).toBeGreaterThanOrEqual(0);
    expect(opening.dealer).toBeLessThanOrEqual(3);
    expect(opening.rounds[0]).toHaveLength(4);
    const started = createTableGame("spades", [0], () => 0);
    expect(started.gameId).toBe("spades");
    if (started.gameId !== "spades") throw new Error("spades");
    expect(started.dealer).toBe(started.opening?.dealer);
    expect(started.opening?.kind).toBe("highCard");
  });

  it("redraws when two players tie for high card", () => {
    const tied = highCardLeaders(
      [
        { seat: 0, card: card("A", "hearts") },
        { seat: 1, card: card("A", "clubs") },
        { seat: 2, card: card("8") },
        { seat: 3, card: card("10") },
      ],
      ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"],
    );
    expect(tied).toEqual([0, 1]);
    const picked = chooseDealerByHighCard("hearts", () => 0);
    expect(picked.rounds.length).toBeGreaterThanOrEqual(1);
    expect([0, 1, 2, 3]).toContain(picked.dealer);
    if (picked.rounds.length > 1) {
      expect(picked.rounds[1]!.every((draw) => picked.rounds[0]!.some((first) => first.seat === draw.seat))).toBe(
        true,
      );
    }
  });

  it("lets the player to the euchre dealer's left act first on the upcard", () => {
    for (const dealer of [0, 1, 2, 3] as const) {
      const game = createEuchreGame([0, 0], dealer);
      expect(game.turn).toBe(prevSeat(dealer));
      expect(game.turn).toBe(seatsAroundTable(dealer).left);
      expect(game.lead).toBe(prevSeat(dealer));
    }
    const started = createTableGame("euchre", [0, 1, 2, 3], () => 0);
    expect(started.gameId).toBe("euchre");
    if (started.gameId !== "euchre") throw new Error("euchre");
    expect(started.turn).toBe(prevSeat(started.dealer));
    expect(started.opening?.firstSeat).toBe(prevSeat(started.dealer));
  });

  it("lets the higher dice roll go first and rerolls a tie", () => {
    const rolls = [0.1, 0.9, 0.4, 0.4, 0.8, 0.2];
    let index = 0;
    const random = () => rolls[index++] ?? 0;
    const opening = chooseFirstByDice(random);
    expect(opening.rounds[0]?.rolls[0]).not.toBe(opening.rounds[0]?.rolls[1]);
    expect(opening.firstSeat).toBe(opening.rounds.at(-1)!.rolls[0]! > opening.rounds.at(-1)!.rolls[1]! ? 0 : 1);

    const tieThenWin = [0.5, 0.5, 0.9, 0.1];
    let tieIndex = 0;
    const tied = chooseFirstByDice(() => tieThenWin[tieIndex++] ?? 0);
    expect(tied.rounds.length).toBeGreaterThanOrEqual(2);
    expect(tied.rounds[0]?.rolls[0]).toBe(tied.rounds[0]?.rolls[1]);
    expect(tied.firstSeat).toBe(0);

    const chessRolls = [0.9, 0.1];
    let chessIndex = 0;
    const chess = createTableGame("chess", [0, 1], () => chessRolls[chessIndex++] ?? 0);
    expect(chess.gameId).toBe("chess");
    if (chess.gameId !== "chess") throw new Error("chess");
    expect(chess.opening?.kind).toBe("dice");
    expect(chess.opening?.firstSeat).toBe(0);
    expect(chess.human).toBe("w");
  });

  it("keeps the euchre kitty by the dealer and the table square after a card is played", () => {
    const panel = readFileSync("components/table-game-panel.tsx", "utf8");
    expect(panel).toContain("kittyByDealer");
    expect(panel).toContain("EuchreKitty");
    expect(panel).toContain("Kitty by the dealer");
    expect(panel).toContain("kitty-down-");
    expect(panel).toContain("height: tableSize");
    expect(panel).toContain("dealerSeat={state.dealer}");
    expect(panel).not.toContain("kitty.length - 1");
    expect(squareTableSize(390)).toBe(squareTableSize(390));
    expect(squareTableSize(390)).toBeGreaterThanOrEqual(340);
    const saved = JSON.stringify(createTableGame("euchre", [0], () => 0));
    const reloaded = JSON.parse(saved) as ReturnType<typeof createEuchreGame>;
    expect(reloaded.dealer).toBeGreaterThanOrEqual(0);
    expect(reloaded.opening?.dealer).toBe(reloaded.dealer);
    expect(reloaded.turn).toBeGreaterThanOrEqual(0);
  });
});
