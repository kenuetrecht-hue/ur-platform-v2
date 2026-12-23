import type { DiceOpening } from "./opening";

export type BackgammonSide = "w" | "b";

export type BackgammonMove = {
  from: number;
  die: number;
};

export type BackgammonState = {
  gameId: "backgammon";
  points: number[];
  bar: { w: number; b: number };
  off: { w: number; b: number };
  turn: BackgammonSide;
  human: BackgammonSide;
  dice: number[];
  rolled: boolean;
  status: "playing" | "won" | "lost";
  winner: BackgammonSide | null;
  message: string;
  score: { you: number; computer: number };
  opening?: DiceOpening;
};

function startPoints(): number[] {
  const points = Array.from({ length: 24 }, () => 0);
  points[23] = 2;
  points[12] = 5;
  points[7] = 3;
  points[5] = 5;
  points[0] = -2;
  points[11] = -5;
  points[16] = -3;
  points[18] = -5;
  return points;
}

export function createBackgammonGame(human: BackgammonSide = "w", opening?: DiceOpening): BackgammonState {
  return {
    gameId: "backgammon",
    points: startPoints(),
    bar: { w: 0, b: 0 },
    off: { w: 0, b: 0 },
    turn: "w",
    human,
    dice: [],
    rolled: false,
    status: "playing",
    winner: null,
    opening,
    message: human === "w" ? "Roll the dice to start your turn." : "The other player goes first.",
    score: { you: 0, computer: 0 },
  };
}

function enemy(side: BackgammonSide): BackgammonSide {
  return side === "w" ? "b" : "w";
}

function countOn(points: number[], index: number, side: BackgammonSide): number {
  const value = points[index] ?? 0;
  return side === "w" ? Math.max(0, value) : Math.max(0, -value);
}

function owner(points: number[], index: number): BackgammonSide | null {
  const value = points[index] ?? 0;
  if (value > 0) return "w";
  if (value < 0) return "b";
  return null;
}

function allHome(state: BackgammonState, side: BackgammonSide): boolean {
  if (state.bar[side] > 0) return false;
  if (side === "w") {
    for (let i = 6; i < 24; i += 1) if (countOn(state.points, i, "w") > 0) return false;
    return true;
  }
  for (let i = 0; i < 18; i += 1) if (countOn(state.points, i, "b") > 0) return false;
  return true;
}

function destIndex(side: BackgammonSide, from: number, die: number): number | "off" | null {
  if (from === 24) {
    return side === "w" ? 24 - die : die - 1;
  }
  if (side === "w") {
    const next = from - die;
    if (next >= 0) return next;
    return "off";
  }
  const next = from + die;
  if (next <= 23) return next;
  return "off";
}

function canLand(state: BackgammonState, side: BackgammonSide, dest: number): boolean {
  const them = enemy(side);
  return countOn(state.points, dest, them) <= 1;
}

function canBear(state: BackgammonState, side: BackgammonSide, from: number, die: number): boolean {
  if (!allHome(state, side)) return false;
  if (side === "w") {
    if (from - die === -1) return true;
    if (from - die < -1) {
      for (let i = from + 1; i <= 5; i += 1) if (countOn(state.points, i, "w") > 0) return false;
      return true;
    }
    return false;
  }
  if (from + die === 24) return true;
  if (from + die > 24) {
    for (let i = 18; i < from; i += 1) if (countOn(state.points, i, "b") > 0) return false;
    return true;
  }
  return false;
}

function cloneState(state: BackgammonState): BackgammonState {
  return {
    ...state,
    points: [...state.points],
    bar: { ...state.bar },
    off: { ...state.off },
    dice: [...state.dice],
    score: { ...state.score },
  };
}

function applyOne(state: BackgammonState, move: BackgammonMove): BackgammonState | null {
  const next = cloneState(state);
  const side = next.turn;
  const dest = destIndex(side, move.from, move.die);
  if (dest === null) return null;
  if (next.bar[side] > 0 && move.from !== 24) return null;
  if (move.from !== 24 && countOn(next.points, move.from, side) < 1) return null;

  if (move.from === 24) next.bar[side] -= 1;
  else next.points[move.from] += side === "w" ? -1 : 1;

  if (dest === "off") {
    if (!canBear(state, side, move.from, move.die)) return null;
    next.off[side] += 1;
  } else {
    if (!canLand(state, side, dest)) return null;
    const them = enemy(side);
    if (countOn(next.points, dest, them) === 1) {
      next.points[dest] = 0;
      next.bar[them] += 1;
    }
    next.points[dest] += side === "w" ? 1 : -1;
  }

  const dieAt = next.dice.indexOf(move.die);
  if (dieAt < 0) return null;
  next.dice.splice(dieAt, 1);
  return next;
}

function rawMoves(state: BackgammonState): BackgammonMove[] {
  if (!state.rolled || !state.dice.length) return [];
  const side = state.turn;
  const uniqueDice = [...new Set(state.dice)];
  const moves: BackgammonMove[] = [];
  const froms: number[] = [];
  if (state.bar[side] > 0) froms.push(24);
  else {
    for (let i = 0; i < 24; i += 1) if (countOn(state.points, i, side) > 0) froms.push(i);
  }
  for (const from of froms) {
    for (const die of uniqueDice) {
      const dest = destIndex(side, from, die);
      if (dest === null) continue;
      if (dest === "off") {
        if (canBear(state, side, from, die)) moves.push({ from, die });
      } else if (canLand(state, side, dest)) {
        moves.push({ from, die });
      }
    }
  }
  return moves;
}

function maxDiceUsable(state: BackgammonState): number {
  const moves = rawMoves(state);
  let best = 0;
  for (const move of moves) {
    const next = applyOne(state, move);
    if (!next) continue;
    best = Math.max(best, 1 + maxDiceUsable(next));
  }
  return best;
}

export function backgammonLegalMoves(state: BackgammonState): BackgammonMove[] {
  if (state.status !== "playing" || !state.rolled) return [];
  const moves = rawMoves(state);
  if (!moves.length) return [];
  const need = maxDiceUsable(state);
  const filtered = moves.filter((move) => {
    const next = applyOne(state, move);
    return next ? 1 + maxDiceUsable(next) === need : false;
  });
  if (filtered.length) return filtered;
  if (state.dice.length === 2 && state.dice[0] !== state.dice[1]) {
    const high = Math.max(state.dice[0]!, state.dice[1]!);
    const highMoves = moves.filter((move) => move.die === high);
    if (highMoves.length) return highMoves;
  }
  return moves;
}

function finishTurn(state: BackgammonState): BackgammonState {
  if (state.off[state.turn] >= 15) {
    const winner = state.turn;
    const youWin = winner === state.human;
    return {
      ...state,
      status: youWin ? "won" : "lost",
      winner,
      dice: [],
      rolled: false,
      score: {
        you: youWin ? state.score.you + 1 : state.score.you,
        computer: youWin ? state.score.computer : state.score.computer + 1,
      },
      message: youWin ? "You bore off all checkers. You win." : "The computer wins.",
    };
  }
  if (state.dice.length && backgammonLegalMoves(state).length) {
    return { ...state, message: "Choose a checker and a die." };
  }
  const nextTurn = enemy(state.turn);
  return {
    ...state,
    turn: nextTurn,
    dice: [],
    rolled: false,
    message: nextTurn === state.human ? "Roll the dice." : "Computer rolls.",
  };
}

export function rollBackgammon(state: BackgammonState, dice?: [number, number]): BackgammonState {
  if (state.status !== "playing" || state.rolled) {
    return { ...state, message: "Finish this turn before rolling again." };
  }
  const a = dice?.[0] ?? 1 + Math.floor(Math.random() * 6);
  const b = dice?.[1] ?? 1 + Math.floor(Math.random() * 6);
  const rolled: BackgammonState = {
    ...state,
    dice: a === b ? [a, a, a, a] : [a, b],
    rolled: true,
    message: `Rolled ${a} and ${b}.`,
  };
  return finishTurn(rolled);
}

export function applyBackgammonMove(state: BackgammonState, move: BackgammonMove): BackgammonState {
  const legal = backgammonLegalMoves(state);
  if (!legal.some((row) => row.from === move.from && row.die === move.die)) {
    return { ...state, message: "That backgammon move is not legal." };
  }
  const applied = applyOne(state, move);
  if (!applied) return { ...state, message: "That backgammon move is not legal." };
  return finishTurn(applied);
}

function chooseComputerMove(state: BackgammonState): BackgammonMove | null {
  const legal = backgammonLegalMoves(state);
  if (!legal.length) return null;
  const scored = legal.map((move) => {
    let score = Math.random();
    const dest = destIndex(state.turn, move.from, move.die);
    if (dest === "off") score += 8;
    if (typeof dest === "number" && countOn(state.points, dest, enemy(state.turn)) === 1) score += 6;
    if (move.from === 24) score += 5;
    return { move, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0]!.move;
}

export function playBackgammonComputer(state: BackgammonState, computerPlays = true): BackgammonState {
  if (!computerPlays) return state;
  let next = state;
  let guard = 0;
  while (next.status === "playing" && next.turn !== next.human && guard < 12) {
    if (!next.rolled) next = rollBackgammon(next);
    const move = chooseComputerMove(next);
    if (!move) {
      next = finishTurn({ ...next, dice: [] });
      break;
    }
    next = applyBackgammonMove(next, move);
    guard += 1;
  }
  return next;
}

export function backgammonPointLabel(index: number): string {
  return String(index + 1);
}
