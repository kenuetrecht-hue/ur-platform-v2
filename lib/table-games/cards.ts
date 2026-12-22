export const SUITS = ["clubs", "diamonds", "hearts", "spades"] as const;
export type Suit = (typeof SUITS)[number];

export const RANKS_52 = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"] as const;
export const RANKS_EUCHRE = ["9", "10", "J", "Q", "K", "A"] as const;
export const RANKS_PINOCHLE = ["9", "J", "Q", "K", "10", "A"] as const;

export type Rank = (typeof RANKS_52)[number];

export type PlayingCard = {
  id: string;
  suit: Suit;
  rank: Rank;
  copy: 0 | 1;
};

export const SUIT_MARK: Record<Suit, string> = {
  clubs: "♣",
  diamonds: "♦",
  hearts: "♥",
  spades: "♠",
};

export const SUIT_COLOR: Record<Suit, "red" | "black"> = {
  clubs: "black",
  diamonds: "red",
  hearts: "red",
  spades: "black",
};

export function sameColor(a: Suit, b: Suit): boolean {
  return SUIT_COLOR[a] === SUIT_COLOR[b];
}

export function otherSameColor(suit: Suit): Suit {
  if (suit === "clubs") return "spades";
  if (suit === "spades") return "clubs";
  if (suit === "diamonds") return "hearts";
  return "diamonds";
}

export function cardLabel(card: PlayingCard): string {
  return `${card.rank}${SUIT_MARK[card.suit]}`;
}

export function makeDeck52(): PlayingCard[] {
  const cards: PlayingCard[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS_52) {
      cards.push({ id: `${rank}${suit[0]}`, suit, rank, copy: 0 });
    }
  }
  return cards;
}

export function makeDeck24(): PlayingCard[] {
  const cards: PlayingCard[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS_EUCHRE) {
      cards.push({ id: `${rank}${suit[0]}`, suit, rank, copy: 0 });
    }
  }
  return cards;
}

export function makePinochleDeck(): PlayingCard[] {
  const cards: PlayingCard[] = [];
  for (const copy of [0, 1] as const) {
    for (const suit of SUITS) {
      for (const rank of RANKS_PINOCHLE) {
        cards.push({ id: `${rank}${suit[0]}${copy}`, suit, rank, copy });
      }
    }
  }
  return cards;
}

export function shuffle<T>(items: T[], random: () => number = Math.random): T[] {
  const next = [...items];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const tmp = next[i]!;
    next[i] = next[j]!;
    next[j] = tmp;
  }
  return next;
}

export function sortHand(cards: PlayingCard[], trump?: Suit | null): PlayingCard[] {
  const suitOrder: Suit[] = trump
    ? [trump, ...SUITS.filter((suit) => suit !== trump)]
    : [...SUITS];
  const rankOrder = ["A", "K", "Q", "J", "10", "9", "8", "7", "6", "5", "4", "3", "2"];
  return [...cards].sort((a, b) => {
    const suitDiff = suitOrder.indexOf(a.suit) - suitOrder.indexOf(b.suit);
    if (suitDiff !== 0) return suitDiff;
    return rankOrder.indexOf(a.rank) - rankOrder.indexOf(b.rank);
  });
}

export function rankIndex(rank: Rank, order: readonly string[]): number {
  return order.indexOf(rank);
}
