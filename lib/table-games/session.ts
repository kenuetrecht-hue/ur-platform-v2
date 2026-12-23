import { SUITS, type Suit } from "./cards";
import { applyBackgammonMove, createBackgammonGame, playBackgammonComputer, rollBackgammon, type BackgammonState } from "./backgammon";
import { applyCheckersMove, createCheckersGame, playCheckersComputer, type CheckersState } from "./checkers";
import { applyChessMove, createChessGame, playChessComputer, type ChessPromote, type ChessState } from "./chess";
import { applyEuchreAction, createEuchreGame, startEuchreComputer, type EuchreState } from "./euchre";
import { applyHeartsAction, createHeartsGame, playHeartsComputer, type HeartsState } from "./hearts";
import { applyPinochleAction, createPinochleGame, startPinochleComputer, type PinochleState } from "./pinochle";
import { applySpadesBid, applySpadesPlay, createSpadesGame, nextSpadesHand, playSpadesComputer, type SpadesState } from "./spades";
import type { TableGameId } from "./ids";
import { SOLO_SEATS, type TableSeatControl } from "./seats";
import type { Seat } from "./trick";

export type TableGameState =
  | PinochleState
  | EuchreState
  | SpadesState
  | HeartsState
  | ChessState
  | CheckersState
  | BackgammonState;

export type TableGameAction =
  | { kind: "new" }
  | { kind: "nextHand" }
  | { kind: "pass"; cardIds?: string[] }
  | { kind: "play"; cardId: string }
  | { kind: "bid"; bid: number }
  | { kind: "order"; alone?: boolean }
  | { kind: "call"; suit: Suit; alone?: boolean }
  | { kind: "discard"; cardId: string }
  | { kind: "trump"; suit: Suit }
  | { kind: "chess"; from: number; to: number; promote?: ChessPromote }
  | { kind: "checkers"; path: number[] }
  | { kind: "roll" }
  | { kind: "backgammon"; from: number; die: number };

function asSeat(value: number): Seat {
  return (value % 4) as Seat;
}

export function createTableGame(gameId: TableGameId, humanSeats: number[] = [0]): TableGameState {
  if (gameId === "pinochle") return startPinochleComputer(createPinochleGame(), humanSeats);
  if (gameId === "euchre") return startEuchreComputer(createEuchreGame(), humanSeats);
  if (gameId === "spades") return playSpadesComputer(createSpadesGame(), humanSeats);
  if (gameId === "hearts") return playHeartsComputer(createHeartsGame(), humanSeats);
  if (gameId === "chess") return createChessGame();
  if (gameId === "checkers") return createCheckersGame();
  return createBackgammonGame();
}

export function applyTableGameAction(
  state: TableGameState,
  action: TableGameAction,
  control: TableSeatControl = SOLO_SEATS,
): TableGameState {
  const seat = asSeat(control.actingSeat);
  const humanSeats = control.humanSeats.length ? control.humanSeats : [0];
  const twoPlayerFriend = humanSeats.includes(1);
  if (action.kind === "new") return createTableGame(state.gameId, humanSeats);
  if (state.gameId === "pinochle") {
    if (action.kind === "nextHand") return applyPinochleAction(state, { kind: "nextHand" }, seat, humanSeats);
    if (action.kind === "bid") return applyPinochleAction(state, { kind: "bid", bid: action.bid }, seat, humanSeats);
    if (action.kind === "pass") return applyPinochleAction(state, { kind: "pass" }, seat, humanSeats);
    if (action.kind === "trump") return applyPinochleAction(state, { kind: "trump", suit: action.suit }, seat, humanSeats);
    if (action.kind === "play") return applyPinochleAction(state, { kind: "play", cardId: action.cardId }, seat, humanSeats);
    return { ...state, message: "That pinochle action is not legal now." };
  }
  if (state.gameId === "euchre") {
    if (action.kind === "nextHand") return applyEuchreAction(state, { kind: "nextHand" }, seat, humanSeats);
    if (action.kind === "pass") return applyEuchreAction(state, { kind: "pass" }, seat, humanSeats);
    if (action.kind === "order") return applyEuchreAction(state, { kind: "order", alone: action.alone }, seat, humanSeats);
    if (action.kind === "call") {
      return applyEuchreAction(state, { kind: "call", suit: action.suit, alone: action.alone }, seat, humanSeats);
    }
    if (action.kind === "discard") return applyEuchreAction(state, { kind: "discard", cardId: action.cardId }, seat, humanSeats);
    if (action.kind === "play") return applyEuchreAction(state, { kind: "play", cardId: action.cardId }, seat, humanSeats);
    return { ...state, message: "That euchre action is not legal now." };
  }
  if (state.gameId === "spades") {
    if (action.kind === "nextHand") return playSpadesComputer(nextSpadesHand(state, humanSeats), humanSeats);
    if (action.kind === "bid") return playSpadesComputer(applySpadesBid(state, action.bid, seat, humanSeats), humanSeats);
    if (action.kind === "play") return playSpadesComputer(applySpadesPlay(state, action.cardId, seat), humanSeats);
    return { ...state, message: "That spades action is not legal now." };
  }
  if (state.gameId === "hearts") {
    if (action.kind === "nextHand") {
      return playHeartsComputer(applyHeartsAction(state, { kind: "nextHand" }, seat, humanSeats), humanSeats);
    }
    if (action.kind === "pass") {
      return playHeartsComputer(applyHeartsAction(state, { kind: "pass", cardIds: action.cardIds ?? [] }, seat, humanSeats), humanSeats);
    }
    if (action.kind === "play") {
      return playHeartsComputer(applyHeartsAction(state, { kind: "play", cardId: action.cardId }, seat, humanSeats), humanSeats);
    }
    return { ...state, message: "That hearts action is not legal now." };
  }
  if (state.gameId === "chess") {
    if (action.kind !== "chess") return { ...state, message: "That chess action is not legal now." };
    const myColor = control.actingSeat === 1 ? "b" : "w";
    if (state.turn !== myColor) return { ...state, message: "Wait for your turn." };
    return playChessComputer(
      applyChessMove(state, { from: action.from, to: action.to, promote: action.promote }),
      !twoPlayerFriend,
    );
  }
  if (state.gameId === "checkers") {
    if (action.kind !== "checkers") return { ...state, message: "That checkers action is not legal now." };
    const mySide = control.actingSeat === 1 ? "b" : "r";
    if (state.turn !== mySide) return { ...state, message: "Wait for your turn." };
    return playCheckersComputer(applyCheckersMove(state, { path: action.path }), !twoPlayerFriend);
  }
  const mySide = control.actingSeat === 1 ? "b" : "w";
  if (state.turn !== mySide) return { ...state, message: "Wait for your turn." };
  if (action.kind === "roll") return playBackgammonComputer(rollBackgammon(state), !twoPlayerFriend);
  if (action.kind === "backgammon") {
    return playBackgammonComputer(applyBackgammonMove(state, { from: action.from, die: action.die }), !twoPlayerFriend);
  }
  return { ...state, message: "That backgammon action is not legal now." };
}

export function isSuit(value: string): value is Suit {
  return (SUITS as readonly string[]).includes(value);
}

export function tableGameScoreLabel(state: TableGameState): string {
  if (state.gameId === "chess" || state.gameId === "checkers" || state.gameId === "backgammon") {
    return `You ${state.score.you} · Other ${state.score.computer}`;
  }
  if (state.gameId === "hearts") {
    return `You ${state.scores[0]} · Right ${state.scores[1]} · Across ${state.scores[2]} · Left ${state.scores[3]}`;
  }
  return `Your team ${state.scores[0]} · Other team ${state.scores[1]}`;
}

export function hidePrivateTableState(state: TableGameState, viewerSeat: number): TableGameState {
  if (state.gameId === "chess" || state.gameId === "checkers" || state.gameId === "backgammon") return state;
  const hands = state.hands.map((hand, seat) =>
    seat === viewerSeat
      ? hand
      : hand.map((_, index) => ({
          id: `back-${seat}-${index}`,
          suit: "spades" as const,
          rank: "2" as const,
          copy: 0 as const,
        })),
  );
  return { ...state, hands };
}
