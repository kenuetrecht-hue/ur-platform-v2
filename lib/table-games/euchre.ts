import {
  makeDeck24,
  otherSameColor,
  shuffle,
  sortHand,
  SUITS,
  type PlayingCard,
  type Suit,
} from "./cards";
import type { CardOpening } from "./opening";
import { findCard, prevSeat, removeCard, teamOf, type Seat, type TrickPlay } from "./trick";

export type EuchrePhase = "bid1" | "bid2" | "dealerDiscard" | "playing" | "handOver" | "gameOver";

export type EuchreState = {
  gameId: "euchre";
  hands: PlayingCard[][];
  kitty: PlayingCard[];
  upcard: PlayingCard;
  phase: EuchrePhase;
  turn: Seat;
  dealer: Seat;
  trump: Suit | null;
  maker: Seat | null;
  alone: boolean;
  sittingOut: Seat | null;
  passed: number;
  trick: TrickPlay[];
  lead: Seat;
  tricksWon: [number, number];
  scores: [number, number];
  lastTrick: TrickPlay[];
  message: string;
  opening?: CardOpening;
};

export function euchreSuit(card: PlayingCard, trump: Suit | null): Suit {
  if (trump && card.rank === "J" && card.suit === otherSameColor(trump)) return trump;
  return card.suit;
}

function isRight(card: PlayingCard, trump: Suit): boolean {
  return card.rank === "J" && card.suit === trump;
}

function isLeft(card: PlayingCard, trump: Suit): boolean {
  return card.rank === "J" && card.suit === otherSameColor(trump);
}

function trumpRank(card: PlayingCard, trump: Suit): number {
  if (isRight(card, trump)) return 20;
  if (isLeft(card, trump)) return 19;
  return ["9", "10", "Q", "K", "A"].indexOf(card.rank) + 10;
}

function offRank(card: PlayingCard): number {
  return ["9", "10", "J", "Q", "K", "A"].indexOf(card.rank);
}

function deal(): { hands: PlayingCard[][]; kitty: PlayingCard[]; upcard: PlayingCard } {
  const deck = shuffle(makeDeck24());
  const hands = [0, 1, 2, 3].map((seat) => deck.slice(seat * 5, seat * 5 + 5));
  const kitty = deck.slice(20);
  return { hands: hands.map((hand) => sortHand(hand)), kitty, upcard: kitty[0]! };
}

export function createEuchreGame(
  scores: [number, number] = [0, 0],
  dealer: Seat = 3,
  opening?: CardOpening,
): EuchreState {
  const dealt = deal();
  const first = prevSeat(dealer);
  return {
    gameId: "euchre",
    hands: dealt.hands,
    kitty: dealt.kitty,
    upcard: dealt.upcard,
    phase: "bid1",
    turn: first,
    dealer,
    trump: null,
    maker: null,
    alone: false,
    sittingOut: null,
    passed: 0,
    trick: [],
    lead: first,
    tricksWon: [0, 0],
    scores,
    lastTrick: [],
    opening,
    message: `The upcard is ${dealt.upcard.rank} of ${dealt.upcard.suit}. The player to the dealer's left orders up or passes.`,
  };
}

function strength(hand: PlayingCard[], trump: Suit): number {
  return hand.reduce((sum, card) => {
    if (euchreSuit(card, trump) !== trump) return sum + (card.rank === "A" ? 1 : 0);
    return sum + trumpRank(card, trump) / 6;
  }, 0);
}

function firstLead(state: EuchreState, sittingOut: Seat | null): Seat {
  let lead = prevSeat(state.dealer);
  if (sittingOut === lead) lead = prevSeat(lead);
  return lead;
}

function beginPlay(state: EuchreState, trump: Suit, maker: Seat, alone: boolean): EuchreState {
  const sittingOut = alone ? ((maker + 2) % 4) as Seat : null;
  const lead = firstLead(state, sittingOut);
  return {
    ...state,
    trump,
    maker,
    alone,
    sittingOut,
    phase: "playing",
    trick: [],
    lead,
    turn: lead,
    tricksWon: [0, 0],
    hands: state.hands.map((hand) => sortHand(hand, trump)),
    message: `${trump} is trump. The player to the dealer's left leads.`,
  };
}

function afterBid1(state: EuchreState, humanSeats: number[] = [0]): EuchreState {
  let next = state;
  let guard = 0;
  while (next.phase === "bid1" && !humanSeats.includes(next.turn) && guard < 4) {
    if (strength(next.hands[next.turn]!, next.upcard.suit) >= 4.2) {
      return orderUp(next, next.turn, false, humanSeats);
    }
    next = { ...next, turn: prevSeat(next.turn), passed: next.passed + 1 };
    guard += 1;
    if (next.passed >= 4) {
      return { ...next, phase: "bid2", turn: prevSeat(next.dealer), passed: 0, message: "Second round. Name trump or pass." };
    }
  }
  return next;
}

function dealerPickupHand(state: EuchreState): PlayingCard[] {
  const dealerHand = [...(state.hands[state.dealer] ?? [])];
  if (dealerHand.length >= 6) return dealerHand;
  if (dealerHand.some((card) => card.id === state.upcard.id)) return dealerHand;
  return [...dealerHand, state.upcard];
}

function chooseDealerDiscard(hand: PlayingCard[], trump: Suit): PlayingCard {
  return [...hand].sort((a, b) => {
    const aTrump = euchreSuit(a, trump) === trump ? 1 : 0;
    const bTrump = euchreSuit(b, trump) === trump ? 1 : 0;
    if (aTrump !== bTrump) return aTrump - bTrump;
    return offRank(a) - offRank(b);
  })[0]!;
}

function finishDealerDiscard(state: EuchreState, discardId: string): EuchreState {
  const trump = state.trump ?? state.upcard.suit;
  const dealerHand = dealerPickupHand(state);
  const card = dealerHand.find((row) => row.id === discardId);
  if (!card || dealerHand.length !== 6) return { ...state, message: "Discard one card." };
  const hands = state.hands.map((hand, seat) =>
    seat === state.dealer ? sortHand(dealerHand.filter((row) => row.id !== card.id), trump) : hand,
  );
  return beginPlay({ ...state, hands, trump }, trump, state.maker ?? state.dealer, state.alone);
}

function autoDealerDiscard(state: EuchreState): EuchreState {
  const trump = state.trump ?? state.upcard.suit;
  const dealerHand = dealerPickupHand(state);
  const discard = chooseDealerDiscard(dealerHand, trump);
  return finishDealerDiscard(
    {
      ...state,
      hands: state.hands.map((hand, seat) => (seat === state.dealer ? dealerHand : hand)),
      trump,
      phase: "dealerDiscard",
      turn: state.dealer,
    },
    discard.id,
  );
}

function orderUp(state: EuchreState, maker: Seat, alone: boolean, humanSeats: number[] = [0]): EuchreState {
  const trump = state.upcard.suit;
  const dealerHand = dealerPickupHand(state);
  const next: EuchreState = {
    ...state,
    hands: state.hands.map((hand, seat) => (seat === state.dealer ? sortHand(dealerHand, trump) : hand)),
    trump,
    maker,
    alone,
    phase: "dealerDiscard",
    turn: state.dealer,
    message: humanSeats.includes(state.dealer)
      ? "Pick up the upcard and discard one card."
      : "The dealer picks up the upcard and discards.",
  };
  if (humanSeats.includes(state.dealer)) return next;
  return autoDealerDiscard(next);
}

export function applyEuchreAction(
  state: EuchreState,
  action:
    | { kind: "pass" }
    | { kind: "order"; alone?: boolean }
    | { kind: "call"; suit: Suit; alone?: boolean }
    | { kind: "discard"; cardId: string }
    | { kind: "play"; cardId: string }
    | { kind: "nextHand" },
  seat: Seat = 0,
  humanSeats: number[] = [0],
): EuchreState {
  if (action.kind === "nextHand") {
    if (state.phase !== "handOver") return { ...state, message: "The hand is still going." };
    return startEuchreComputer(createEuchreGame(state.scores, prevSeat(state.dealer), state.opening), humanSeats);
  }
  if (state.turn !== seat && !(action.kind === "discard" && state.phase === "dealerDiscard" && state.dealer === seat)) {
    return { ...state, message: "Wait for your turn." };
  }

  if (action.kind === "pass" && state.phase === "bid1") {
    const passed = state.passed + 1;
    if (passed >= 4) {
      return startEuchreComputer(
        {
          ...state,
          phase: "bid2",
          turn: prevSeat(state.dealer),
          passed: 0,
          message: "Second round. Name trump or pass.",
        },
        humanSeats,
      );
    }
    return startEuchreComputer({ ...state, passed, turn: prevSeat(seat), message: "Passed." }, humanSeats);
  }
  if (action.kind === "order" && state.phase === "bid1") {
    return startEuchreComputer(orderUp(state, seat, Boolean(action.alone), humanSeats), humanSeats);
  }
  if (action.kind === "pass" && state.phase === "bid2") {
    if (state.dealer === seat && state.passed >= 3) return { ...state, message: "You must name trump." };
    const passed = state.passed + 1;
    return startEuchreComputer({ ...state, passed, turn: prevSeat(seat), message: "Passed." }, humanSeats);
  }
  if (action.kind === "call" && state.phase === "bid2") {
    if (action.suit === state.upcard.suit) return { ...state, message: "Name a different suit." };
    return startEuchreComputer(beginPlay(state, action.suit, seat, Boolean(action.alone)), humanSeats);
  }
  if (action.kind === "discard" && state.phase === "dealerDiscard") {
    if (state.dealer !== seat) return { ...state, message: "Only the dealer discards." };
    const next = finishDealerDiscard(state, action.cardId);
    if (next.phase === "dealerDiscard") return next;
    return startEuchreComputer(next, humanSeats);
  }
  if (action.kind === "play") {
    if (state.phase !== "playing") return { ...state, message: "Wait until the hand starts." };
    const card = findCard(state.hands[seat]!, action.cardId);
    if (!card || !euchreLegalCards(state, seat).some((row) => row.id === card.id)) {
      return { ...state, message: "That card is not legal." };
    }
    return startEuchreComputer(playCard(state, seat, card), humanSeats);
  }
  return { ...state, message: "That euchre action is not legal now." };
}

export function euchreLegalCards(state: EuchreState, seat: Seat = state.turn): PlayingCard[] {
  if (state.phase !== "playing" || state.turn !== seat || !state.trump) return [];
  if (state.sittingOut === seat) return [];
  const hand = state.hands[seat] ?? [];
  if (!state.trick.length) return hand;
  const led = euchreSuit(state.trick[0]!.card, state.trump);
  const follow = hand.filter((card) => euchreSuit(card, state.trump) === led);
  return follow.length ? follow : hand;
}

function trickWinner(trick: TrickPlay[], trump: Suit): Seat {
  const led = euchreSuit(trick[0]!.card, trump);
  let best = trick[0]!;
  for (const play of trick) {
    const playTrump = euchreSuit(play.card, trump) === trump;
    const bestTrump = euchreSuit(best.card, trump) === trump;
    if (playTrump && !bestTrump) best = play;
    else if (playTrump && bestTrump && trumpRank(play.card, trump) > trumpRank(best.card, trump)) best = play;
    else if (!playTrump && !bestTrump && euchreSuit(play.card, trump) === led && offRank(play.card) > offRank(best.card)) {
      best = play;
    }
  }
  return best.seat;
}

function scoreHand(state: EuchreState): EuchreState {
  const makerTeam = teamOf(state.maker ?? 0);
  const made = state.tricksWon[makerTeam]!;
  const scores: [number, number] = [...state.scores];
  if (made >= 3) {
    const pts = state.alone ? (made === 5 ? 4 : 1) : made === 5 ? 2 : 1;
    scores[makerTeam] += pts;
  } else {
    scores[makerTeam === 0 ? 1 : 0] += 2;
  }
  const over = scores[0] >= 10 || scores[1] >= 10;
  return {
    ...state,
    scores,
    phase: over ? "gameOver" : "handOver",
    message: over
      ? `Game over. Your team ${scores[0]}, other team ${scores[1]}.`
      : `Hand over. Your team ${scores[0]}, other team ${scores[1]}.`,
  };
}

function activeSeats(state: EuchreState): number {
  return state.alone ? 3 : 4;
}

function nextActive(state: EuchreState, seat: Seat): Seat {
  let next = prevSeat(seat);
  if (state.sittingOut === next) next = prevSeat(next);
  return next;
}

function playCard(state: EuchreState, seat: Seat, card: PlayingCard): EuchreState {
  const hands = state.hands.map((hand, index) =>
    index === seat ? sortHand(removeCard(hand, card.id), state.trump) : hand,
  );
  const trick = [...state.trick, { seat, card }];
  if (trick.length < activeSeats(state)) {
    return { ...state, hands, trick, turn: nextActive(state, seat), message: "Card played." };
  }
  const winner = trickWinner(trick, state.trump!);
  const tricksWon: [number, number] = [...state.tricksWon];
  tricksWon[teamOf(winner)] += 1;
  const lead = winner;
  const next: EuchreState = {
    ...state,
    hands,
    trick: [],
    lastTrick: trick,
    tricksWon,
    lead,
    turn: lead,
    message: "Trick taken.",
  };
  if (tricksWon[0] + tricksWon[1] >= 5) return scoreHand(next);
  return next;
}

function afterBid2(state: EuchreState, humanSeats: number[] = [0]): EuchreState {
  let next = state;
  let guard = 0;
  while (next.phase === "bid2" && !humanSeats.includes(next.turn) && guard < 5) {
    const options = SUITS.filter((suit) => suit !== next.upcard.suit);
    const best = options
      .map((suit) => ({ suit, value: strength(next.hands[next.turn]!, suit) }))
      .sort((a, b) => b.value - a.value)[0]!;
    if (best.value >= 4 || next.turn === next.dealer) {
      return beginPlay(next, best.suit, next.turn, false);
    }
    next = { ...next, turn: prevSeat(next.turn), passed: next.passed + 1 };
    guard += 1;
  }
  return next;
}

export function startEuchreComputer(state: EuchreState, humanSeats: number[] = [0]): EuchreState {
  let next = state;
  if (next.phase === "bid1") next = afterBid1(next, humanSeats);
  if (next.phase === "bid2") next = afterBid2(next, humanSeats);
  if (next.phase === "dealerDiscard" && !humanSeats.includes(next.dealer)) {
    next = autoDealerDiscard(next);
  }
  if (next.phase === "playing" && next.trump && next.sittingOut === next.turn) {
    next = { ...next, turn: nextActive(next, next.turn) };
  }
  let guard = 0;
  while (next.phase === "playing" && !humanSeats.includes(next.turn) && guard < 12) {
    const legal = euchreLegalCards(next, next.turn);
    const card = [...legal].sort((a, b) => offRank(b) - offRank(a))[0];
    if (!card) break;
    next = playCard(next, next.turn, card);
    guard += 1;
  }
  return next;
}
