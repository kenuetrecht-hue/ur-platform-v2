import { makeDeck52, shuffle, sortHand, type PlayingCard } from "./cards";
import type { CardOpening } from "./opening";
import { findCard, nextSeat, removeCard, teamOf, type Seat, type TrickPlay } from "./trick";

export type SpadesPhase = "bidding" | "playing" | "handOver" | "gameOver";

export type SpadesState = {
  gameId: "spades";
  hands: PlayingCard[][];
  phase: SpadesPhase;
  bids: Array<number | null>;
  turn: Seat;
  dealer: Seat;
  trick: TrickPlay[];
  lead: Seat;
  tricksWon: number[];
  spadesBroken: boolean;
  scores: [number, number];
  bags: [number, number];
  lastTrick: TrickPlay[];
  message: string;
  opening?: CardOpening;
};

function rankValue(card: PlayingCard): number {
  return ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"].indexOf(card.rank);
}

function dealHands(): PlayingCard[][] {
  const deck = shuffle(makeDeck52());
  return [0, 1, 2, 3].map((seat) => sortHand(deck.slice(seat * 13, seat * 13 + 13), "spades"));
}

export function createSpadesGame(
  scores: [number, number] = [0, 0],
  bags: [number, number] = [0, 0],
  dealer: Seat = 3,
  opening?: CardOpening,
): SpadesState {
  const first = nextSeat(dealer);
  return {
    gameId: "spades",
    hands: dealHands(),
    phase: "bidding",
    bids: [null, null, null, null],
    turn: first,
    dealer,
    trick: [],
    lead: first,
    tricksWon: [0, 0, 0, 0],
    spadesBroken: false,
    scores,
    bags,
    lastTrick: [],
    opening,
    message: "The next player after the dealer bids first. Bid how many tricks you will take. 0 is nil.",
  };
}

function estimateBid(hand: PlayingCard[]): number {
  let bid = 0;
  for (const card of hand) {
    if (card.suit === "spades" && rankValue(card) >= rankValue({ id: "", suit: "spades", rank: "Q", copy: 0 })) bid += 1;
    else if (card.rank === "A") bid += 1;
    else if (card.rank === "K") bid += 0.5;
  }
  return Math.max(1, Math.min(6, Math.round(bid)));
}

export function applySpadesBid(state: SpadesState, bid: number, seat: Seat = 0, humanSeats: number[] = [0]): SpadesState {
  if (state.phase !== "bidding" || state.turn !== seat) return { ...state, message: "Wait to bid." };
  if (!Number.isInteger(bid) || bid < 0 || bid > 13) return { ...state, message: "Bid a number from 0 to 13." };
  const bids = [...state.bids];
  bids[seat] = bid;
  return finishBidsIfReady({ ...state, bids, turn: nextSeat(seat), message: `Seat ${seat + 1} bid ${bid}.` }, humanSeats);
}

function finishBidsIfReady(state: SpadesState, humanSeats: number[] = [0]): SpadesState {
  let next = state;
  let guard = 0;
  while (
    next.phase === "bidding" &&
    !humanSeats.includes(next.turn) &&
    next.bids[next.turn] === null &&
    guard < 4
  ) {
    const bid = estimateBid(next.hands[next.turn]!);
    const bids = [...next.bids];
    bids[next.turn] = bid;
    next = { ...next, bids, turn: nextSeat(next.turn) };
    guard += 1;
  }
  if (next.phase === "bidding" && next.bids.every((bid) => bid !== null)) {
    return {
      ...next,
      phase: "playing",
      turn: next.lead,
      message: "Bids are in. Play a card.",
    };
  }
  return next;
}

export function startSpadesIfComputerBids(state: SpadesState, humanSeats: number[] = [0]): SpadesState {
  return finishBidsIfReady(state, humanSeats);
}

export function spadesLegalCards(state: SpadesState, seat: Seat = state.turn): PlayingCard[] {
  if (state.phase !== "playing" || state.turn !== seat) return [];
  const hand = state.hands[seat] ?? [];
  if (!state.trick.length) {
    if (!state.spadesBroken) {
      const non = hand.filter((card) => card.suit !== "spades");
      return non.length ? non : hand;
    }
    return hand;
  }
  const led = state.trick[0]!.card.suit;
  const follow = hand.filter((card) => card.suit === led);
  return follow.length ? follow : hand;
}

function trickWinner(trick: TrickPlay[]): Seat {
  const led = trick[0]!.card.suit;
  const spades = trick.filter((play) => play.card.suit === "spades");
  const pool = spades.length ? spades : trick.filter((play) => play.card.suit === led);
  let best = pool[0]!;
  for (const play of pool) {
    if (rankValue(play.card) > rankValue(best.card)) best = play;
  }
  return best.seat;
}

function scoreHand(state: SpadesState): SpadesState {
  const teamTricks: [number, number] = [
    state.tricksWon[0]! + state.tricksWon[2]!,
    state.tricksWon[1]! + state.tricksWon[3]!,
  ];
  const scores: [number, number] = [...state.scores];
  const bags: [number, number] = [...state.bags];
  for (const team of [0, 1] as const) {
    const seats = team === 0 ? [0, 2] : [1, 3];
    let teamScore = 0;
    let bidSum = 0;
    for (const seat of seats) {
      const bid = state.bids[seat] ?? 0;
      if (bid === 0) {
        teamScore += state.tricksWon[seat] === 0 ? 100 : -100;
      } else {
        bidSum += bid;
      }
    }
    const tricks = teamTricks[team]!;
    if (bidSum > 0) {
      if (tricks >= bidSum) {
        const extra = tricks - bidSum;
        teamScore += bidSum * 10 + extra;
        bags[team] += extra;
      } else {
        teamScore -= bidSum * 10;
      }
    }
    if (bags[team]! >= 10) {
      teamScore -= 100;
      bags[team] -= 10;
    }
    scores[team] += teamScore;
  }
  const over = scores[0] >= 500 || scores[1] >= 500;
  return {
    ...state,
    scores,
    bags,
    phase: over ? "gameOver" : "handOver",
    message: over
      ? `Game over. Your team ${scores[0]}, other team ${scores[1]}.`
      : `Hand over. Your team ${scores[0]}, other team ${scores[1]}.`,
  };
}

function playCard(state: SpadesState, seat: Seat, card: PlayingCard): SpadesState {
  const hands = state.hands.map((hand, index) =>
    index === seat ? sortHand(removeCard(hand, card.id), "spades") : hand,
  );
  const trick = [...state.trick, { seat, card }];
  const spadesBroken = state.spadesBroken || card.suit === "spades";
  if (trick.length < 4) {
    return { ...state, hands, trick, spadesBroken, turn: nextSeat(seat), message: "Card played." };
  }
  const winner = trickWinner(trick);
  const tricksWon = [...state.tricksWon];
  tricksWon[winner] += 1;
  const next: SpadesState = {
    ...state,
    hands,
    trick: [],
    lastTrick: trick,
    spadesBroken,
    tricksWon,
    lead: winner,
    turn: winner,
    message: winner === 0 ? "You took the trick." : "Trick taken.",
  };
  if (tricksWon.reduce((sum, value) => sum + value, 0) >= 13) return scoreHand(next);
  return next;
}

export function applySpadesPlay(state: SpadesState, cardId: string, seat: Seat = 0): SpadesState {
  if (state.phase !== "playing" || state.turn !== seat) return { ...state, message: "Wait for your turn." };
  const card = findCard(state.hands[seat]!, cardId);
  if (!card || !spadesLegalCards(state, seat).some((row) => row.id === card.id)) {
    return { ...state, message: "That card is not legal." };
  }
  return playCard(state, seat, card);
}

export function nextSpadesHand(state: SpadesState, humanSeats: number[] = [0]): SpadesState {
  if (state.phase !== "handOver") return { ...state, message: "The hand is still going." };
  return startSpadesIfComputerBids(
    createSpadesGame(state.scores, state.bags, nextSeat(state.dealer), state.opening),
    humanSeats,
  );
}

function chooseCard(state: SpadesState, seat: Seat): PlayingCard | undefined {
  const legal = spadesLegalCards(state, seat);
  if (!legal.length) return undefined;
  if (!state.trick.length) return [...legal].sort((a, b) => rankValue(b) - rankValue(a))[0];
  const winnerSeat = trickWinner(state.trick);
  const partnerWinning = teamOf(winnerSeat) === teamOf(seat);
  if (partnerWinning) return [...legal].sort((a, b) => rankValue(a) - rankValue(b))[0];
  return [...legal].sort((a, b) => rankValue(b) - rankValue(a))[0];
}

export function playSpadesComputer(state: SpadesState, humanSeats: number[] = [0]): SpadesState {
  let next = startSpadesIfComputerBids(state, humanSeats);
  let guard = 0;
  while (next.phase === "playing" && !humanSeats.includes(next.turn) && guard < 16) {
    const card = chooseCard(next, next.turn);
    if (!card) break;
    next = playCard(next, next.turn, card);
    guard += 1;
  }
  if (next.phase === "bidding") next = startSpadesIfComputerBids(next, humanSeats);
  if (next.phase === "playing" && !humanSeats.includes(next.turn)) {
    let playGuard = 0;
    while (next.phase === "playing" && !humanSeats.includes(next.turn) && playGuard < 16) {
      const card = chooseCard(next, next.turn);
      if (!card) break;
      next = playCard(next, next.turn, card);
      playGuard += 1;
    }
  }
  return next;
}
