import type { DiceOpening } from "./opening";

export type CheckersSide = "r" | "b";
export type CheckersPiece = { side: CheckersSide; king: boolean } | null;

export type CheckersMove = {
  path: number[];
};

export type CheckersState = {
  gameId: "checkers";
  board: CheckersPiece[];
  turn: CheckersSide;
  human: CheckersSide;
  status: "playing" | "won" | "lost";
  winner: CheckersSide | null;
  lastMove: CheckersMove | null;
  message: string;
  score: { you: number; computer: number };
  opening?: DiceOpening;
};

export function checkersIndex(row: number, col: number): number {
  return row * 8 + col;
}

export function checkersRow(index: number): number {
  return Math.floor(index / 8);
}

export function checkersCol(index: number): number {
  return index % 8;
}

function dark(row: number, col: number): boolean {
  return (row + col) % 2 === 1;
}

function onBoard(row: number, col: number): boolean {
  return row >= 0 && row < 8 && col >= 0 && col < 8;
}

function startBoard(): CheckersPiece[] {
  const board: CheckersPiece[] = Array.from({ length: 64 }, () => null);
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      if (!dark(r, c)) continue;
      if (r <= 2) board[checkersIndex(r, c)] = { side: "b", king: false };
      if (r >= 5) board[checkersIndex(r, c)] = { side: "r", king: false };
    }
  }
  return board;
}

export function createCheckersGame(human: CheckersSide = "r", opening?: DiceOpening): CheckersState {
  return {
    gameId: "checkers",
    board: startBoard(),
    turn: "r",
    human,
    status: "playing",
    winner: null,
    lastMove: null,
    opening,
    message: human === "r" ? "You are red. Move a piece." : "You are black. Red moves first.",
    score: { you: 0, computer: 0 },
  };
}

function enemy(side: CheckersSide): CheckersSide {
  return side === "r" ? "b" : "r";
}

function dirsFor(piece: { side: CheckersSide; king: boolean }): number[][] {
  if (piece.king) {
    return [
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ];
  }
  return piece.side === "r"
    ? [
        [-1, 1],
        [-1, -1],
      ]
    : [
        [1, 1],
        [1, -1],
      ];
}

function cloneBoard(board: CheckersPiece[]): CheckersPiece[] {
  return board.map((piece) => (piece ? { ...piece } : null));
}

function jumpsFrom(
  board: CheckersPiece[],
  from: number,
  piece: { side: CheckersSide; king: boolean },
  path: number[],
  captured: Set<number>,
  found: CheckersMove[],
): void {
  const row = checkersRow(from);
  const col = checkersCol(from);
  let extended = false;
  for (const [dr, dc] of dirsFor(piece)) {
    const midR = row + dr!;
    const midC = col + dc!;
    const toR = row + dr! * 2;
    const toC = col + dc! * 2;
    if (!onBoard(toR, toC) || !dark(toR, toC)) continue;
    const mid = checkersIndex(midR, midC);
    const to = checkersIndex(toR, toC);
    const victim = board[mid];
    if (!victim || victim.side === piece.side || captured.has(mid) || board[to]) continue;
    extended = true;
    const nextBoard = cloneBoard(board);
    nextBoard[from] = null;
    nextBoard[mid] = null;
    const crowned =
      !piece.king && ((piece.side === "r" && toR === 0) || (piece.side === "b" && toR === 7));
    const nextPiece = { side: piece.side, king: piece.king || crowned };
    nextBoard[to] = nextPiece;
    const nextCaptured = new Set(captured);
    nextCaptured.add(mid);
    const nextPath = [...path, to];
    if (crowned) {
      found.push({ path: nextPath });
    } else {
      jumpsFrom(nextBoard, to, nextPiece, nextPath, nextCaptured, found);
    }
  }
  if (!extended && path.length > 1) found.push({ path });
}

function quietMoves(board: CheckersPiece[], side: CheckersSide): CheckersMove[] {
  const moves: CheckersMove[] = [];
  for (let from = 0; from < 64; from += 1) {
    const piece = board[from];
    if (!piece || piece.side !== side) continue;
    const row = checkersRow(from);
    const col = checkersCol(from);
    for (const [dr, dc] of dirsFor(piece)) {
      const r = row + dr!;
      const c = col + dc!;
      if (!onBoard(r, c) || !dark(r, c)) continue;
      const to = checkersIndex(r, c);
      if (!board[to]) moves.push({ path: [from, to] });
    }
  }
  return moves;
}

export function checkersLegalMoves(state: CheckersState, side: CheckersSide = state.turn): CheckersMove[] {
  if (state.status !== "playing") return [];
  const jumps: CheckersMove[] = [];
  for (let from = 0; from < 64; from += 1) {
    const piece = state.board[from];
    if (!piece || piece.side !== side) continue;
    jumpsFrom(state.board, from, piece, [from], new Set(), jumps);
  }
  if (jumps.length) return jumps;
  return quietMoves(state.board, side);
}

function samePath(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((value, i) => value === b[i]);
}

function applyMove(state: CheckersState, move: CheckersMove): CheckersState {
  const board = cloneBoard(state.board);
  const start = move.path[0]!;
  const piece = board[start];
  if (!piece) return state;
  board[start] = null;
  for (let i = 1; i < move.path.length; i += 1) {
    const from = move.path[i - 1]!;
    const to = move.path[i]!;
    const mid = checkersIndex((checkersRow(from) + checkersRow(to)) / 2, (checkersCol(from) + checkersCol(to)) / 2);
    if (Math.abs(checkersRow(to) - checkersRow(from)) === 2) board[mid] = null;
    board[to] = piece;
  }
  const end = move.path[move.path.length - 1]!;
  const endRow = checkersRow(end);
  if (!piece.king && ((piece.side === "r" && endRow === 0) || (piece.side === "b" && endRow === 7))) {
    board[end] = { side: piece.side, king: true };
  }
  return {
    ...state,
    board,
    turn: enemy(piece.side),
    lastMove: move,
  };
}

function finishIfNeeded(state: CheckersState): CheckersState {
  const redLeft = state.board.some((piece) => piece?.side === "r");
  const blackLeft = state.board.some((piece) => piece?.side === "b");
  const legal = checkersLegalMoves({ ...state, status: "playing" }, state.turn);
  if (redLeft && blackLeft && legal.length) {
    return {
      ...state,
      status: "playing",
      message: state.turn === state.human ? "Your move." : "Computer is thinking.",
    };
  }
  const winner: CheckersSide = !redLeft || (state.turn === "r" && !legal.length) ? "b" : "r";
  const youWin = winner === state.human;
  return {
    ...state,
    status: youWin ? "won" : "lost",
    winner,
    score: {
      you: youWin ? state.score.you + 1 : state.score.you,
      computer: youWin ? state.score.computer : state.score.computer + 1,
    },
    message: youWin ? "You win." : "The computer wins.",
  };
}

export function applyCheckersMove(state: CheckersState, move: CheckersMove): CheckersState {
  const legal = checkersLegalMoves(state);
  if (!legal.some((row) => samePath(row.path, move.path))) {
    return { ...state, message: "That checkers move is not legal." };
  }
  return finishIfNeeded(applyMove(state, move));
}

export function chooseCheckersComputerMove(state: CheckersState): CheckersMove | null {
  const legal = checkersLegalMoves(state);
  if (!legal.length) return null;
  const ranked = [...legal].sort((a, b) => b.path.length - a.path.length);
  const longest = ranked[0]!.path.length;
  const best = ranked.filter((row) => row.path.length === longest);
  return best[Math.floor(Math.random() * best.length)] ?? legal[0]!;
}

export function playCheckersComputer(state: CheckersState, computerPlays = true): CheckersState {
  if (!computerPlays) return state;
  let next = state;
  let guard = 0;
  while (next.status === "playing" && next.turn !== next.human && guard < 4) {
    const move = chooseCheckersComputerMove(next);
    if (!move) break;
    next = applyCheckersMove(next, move);
    guard += 1;
  }
  return next;
}
