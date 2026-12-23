import { makePinochleDeck, shuffle, sortHand, SUITS, type PlayingCard, type Suit } from "./cards";
import type { CardOpening } from "./opening";
import { findCard, nextSeat, removeCard, teamOf, type Seat, type TrickPlay } from "./trick";

export type PinochlePhase = "bidding" | "trump" | "playing" | "handOver" | "gameOver";

export type PinochleState = {
  gameId: "pinochle";
  hands: PlayingCard[][];
  phase: PinochlePhase;
  turn: Seat;
  dealer: Seat;
  bids: Array<number | "pass" | null>;
  highBid: number;
  highBidder: Seat | null;
  passes: number;
  trump: Suit | null;
  meld: [number, number];
  trickPoints: [number, number];
  trick: TrickPlay[];
  lead: Seat;
  tricksPlayed: number;
  scores: [number, number];
  lastTrick: TrickPlay[];
  message: string;
  opening?: CardOpening;
};

const RANK_ORDER = ["9", "J", "Q", "K", "10", "A"];

function rankValue(card: PlayingCard): number {
  return RANK_ORDER.indexOf(card.rank);
}

function dealHands(): PlayingCard[][] {
  const deck = shuffle(makePinochleDeck());
  return [0, 1, 2, 3].map((seat) => sortHand(deck.slice(seat * 12, seat * 12 + 12)));
}

export function createPinochleGame(
  scores: [number, number] = [0, 0],
  dealer: Seat = 3,
  opening?: CardOpening,
): PinochleState {
  const first = nextSeat(dealer);
  return {
    gameId: "pinochle",
    hands: dealHands(),
    phase: "bidding",
    turn: first,
    dealer,
    bids: [null, null, null, null],
    highBid: 0,
    highBidder: null,
    passes: 0,
    trump: null,
    meld: [0, 0],
    trickPoints: [0, 0],
    trick: [],
    lead: first,
    tricksPlayed: 0,
    scores,
    lastTrick: [],
    opening,
    message: "The next player after the dealer bids first. Bid 250 or more, or pass.",
  };
}

function count(hand: PlayingCard[], suit: Suit, rank: PlayingCard["rank"]): number {
  return hand.filter((card) => card.suit === suit && card.rank === rank).length;
}

export function pinochleMeld(hand: PlayingCard[], trump: Suit): number {
  let meld = 0;
  const run = ["A", "10", "K", "Q", "J"].every((rank) => count(hand, trump, rank as PlayingCard["rank"]) > 0);
  if (run) meld += 150;
  if (count(hand, trump, "K") && count(hand, trump, "Q")) meld += 40;
  for (const suit of SUITS) {
    if (suit === trump) continue;
    if (count(hand, suit, "K") && count(hand, suit, "Q")) meld += 20;
  }
  meld += Math.min(count(hand, "spades", "Q"), count(hand, "diamonds", "J")) * 40;
  if (count(hand, trump, "9")) meld += 10;
  const around = (rank: PlayingCard["rank"], value: number) => {
    if (SUITS.every((suit) => count(hand, suit, rank) > 0)) meld += value;
  };
  around("A", 100);
  around("K", 80);
  around("Q", 60);
  around("J", 40);
  return meld;
}

function teamMeld(hands: PlayingCard[][], trump: Suit): [number, number] {
  return [pinochleMeld(hands[0]!, trump) + pinochleMeld(hands[2]!, trump), pinochleMeld(hands[1]!, trump) + pinochleMeld(hands[3]!, trump)];
}

function estimateBid(hand: PlayingCard[]): number {
  let best = 0;
  for (const suit of SUITS) best = Math.max(best, pinochleMeld(hand, suit));
  const aces = hand.filter((card) => card.rank === "A").length;
  return Math.max(250, best + aces * 10 + 80);
}

function beginPlay(state: PinochleState, trump: Suit): PinochleState {
  const meld = teamMeld(state.hands, trump);
  const lead = state.highBidder ?? nextSeat(state.dealer);
  return {
    ...state,
    trump,
    meld,
    phase: "playing",
    lead,
    turn: lead,
    trick: [],
    hands: state.hands.map((hand) => sortHand(hand, trump)),
    message: `${trump} is trump. Meld: your team ${meld[0]}, other team ${meld[1]}.`,
  };
}

function closeBidding(state: PinochleState, humanSeats: number[] = [0]): PinochleState {
  if (state.highBidder !== null && humanSeats.includes(state.highBidder)) {
    return { ...state, phase: "trump", turn: state.highBidder, message: "Name trump." };
  }
  const bidder = state.highBidder ?? nextSeat(state.dealer);
  let trump: Suit = "spades";
  let best = -1;
  for (const suit of SUITS) {
    const value = pinochleMeld(state.hands[bidder]!, suit);
    if (value > best) {
      best = value;
      trump = suit;
    }
  }
  return beginPlay({ ...state, highBidder: bidder, highBid: Math.max(state.highBid, 250) }, trump);
}

function advanceBid(state: PinochleState, humanSeats: number[] = [0]): PinochleState {
  let next = state;
  let guard = 0;
  while (next.phase === "bidding" && !humanSeats.includes(next.turn) && guard < 8) {
    const seat = next.turn;
    if (next.bids[seat] === "pass") {
      next = { ...next, turn: nextSeat(seat) };
      guard += 1;
      continue;
    }
    const want = estimateBid(next.hands[seat]!);
    if (want > next.highBid && want >= 250) {
      const bids = [...next.bids];
      bids[seat] = want;
      next = { ...next, bids, highBid: want, highBidder: seat, passes: 0, turn: nextSeat(seat) };
    } else {
      const bids = [...next.bids];
      bids[seat] = "pass";
      next = { ...next, bids, passes: next.passes + 1, turn: nextSeat(seat) };
    }
    guard += 1;
    const active = next.bids.filter((bid) => bid !== "pass").length;
    if (next.highBidder !== null && next.passes >= 3) return closeBidding(next, humanSeats);
    if (next.highBidder === null && next.bids.every((bid) => bid === "pass")) return closeBidding(next, humanSeats);
    if (active <= 1 && next.highBidder !== null) return closeBidding(next, humanSeats);
  }
  return next;
}

export function applyPinochleAction(
  state: PinochleState,
  action:
    | { kind: "bid"; bid: number }
    | { kind: "pass" }
    | { kind: "trump"; suit: Suit }
    | { kind: "play"; cardId: string }
    | { kind: "nextHand" },
  seat: Seat = 0,
  humanSeats: number[] = [0],
): PinochleState {
  if (action.kind === "nextHand") {
    if (state.phase !== "handOver") return { ...state, message: "The hand is still going." };
    return startPinochleComputer(createPinochleGame(state.scores, nextSeat(state.dealer), state.opening), humanSeats);
  }
  if (state.turn !== seat) return { ...state, message: "Wait for your turn." };
  if (action.kind === "bid" && state.phase === "bidding") {
    if (!Number.isInteger(action.bid) || action.bid < 250 || action.bid > 1000 || action.bid <= state.highBid) {
      return { ...state, message: "Bid a higher number, at least 250." };
    }
    const bids = [...state.bids];
    bids[seat] = action.bid;
    return startPinochleComputer(
      {
        ...state,
        bids,
        highBid: action.bid,
        highBidder: seat,
        passes: 0,
        turn: nextSeat(seat),
        message: `Bid ${action.bid}.`,
      },
      humanSeats,
    );
  }
  if (action.kind === "pass" && state.phase === "bidding") {
    const bids = [...state.bids];
    bids[seat] = "pass";
    const next = { ...state, bids, passes: state.passes + 1, turn: nextSeat(seat), message: "Passed." };
    if (next.highBidder !== null && next.passes >= 3) {
      return startPinochleComputer(closeBidding(next, humanSeats), humanSeats);
    }
    if (next.bids.every((bid) => bid === "pass")) {
      return startPinochleComputer(closeBidding(next, humanSeats), humanSeats);
    }
    return startPinochleComputer(next, humanSeats);
  }
  if (action.kind === "trump" && state.phase === "trump") {
    return startPinochleComputer(beginPlay(state, action.suit), humanSeats);
  }
  if (action.kind === "play") {
    const card = findCard(state.hands[seat]!, action.cardId);
    if (!card || !pinochleLegalCards(state, seat).some((row) => row.id === card.id)) {
      return { ...state, message: "That card is not legal." };
    }
    return startPinochleComputer(playCard(state, seat, card), humanSeats);
  }
  return { ...state, message: "That pinochle action is not legal now." };
}

function currentWinner(trick: TrickPlay[], trump: Suit): TrickPlay {
  let best = trick[0]!;
  for (const play of trick) {
    const playTrump = play.card.suit === trump;
    const bestTrump = best.card.suit === trump;
    if (playTrump && !bestTrump) best = play;
    else if (play.card.suit === best.card.suit && rankValue(play.card) > rankValue(best.card)) best = play;
  }
  return best;
}

export function pinochleLegalCards(state: PinochleState, seat: Seat = state.turn): PlayingCard[] {
  if (state.phase !== "playing" || state.turn !== seat || !state.trump) return [];
  const hand = state.hands[seat] ?? [];
  if (!state.trick.length) return hand;
  const led = state.trick[0]!.card.suit;
  const winning = currentWinner(state.trick, state.trump);
  const follow = hand.filter((card) => card.suit === led);
  const beats = (cards: PlayingCard[]) =>
    cards.filter((card) => {
      if (winning.card.suit === state.trump) {
        return card.suit === state.trump && rankValue(card) > rankValue(winning.card);
      }
      if (card.suit === state.trump) return true;
      return card.suit === led && rankValue(card) > rankValue(winning.card);
    });
  if (follow.length) {
    const better = beats(follow);
    return better.length ? better : follow;
  }
  const trumps = hand.filter((card) => card.suit === state.trump);
  if (trumps.length) {
    const better = beats(trumps);
    return better.length ? better : trumps;
  }
  return hand;
}

function counterValue(card: PlayingCard): number {
  return card.rank === "A" || card.rank === "10" || card.rank === "K" ? 10 : 0;
}

function scoreHand(state: PinochleState): PinochleState {
  const bidderTeam = teamOf(state.highBidder ?? 0);
  const made = state.meld[bidderTeam]! + state.trickPoints[bidderTeam]!;
  const scores: [number, number] = [...state.scores];
  if (made >= state.highBid) scores[bidderTeam] += made;
  else scores[bidderTeam] -= state.highBid;
  const other = bidderTeam === 0 ? 1 : 0;
  scores[other] += state.meld[other]! + state.trickPoints[other]!;
  const over = scores[0] >= 1500 || scores[1] >= 1500;
  return {
    ...state,
    scores,
    phase: over ? "gameOver" : "handOver",
    message: over
      ? `Game over. Your team ${scores[0]}, other team ${scores[1]}.`
      : `Hand over. Your team ${scores[0]}, other team ${scores[1]}.`,
  };
}

function playCard(state: PinochleState, seat: Seat, card: PlayingCard): PinochleState {
  const hands = state.hands.map((hand, index) =>
    index === seat ? sortHand(removeCard(hand, card.id), state.trump) : hand,
  );
  const trick = [...state.trick, { seat, card }];
  if (trick.length < 4) {
    return { ...state, hands, trick, turn: nextSeat(seat), message: "Card played." };
  }
  const winner = currentWinner(trick, state.trump!).seat;
  const trickPoints: [number, number] = [...state.trickPoints];
  const gained = trick.reduce((sum, play) => sum + counterValue(play.card), 0) + (state.tricksPlayed === 11 ? 10 : 0);
  trickPoints[teamOf(winner)] += gained;
  const next: PinochleState = {
    ...state,
    hands,
    trick: [],
    lastTrick: trick,
    trickPoints,
    lead: winner,
    turn: winner,
    tricksPlayed: state.tricksPlayed + 1,
    message: "Trick taken.",
  };
  if (next.tricksPlayed >= 12) return scoreHand(next);
  return next;
}

function chooseCard(state: PinochleState, seat: Seat): PlayingCard | undefined {
  const legal = pinochleLegalCards(state, seat);
  return [...legal].sort((a, b) => rankValue(b) - rankValue(a))[0];
}

export function startPinochleComputer(state: PinochleState, humanSeats: number[] = [0]): PinochleState {
  let next = state.phase === "bidding" ? advanceBid(state, humanSeats) : state;
  let guard = 0;
  while (next.phase === "playing" && !humanSeats.includes(next.turn) && guard < 16) {
    const card = chooseCard(next, next.turn);
    if (!card) break;
    next = playCard(next, next.turn, card);
    guard += 1;
  }
  return next;
}
