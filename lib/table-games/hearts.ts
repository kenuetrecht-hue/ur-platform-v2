import { makeDeck52, shuffle, sortHand, type PlayingCard } from "./cards";
import type { CardOpening } from "./opening";
import { findCard, nextSeat, removeCard, type Seat, type TrickPlay } from "./trick";

export type HeartsPhase = "passing" | "playing" | "handOver" | "gameOver";

export type HeartsState = {
  gameId: "hearts";
  hands: PlayingCard[][];
  phase: HeartsPhase;
  passDir: 0 | 1 | 2 | 3;
  pendingPass: string[];
  passReady: Array<string[] | null>;
  trick: TrickPlay[];
  lead: Seat;
  turn: Seat;
  heartsBroken: boolean;
  trickNumber: number;
  taken: number[];
  scores: number[];
  lastTrick: TrickPlay[];
  message: string;
  dealer: Seat;
  opening?: CardOpening;
};

const PASS_CYCLE: Array<0 | 1 | 2 | 3> = [1, 3, 2, 0];

function rankValue(card: PlayingCard): number {
  return ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"].indexOf(card.rank);
}

function pointsOf(card: PlayingCard): number {
  if (card.suit === "hearts") return 1;
  if (card.suit === "spades" && card.rank === "Q") return 13;
  return 0;
}

function dealHands(): PlayingCard[][] {
  const deck = shuffle(makeDeck52());
  return [0, 1, 2, 3].map((seat) => sortHand(deck.slice(seat * 13, seat * 13 + 13)));
}

function twoClubsSeat(hands: PlayingCard[][]): Seat {
  return hands.findIndex((hand) => hand.some((card) => card.id === "2c")) as Seat;
}

export function createHeartsGame(
  scores = [0, 0, 0, 0],
  passIndex = 0,
  dealer: Seat = 3,
  opening?: CardOpening,
): HeartsState {
  const hands = dealHands();
  const passDir = PASS_CYCLE[passIndex % 4]!;
  const starter = twoClubsSeat(hands);
  return {
    gameId: "hearts",
    hands,
    phase: passDir === 0 ? "playing" : "passing",
    passDir,
    pendingPass: [],
    passReady: [null, null, null, null],
    trick: [],
    lead: starter,
    turn: passDir === 0 ? starter : 0,
    heartsBroken: false,
    trickNumber: 0,
    taken: [0, 0, 0, 0],
    scores: [...scores],
    lastTrick: [],
    dealer,
    opening,
    message:
      passDir === 0
        ? "No pass this hand. The player with the 2 of clubs leads."
        : "Pass 3 cards first. Then the player with the 2 of clubs leads.",
  };
}

function passTarget(seat: Seat, dir: 1 | 2 | 3): Seat {
  if (dir === 1) return nextSeat(seat);
  if (dir === 3) return ((seat + 3) % 4) as Seat;
  return ((seat + 2) % 4) as Seat;
}

function computerPass(hand: PlayingCard[]): string[] {
  const ranked = [...hand].sort((a, b) => {
    const danger = (card: PlayingCard) =>
      (card.suit === "spades" && card.rank === "Q" ? 40 : 0) +
      (card.suit === "hearts" ? 10 : 0) +
      rankValue(card);
    return danger(b) - danger(a);
  });
  return ranked.slice(0, 3).map((card) => card.id);
}

function applyPasses(state: HeartsState, chosen: string[][]): HeartsState {
  const nextHands = state.hands.map((hand) => [...hand]);
  const incoming: PlayingCard[][] = [[], [], [], []];
  for (let seat = 0; seat < 4; seat += 1) {
    const ids = chosen[seat]!;
    const cards = ids.map((id) => findCard(nextHands[seat]!, id)!).filter(Boolean);
    nextHands[seat] = nextHands[seat]!.filter((card) => !ids.includes(card.id));
    incoming[passTarget(seat as Seat, state.passDir as 1 | 2 | 3)]!.push(...cards);
  }
  const hands = nextHands.map((hand, seat) => sortHand([...hand, ...incoming[seat]!]));
  const starter = twoClubsSeat(hands);
  return {
    ...state,
    hands,
    phase: "playing",
    pendingPass: [],
    passReady: [null, null, null, null],
    lead: starter,
    turn: starter,
    message: "Play the 2 of clubs.",
  };
}

export function fillHeartsComputerPasses(state: HeartsState, humanSeats: number[] = [0]): HeartsState {
  if (state.phase !== "passing") return state;
  const passReady = [...(state.passReady ?? [null, null, null, null])];
  for (let seat = 0; seat < 4; seat += 1) {
    if (!humanSeats.includes(seat) && !passReady[seat]) passReady[seat] = computerPass(state.hands[seat]!);
  }
  if (passReady.every((row) => row && row.length === 3)) {
    return applyPasses(
      state,
      passReady.map((row) => row ?? []),
    );
  }
  return { ...state, passReady, message: "Waiting for every player to pass 3 cards." };
}

export function heartsLegalCards(state: HeartsState, seat: Seat = state.turn): PlayingCard[] {
  if (state.phase !== "playing" || state.turn !== seat) return [];
  const hand = state.hands[seat] ?? [];
  if (!state.trick.length) {
    if (state.trickNumber === 0) return hand.filter((card) => card.id === "2c");
    if (!state.heartsBroken) {
      const nonHearts = hand.filter((card) => card.suit !== "hearts");
      return nonHearts.length ? nonHearts : hand;
    }
    return hand;
  }
  const led = state.trick[0]!.card.suit;
  const follow = hand.filter((card) => card.suit === led);
  if (follow.length) return follow;
  if (state.trickNumber === 0) {
    const safe = hand.filter((card) => pointsOf(card) === 0);
    return safe.length ? safe : hand;
  }
  return hand;
}

function trickWinner(trick: TrickPlay[]): Seat {
  const led = trick[0]!.card.suit;
  let best = trick[0]!;
  for (const play of trick) {
    if (play.card.suit === led && rankValue(play.card) > rankValue(best.card)) best = play;
  }
  return best.seat;
}

function finishHand(state: HeartsState): HeartsState {
  const moon = state.taken.findIndex((value) => value === 26);
  const add = moon >= 0 ? state.taken.map((_, seat) => (seat === moon ? 0 : 26)) : [...state.taken];
  const scores = state.scores.map((value, seat) => value + add[seat]!);
  const over = scores.some((value) => value >= 100);
  return {
    ...state,
    scores,
    phase: over ? "gameOver" : "handOver",
    message: over
      ? `Game over. Low score wins. You have ${scores[0]}.`
      : `Hand over. You took ${state.taken[0]} this hand.`,
  };
}

function playCard(state: HeartsState, seat: Seat, card: PlayingCard): HeartsState {
  const hands = state.hands.map((hand, index) => (index === seat ? sortHand(removeCard(hand, card.id)) : hand));
  const trick = [...state.trick, { seat, card }];
  const heartsBroken = state.heartsBroken || card.suit === "hearts";
  if (trick.length < 4) {
    return {
      ...state,
      hands,
      trick,
      heartsBroken,
      turn: nextSeat(seat),
      message: `${card.rank}${card.suit[0]} played.`,
    };
  }
  const winner = trickWinner(trick);
  const taken = [...state.taken];
  taken[winner] += trick.reduce((sum, play) => sum + pointsOf(play.card), 0);
  const next: HeartsState = {
    ...state,
    hands,
    trick: [],
    lastTrick: trick,
    heartsBroken,
    taken,
    lead: winner,
    turn: winner,
    trickNumber: state.trickNumber + 1,
    message: `${winner === 0 ? "You" : "A player"} took the trick.`,
  };
  if (next.trickNumber >= 13) return finishHand(next);
  return next;
}

export function applyHeartsAction(
  state: HeartsState,
  action: { kind: "pass"; cardIds: string[] } | { kind: "play"; cardId: string } | { kind: "nextHand" },
  seat: Seat = 0,
  humanSeats: number[] = [0],
): HeartsState {
  if (action.kind === "nextHand") {
    if (state.phase !== "handOver") return { ...state, message: "The hand is still going." };
    const nextIndex = PASS_CYCLE.indexOf(state.passDir) + 1;
    return fillHeartsComputerPasses(
      createHeartsGame(state.scores, nextIndex, nextSeat(state.dealer ?? 3), state.opening),
      humanSeats,
    );
  }
  if (action.kind === "pass") {
    if (state.phase !== "passing") return { ...state, message: "Passing is closed." };
    const unique = [...new Set(action.cardIds)];
    if (unique.length !== 3 || unique.some((id) => !findCard(state.hands[seat]!, id))) {
      return { ...state, message: "Pass exactly 3 cards from your hand." };
    }
    const passReady = [...(state.passReady ?? [null, null, null, null])];
    passReady[seat] = unique;
    return fillHeartsComputerPasses({ ...state, passReady, pendingPass: unique }, humanSeats);
  }
  if (state.phase !== "playing" || state.turn !== seat) return { ...state, message: "Wait for your turn." };
  const card = findCard(state.hands[seat]!, action.cardId);
  const legal = heartsLegalCards(state, seat);
  if (!card || !legal.some((row) => row.id === card.id)) return { ...state, message: "That card is not legal." };
  return playCard(state, seat, card);
}

function chooseComputerCard(state: HeartsState, seat: Seat): PlayingCard | undefined {
  const legal = heartsLegalCards(state, seat);
  if (!legal.length) return undefined;
  if (!state.trick.length) {
    const low = [...legal].sort((a, b) => rankValue(a) - rankValue(b));
    return low[0];
  }
  const led = state.trick[0]!.card.suit;
  const follow = legal.filter((card) => card.suit === led);
  if (follow.length) {
    const winning = trickWinner(state.trick);
    const high = rankValue(state.trick.find((play) => play.seat === winning)!.card);
    const under = follow.filter((card) => rankValue(card) < high).sort((a, b) => rankValue(b) - rankValue(a));
    return under[0] ?? [...follow].sort((a, b) => rankValue(a) - rankValue(b))[0]!;
  }
  const dump = [...legal].sort((a, b) => pointsOf(b) - pointsOf(a) || rankValue(b) - rankValue(a));
  return dump[0];
}

export function playHeartsComputer(state: HeartsState, humanSeats: number[] = [0]): HeartsState {
  let next = fillHeartsComputerPasses(state, humanSeats);
  let guard = 0;
  while (next.phase === "playing" && !humanSeats.includes(next.turn) && guard < 16) {
    const card = chooseComputerCard(next, next.turn);
    if (!card) break;
    next = playCard(next, next.turn, card);
    guard += 1;
  }
  return next;
}
