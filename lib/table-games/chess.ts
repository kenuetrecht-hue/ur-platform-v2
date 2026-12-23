import type { DiceOpening } from "./opening";

export type ChessColor = "w" | "b";
export type ChessPieceType = "k" | "q" | "r" | "b" | "n" | "p";
export type ChessPiece = { color: ChessColor; type: ChessPieceType };
export type ChessSquare = ChessPiece | null;
export type ChessPromote = "q" | "r" | "b" | "n";

export type ChessMove = {
  from: number;
  to: number;
  promote?: ChessPromote;
};

export type ChessState = {
  gameId: "chess";
  board: ChessSquare[];
  turn: ChessColor;
  human: ChessColor;
  castling: { wK: boolean; wQ: boolean; bK: boolean; bQ: boolean };
  ep: number | null;
  status: "playing" | "checkmate" | "stalemate";
  winner: ChessColor | "draw" | null;
  lastMove: ChessMove | null;
  message: string;
  score: { you: number; computer: number };
  opening?: DiceOpening;
};

const FILES = "abcdefgh";

export function chessIndex(row: number, col: number): number {
  return row * 8 + col;
}

export function chessRow(index: number): number {
  return Math.floor(index / 8);
}

export function chessCol(index: number): number {
  return index % 8;
}

export function chessSquareName(index: number): string {
  return `${FILES[chessCol(index)]}${8 - chessRow(index)}`;
}

function emptyBoard(): ChessSquare[] {
  return Array.from({ length: 64 }, () => null);
}

function startBoard(): ChessSquare[] {
  const board = emptyBoard();
  const back: ChessPieceType[] = ["r", "n", "b", "q", "k", "b", "n", "r"];
  for (let c = 0; c < 8; c += 1) {
    board[chessIndex(0, c)] = { color: "b", type: back[c]! };
    board[chessIndex(1, c)] = { color: "b", type: "p" };
    board[chessIndex(6, c)] = { color: "w", type: "p" };
    board[chessIndex(7, c)] = { color: "w", type: back[c]! };
  }
  return board;
}

export function createChessGame(human: ChessColor = "w", opening?: DiceOpening): ChessState {
  return {
    gameId: "chess",
    board: startBoard(),
    turn: "w",
    human,
    castling: { wK: true, wQ: true, bK: true, bQ: true },
    ep: null,
    status: "playing",
    winner: null,
    lastMove: null,
    opening,
    message: human === "w" ? "You are White. Move a piece." : "You are Black. White moves first.",
    score: { you: 0, computer: 0 },
  };
}

function onBoard(row: number, col: number): boolean {
  return row >= 0 && row < 8 && col >= 0 && col < 8;
}

function enemy(color: ChessColor): ChessColor {
  return color === "w" ? "b" : "w";
}

function findKing(board: ChessSquare[], color: ChessColor): number {
  return board.findIndex((piece) => piece?.color === color && piece.type === "k");
}

function attacked(board: ChessSquare[], index: number, by: ChessColor): boolean {
  const row = chessRow(index);
  const col = chessCol(index);
  const pawnDir = by === "w" ? 1 : -1;
  for (const dc of [-1, 1]) {
    const r = row + pawnDir;
    const c = col + dc;
    if (onBoard(r, c)) {
      const piece = board[chessIndex(r, c)];
      if (piece?.color === by && piece.type === "p") return true;
    }
  }
  const knight = [
    [1, 2],
    [1, -2],
    [-1, 2],
    [-1, -2],
    [2, 1],
    [2, -1],
    [-2, 1],
    [-2, -1],
  ];
  for (const [dr, dc] of knight) {
    const r = row + dr!;
    const c = col + dc!;
    if (!onBoard(r, c)) continue;
    const piece = board[chessIndex(r, c)];
    if (piece?.color === by && piece.type === "n") return true;
  }
  const kingDirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];
  for (const [dr, dc] of kingDirs) {
    const r = row + dr!;
    const c = col + dc!;
    if (!onBoard(r, c)) continue;
    const piece = board[chessIndex(r, c)];
    if (piece?.color === by && piece.type === "k") return true;
  }
  const rays: Array<{ dirs: number[][]; types: ChessPieceType[] }> = [
    {
      dirs: [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ],
      types: ["r", "q"],
    },
    {
      dirs: [
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ],
      types: ["b", "q"],
    },
  ];
  for (const ray of rays) {
    for (const [dr, dc] of ray.dirs) {
      let r = row + dr!;
      let c = col + dc!;
      while (onBoard(r, c)) {
        const piece = board[chessIndex(r, c)];
        if (piece) {
          if (piece.color === by && ray.types.includes(piece.type)) return true;
          break;
        }
        r += dr!;
        c += dc!;
      }
    }
  }
  return false;
}

function inCheck(board: ChessSquare[], color: ChessColor): boolean {
  const king = findKing(board, color);
  if (king < 0) return true;
  return attacked(board, king, enemy(color));
}

function cloneBoard(board: ChessSquare[]): ChessSquare[] {
  return board.map((piece) => (piece ? { ...piece } : null));
}

function applyRaw(state: ChessState, move: ChessMove): ChessState {
  const board = cloneBoard(state.board);
  const piece = board[move.from];
  if (!piece) return state;
  const next: ChessState = {
    ...state,
    board,
    castling: { ...state.castling },
    lastMove: move,
    ep: null,
  };
  const fromRow = chessRow(move.from);
  const toRow = chessRow(move.to);
  const fromCol = chessCol(move.from);
  const toCol = chessCol(move.to);

  if (piece.type === "p" && state.ep === move.to && !board[move.to]) {
    const capRow = piece.color === "w" ? toRow + 1 : toRow - 1;
    board[chessIndex(capRow, toCol)] = null;
  }

  board[move.to] = piece;
  board[move.from] = null;

  if (piece.type === "k" && Math.abs(toCol - fromCol) === 2) {
    if (toCol === 6) {
      board[chessIndex(fromRow, 5)] = board[chessIndex(fromRow, 7)];
      board[chessIndex(fromRow, 7)] = null;
    } else if (toCol === 2) {
      board[chessIndex(fromRow, 3)] = board[chessIndex(fromRow, 0)];
      board[chessIndex(fromRow, 0)] = null;
    }
  }

  if (piece.type === "p" && (toRow === 0 || toRow === 7)) {
    board[move.to] = { color: piece.color, type: move.promote ?? "q" };
  }

  if (piece.type === "p" && Math.abs(toRow - fromRow) === 2) {
    next.ep = chessIndex((fromRow + toRow) / 2, fromCol);
  }

  if (piece.type === "k") {
    if (piece.color === "w") {
      next.castling.wK = false;
      next.castling.wQ = false;
    } else {
      next.castling.bK = false;
      next.castling.bQ = false;
    }
  }
  if (piece.type === "r") {
    if (move.from === chessIndex(7, 0)) next.castling.wQ = false;
    if (move.from === chessIndex(7, 7)) next.castling.wK = false;
    if (move.from === chessIndex(0, 0)) next.castling.bQ = false;
    if (move.from === chessIndex(0, 7)) next.castling.bK = false;
  }
  if (move.to === chessIndex(7, 0)) next.castling.wQ = false;
  if (move.to === chessIndex(7, 7)) next.castling.wK = false;
  if (move.to === chessIndex(0, 0)) next.castling.bQ = false;
  if (move.to === chessIndex(0, 7)) next.castling.bK = false;

  next.turn = enemy(piece.color);
  return next;
}

function addSlide(
  board: ChessSquare[],
  from: number,
  color: ChessColor,
  dirs: number[][],
  moves: ChessMove[],
): void {
  const row = chessRow(from);
  const col = chessCol(from);
  for (const [dr, dc] of dirs) {
    let r = row + dr!;
    let c = col + dc!;
    while (onBoard(r, c)) {
      const to = chessIndex(r, c);
      const target = board[to];
      if (!target) moves.push({ from, to });
      else {
        if (target.color !== color) moves.push({ from, to });
        break;
      }
      r += dr!;
      c += dc!;
    }
  }
}

function pseudoMoves(state: ChessState, color: ChessColor): ChessMove[] {
  const moves: ChessMove[] = [];
  const board = state.board;
  for (let from = 0; from < 64; from += 1) {
    const piece = board[from];
    if (!piece || piece.color !== color) continue;
    const row = chessRow(from);
    const col = chessCol(from);
    if (piece.type === "p") {
      const dir = color === "w" ? -1 : 1;
      const start = color === "w" ? 6 : 1;
      const one = row + dir;
      if (onBoard(one, col) && !board[chessIndex(one, col)]) {
        const to = chessIndex(one, col);
        if (one === 0 || one === 7) {
          for (const promote of ["q", "r", "b", "n"] as const) moves.push({ from, to, promote });
        } else {
          moves.push({ from, to });
          const two = row + dir * 2;
          if (row === start && !board[chessIndex(two, col)]) moves.push({ from, to: chessIndex(two, col) });
        }
      }
      for (const dc of [-1, 1]) {
        const c = col + dc;
        if (!onBoard(one, c)) continue;
        const to = chessIndex(one, c);
        const target = board[to];
        const ep = state.ep === to;
        if ((target && target.color !== color) || ep) {
          if (one === 0 || one === 7) {
            for (const promote of ["q", "r", "b", "n"] as const) moves.push({ from, to, promote });
          } else {
            moves.push({ from, to });
          }
        }
      }
    } else if (piece.type === "n") {
      const jumps = [
        [1, 2],
        [1, -2],
        [-1, 2],
        [-1, -2],
        [2, 1],
        [2, -1],
        [-2, 1],
        [-2, -1],
      ];
      for (const [dr, dc] of jumps) {
        const r = row + dr!;
        const c = col + dc!;
        if (!onBoard(r, c)) continue;
        const target = board[chessIndex(r, c)];
        if (!target || target.color !== color) moves.push({ from, to: chessIndex(r, c) });
      }
    } else if (piece.type === "k") {
      for (let dr = -1; dr <= 1; dr += 1) {
        for (let dc = -1; dc <= 1; dc += 1) {
          if (dr === 0 && dc === 0) continue;
          const r = row + dr;
          const c = col + dc;
          if (!onBoard(r, c)) continue;
          const target = board[chessIndex(r, c)];
          if (!target || target.color !== color) moves.push({ from, to: chessIndex(r, c) });
        }
      }
      const home = color === "w" ? 7 : 0;
      if (row === home && col === 4 && !inCheck(board, color)) {
        const kingSide = color === "w" ? state.castling.wK : state.castling.bK;
        const queenSide = color === "w" ? state.castling.wQ : state.castling.bQ;
        if (
          kingSide &&
          !board[chessIndex(home, 5)] &&
          !board[chessIndex(home, 6)] &&
          board[chessIndex(home, 7)]?.type === "r" &&
          !attacked(board, chessIndex(home, 5), enemy(color)) &&
          !attacked(board, chessIndex(home, 6), enemy(color))
        ) {
          moves.push({ from, to: chessIndex(home, 6) });
        }
        if (
          queenSide &&
          !board[chessIndex(home, 1)] &&
          !board[chessIndex(home, 2)] &&
          !board[chessIndex(home, 3)] &&
          board[chessIndex(home, 0)]?.type === "r" &&
          !attacked(board, chessIndex(home, 3), enemy(color)) &&
          !attacked(board, chessIndex(home, 2), enemy(color))
        ) {
          moves.push({ from, to: chessIndex(home, 2) });
        }
      }
    } else if (piece.type === "r") {
      addSlide(board, from, color, [[1, 0], [-1, 0], [0, 1], [0, -1]], moves);
    } else if (piece.type === "b") {
      addSlide(board, from, color, [[1, 1], [1, -1], [-1, 1], [-1, -1]], moves);
    } else if (piece.type === "q") {
      addSlide(
        board,
        from,
        color,
        [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
          [1, 1],
          [1, -1],
          [-1, 1],
          [-1, -1],
        ],
        moves,
      );
    }
  }
  return moves;
}

export function chessLegalMoves(state: ChessState, color: ChessColor = state.turn): ChessMove[] {
  if (state.status !== "playing") return [];
  return pseudoMoves(state, color).filter((move) => {
    const next = applyRaw(state, move);
    return !inCheck(next.board, color);
  });
}

function finishIfNeeded(state: ChessState): ChessState {
  const legal = chessLegalMoves({ ...state, status: "playing" }, state.turn);
  if (legal.length > 0) {
    const check = inCheck(state.board, state.turn);
    return {
      ...state,
      status: "playing",
      message: check
        ? `${state.turn === state.human ? "You are" : "The computer is"} in check.`
        : state.turn === state.human
          ? "Your move."
          : "Computer is thinking.",
    };
  }
  if (inCheck(state.board, state.turn)) {
    const winner = enemy(state.turn);
    return {
      ...state,
      status: "checkmate",
      winner,
      score: {
        you: winner === state.human ? state.score.you + 1 : state.score.you,
        computer: winner === state.human ? state.score.computer : state.score.computer + 1,
      },
      message: winner === state.human ? "Checkmate. You win." : "Checkmate. The computer wins.",
    };
  }
  return {
    ...state,
    status: "stalemate",
    winner: "draw",
    message: "Stalemate. The game is a draw.",
  };
}

export function applyChessMove(state: ChessState, move: ChessMove): ChessState {
  const legal = chessLegalMoves(state);
  const match = legal.find(
    (row) => row.from === move.from && row.to === move.to && (row.promote ?? "q") === (move.promote ?? row.promote ?? "q"),
  );
  if (!match) {
    return { ...state, message: "That chess move is not legal." };
  }
  const applied = applyRaw(state, { ...match, promote: move.promote ?? match.promote });
  return finishIfNeeded(applied);
}

const PIECE_VALUE: Record<ChessPieceType, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

export function chooseChessComputerMove(state: ChessState): ChessMove | null {
  const legal = chessLegalMoves(state);
  if (!legal.length) return null;
  let best = legal[0]!;
  let bestScore = -Infinity;
  for (const move of legal) {
    const captured = state.board[move.to];
    let score = captured ? PIECE_VALUE[captured.type] * 10 : 0;
    if (move.promote) score += 8;
    const next = applyRaw(state, move);
    if (inCheck(next.board, next.turn)) score += 2;
    if (chessLegalMoves(finishIfNeeded(next)).length === 0 && inCheck(next.board, next.turn)) score += 100;
    score += Math.random();
    if (score > bestScore) {
      bestScore = score;
      best = move;
    }
  }
  return best;
}

export function playChessComputer(state: ChessState, computerPlays = true): ChessState {
  if (!computerPlays) return state;
  let next = state;
  let guard = 0;
  while (next.status === "playing" && next.turn !== next.human && guard < 4) {
    const move = chooseChessComputerMove(next);
    if (!move) break;
    next = applyChessMove(next, move);
    guard += 1;
  }
  return next;
}

export function chessPieceGlyph(piece: ChessPiece): string {
  const white: Record<ChessPieceType, string> = {
    k: "♔",
    q: "♕",
    r: "♖",
    b: "♗",
    n: "♘",
    p: "♙",
  };
  const black: Record<ChessPieceType, string> = {
    k: "♚",
    q: "♛",
    r: "♜",
    b: "♝",
    n: "♞",
    p: "♟",
  };
  return piece.color === "w" ? white[piece.type] : black[piece.type];
}
