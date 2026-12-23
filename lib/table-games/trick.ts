import type { PlayingCard, Suit } from "./cards";

export type Seat = 0 | 1 | 2 | 3;

export const SEAT_NAMES = ["You", "Right", "Across", "Left"] as const;

export function nextSeat(seat: Seat): Seat {
  return ((seat + 1) % 4) as Seat;
}

export function prevSeat(seat: Seat): Seat {
  return ((seat + 3) % 4) as Seat;
}

export function partnerSeat(seat: Seat): Seat {
  return ((seat + 2) % 4) as Seat;
}

export function teamOf(seat: Seat): 0 | 1 {
  return (seat % 2) as 0 | 1;
}

export type TrickPlay = {
  seat: Seat;
  card: PlayingCard;
};

export function cardsOfSuit(hand: PlayingCard[], suit: Suit): PlayingCard[] {
  return hand.filter((card) => card.suit === suit);
}

export function removeCard(hand: PlayingCard[], cardId: string): PlayingCard[] {
  return hand.filter((card) => card.id !== cardId);
}

export function findCard(hand: PlayingCard[], cardId: string): PlayingCard | undefined {
  return hand.find((card) => card.id === cardId);
}
