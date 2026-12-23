import {
  cardLabel,
  makeDeck24,
  makeDeck52,
  makePinochleDeck,
  RANKS_52,
  RANKS_EUCHRE,
  RANKS_PINOCHLE,
  shuffle,
  type PlayingCard,
} from "./cards";
import { nextSeat, prevSeat, type Seat } from "./trick";

export type HighCardDraw = {
  seat: number;
  card: PlayingCard;
};

export type CardOpening = {
  kind: "highCard";
  shuffled: true;
  rounds: HighCardDraw[][];
  dealer: number;
  firstSeat: number;
  firstAction: string;
};

export type DiceOpening = {
  kind: "dice";
  rounds: Array<{ rolls: [number, number] }>;
  firstSeat: 0 | 1;
};

export type TableOpening = CardOpening | DiceOpening;

const RANK_ORDER: Record<"pinochle" | "euchre" | "spades" | "hearts", readonly string[]> = {
  pinochle: RANKS_PINOCHLE,
  euchre: RANKS_EUCHRE,
  spades: RANKS_52,
  hearts: RANKS_52,
};

export function highCardRank(card: PlayingCard, order: readonly string[]): number {
  return order.indexOf(card.rank);
}

export function highCardLeaders(draws: HighCardDraw[], order: readonly string[]): number[] {
  if (!draws.length) return [];
  const best = Math.max(...draws.map((draw) => highCardRank(draw.card, order)));
  return draws.filter((draw) => highCardRank(draw.card, order) === best).map((draw) => draw.seat);
}

export function dealHighCardRound(
  deck: PlayingCard[],
  seats: number[],
  random: () => number = Math.random,
): HighCardDraw[] {
  const shuffled = shuffle(deck, random);
  return seats.map((seat, index) => ({ seat, card: shuffled[index]! }));
}

export function chooseDealerByHighCard(
  gameId: "pinochle" | "euchre" | "spades" | "hearts",
  random: () => number = Math.random,
): { rounds: HighCardDraw[][]; dealer: Seat } {
  const order = RANK_ORDER[gameId];
  const makeDeck =
    gameId === "pinochle" ? makePinochleDeck : gameId === "euchre" ? makeDeck24 : makeDeck52;
  let seats = [0, 1, 2, 3];
  const rounds: HighCardDraw[][] = [];
  let guard = 0;
  while (seats.length > 1 && guard < 16) {
    const draws = dealHighCardRound(makeDeck(), seats, random);
    rounds.push(draws);
    seats = highCardLeaders(draws, order);
    guard += 1;
  }
  return { rounds, dealer: (seats[0] ?? 0) as Seat };
}

export function firstCardActor(
  gameId: "pinochle" | "euchre" | "spades" | "hearts",
  dealer: Seat,
): { firstSeat: Seat; firstAction: string } {
  if (gameId === "euchre") {
    return { firstSeat: prevSeat(dealer), firstAction: "order up or pass" };
  }
  if (gameId === "hearts") {
    return { firstSeat: 0, firstAction: "pass 3 cards" };
  }
  return { firstSeat: nextSeat(dealer), firstAction: "bid" };
}

export function buildCardOpening(
  gameId: "pinochle" | "euchre" | "spades" | "hearts",
  random: () => number = Math.random,
): CardOpening {
  const picked = chooseDealerByHighCard(gameId, random);
  const first = firstCardActor(gameId, picked.dealer);
  return {
    kind: "highCard",
    shuffled: true,
    rounds: picked.rounds,
    dealer: picked.dealer,
    firstSeat: first.firstSeat,
    firstAction: first.firstAction,
  };
}

export function rollDie(random: () => number = Math.random): number {
  return 1 + Math.floor(random() * 6);
}

export function chooseFirstByDice(random: () => number = Math.random): DiceOpening {
  const rounds: Array<{ rolls: [number, number] }> = [];
  let guard = 0;
  while (guard < 16) {
    const rolls: [number, number] = [rollDie(random), rollDie(random)];
    rounds.push({ rolls });
    if (rolls[0] !== rolls[1]) {
      return { kind: "dice", rounds, firstSeat: rolls[0]! > rolls[1]! ? 0 : 1 };
    }
    guard += 1;
  }
  return { kind: "dice", rounds, firstSeat: 0 };
}

export function seatNameForOpening(seat: number, names: readonly string[] = ["You", "Right", "Across", "Left"]): string {
  return names[seat] ?? `Seat ${seat + 1}`;
}

export function cardOpeningLines(
  opening: CardOpening,
  names?: readonly string[],
): string[] {
  const lines = ["The deck was shuffled. Each player drew one card, one at a time."];
  opening.rounds.forEach((round, index) => {
    const drawn = round
      .map((draw) => `${seatNameForOpening(draw.seat, names)} ${cardLabel(draw.card)}`)
      .join(", ");
    lines.push(index === 0 ? `High cards: ${drawn}.` : `Tie. Those players drew again: ${drawn}.`);
  });
  lines.push(`${seatNameForOpening(opening.dealer, names)} won the high card and is the dealer.`);
  lines.push("The dealer shuffled and dealt the hand.");
  if (opening.firstAction === "pass 3 cards") {
    lines.push("Each player passes 3 cards first. Then the player with the 2 of clubs leads.");
  } else {
    lines.push(
      `${seatNameForOpening(opening.firstSeat, names)} goes first to ${opening.firstAction}.`,
    );
  }
  return lines;
}

export function diceOpeningLines(opening: DiceOpening, names?: readonly string[]): string[] {
  const lines: string[] = [];
  opening.rounds.forEach((round, index) => {
    const you = round.rolls[0];
    const other = round.rolls[1];
    const prefix = index === 0 ? "Opening rolls" : "Tie. Both rolled again";
    lines.push(
      `${prefix}: ${seatNameForOpening(0, names ?? ["You", "Other"])} ${you}, ${seatNameForOpening(1, names ?? ["You", "Other"])} ${other}.`,
    );
  });
  lines.push(`${seatNameForOpening(opening.firstSeat, names ?? ["You", "Other"])} goes first.`);
  return lines;
}

export function squareTableSize(width: number): number {
  return Math.min(640, Math.max(340, width - 12));
}
