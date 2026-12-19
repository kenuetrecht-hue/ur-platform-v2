/**
 * Built-in match-3 engine. Specs only change colors, size, moves, and levels.
 * This file never evaluates strings as code.
 */

export type Match3Special = "none" | "burst" | "nova";

export type Match3Cell = {
  id: number;
  color: number;
  special: Match3Special;
};

export type Coord = { r: number; c: number };

export type Match3Status = "playing" | "won" | "lost";

export type Match3Snapshot = {
  rows: number;
  cols: number;
  colorCount: number;
  grid: Match3Cell[][];
  score: number;
  movesLeft: number;
  combo: number;
  level: number;
  levelCount: number;
  scoreToWin: number;
  status: Match3Status;
  selected: Coord | null;
  lastCleared: number;
  lastMessage: string;
};

export type Match3Config = {
  rows: number;
  cols: number;
  colorCount: number;
  moveLimit: number;
  scoreToWin: number;
  level: number;
  levelCount: number;
  seed?: number;
};

const TILE_SCORE = 12;
const FOUR_BONUS = 36;
const FIVE_BONUS = 72;
const BURST_BONUS = 48;
const NOVA_BONUS = 96;
const MAX_CASCADE = 10;

let nextCellId = 1;

function freshId(): number {
  nextCellId += 1;
  return nextCellId;
}

export function createRng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function cloneGrid(grid: Match3Cell[][]): Match3Cell[][] {
  return grid.map((row) => row.map((cell) => ({ ...cell })));
}

function inBounds(state: Pick<Match3Snapshot, "rows" | "cols">, r: number, c: number): boolean {
  return r >= 0 && c >= 0 && r < state.rows && c < state.cols;
}

function areAdjacent(a: Coord, b: Coord): boolean {
  return Math.abs(a.r - b.r) + Math.abs(a.c - b.c) === 1;
}

function makeCell(color: number, special: Match3Special = "none"): Match3Cell {
  return { id: freshId(), color, special };
}

function pickSafeColor(
  grid: Match3Cell[][],
  r: number,
  c: number,
  colorCount: number,
  rng: () => number,
): number {
  const banned = new Set<number>();
  if (c >= 2 && grid[r][c - 1]?.color === grid[r][c - 2]?.color) {
    banned.add(grid[r][c - 1].color);
  }
  if (r >= 2 && grid[r - 1][c]?.color === grid[r - 2][c]?.color) {
    banned.add(grid[r - 1][c].color);
  }
  const options: number[] = [];
  for (let color = 0; color < colorCount; color += 1) {
    if (!banned.has(color)) options.push(color);
  }
  const pool = options.length ? options : Array.from({ length: colorCount }, (_, i) => i);
  return pool[Math.floor(rng() * pool.length)] ?? 0;
}

function emptyGrid(rows: number, cols: number): Match3Cell[][] {
  return Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => makeCell(0)),
  );
}

function fillWithoutMatches(
  config: Pick<Match3Config, "rows" | "cols" | "colorCount">,
  rng: () => number,
): Match3Cell[][] {
  const grid = emptyGrid(config.rows, config.cols);
  for (let r = 0; r < config.rows; r += 1) {
    for (let c = 0; c < config.cols; c += 1) {
      grid[r][c] = makeCell(pickSafeColor(grid, r, c, config.colorCount, rng));
    }
  }
  return grid;
}

export function findMatchedCoords(grid: Match3Cell[][]): Coord[] {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  const marked = new Set<string>();
  const key = (r: number, c: number) => `${r}:${c}`;

  for (let r = 0; r < rows; r += 1) {
    let run = 1;
    for (let c = 1; c <= cols; c += 1) {
      const same = c < cols && grid[r][c].color === grid[r][c - 1].color;
      if (same) {
        run += 1;
        continue;
      }
      if (run >= 3) {
        for (let k = 1; k <= run; k += 1) marked.add(key(r, c - k));
      }
      run = 1;
    }
  }

  for (let c = 0; c < cols; c += 1) {
    let run = 1;
    for (let r = 1; r <= rows; r += 1) {
      const same = r < rows && grid[r][c].color === grid[r - 1][c].color;
      if (same) {
        run += 1;
        continue;
      }
      if (run >= 3) {
        for (let k = 1; k <= run; k += 1) marked.add(key(r - k, c));
      }
      run = 1;
    }
  }

  return [...marked].map((item) => {
    const [r, c] = item.split(":").map(Number);
    return { r, c };
  });
}

function longestRunThrough(grid: Match3Cell[][], at: Coord): number {
  const color = grid[at.r][at.c].color;
  const cols = grid[0]?.length ?? 0;
  const rows = grid.length;
  let horizontal = 1;
  for (let c = at.c - 1; c >= 0 && grid[at.r][c].color === color; c -= 1) horizontal += 1;
  for (let c = at.c + 1; c < cols && grid[at.r][c].color === color; c += 1) horizontal += 1;
  let vertical = 1;
  for (let r = at.r - 1; r >= 0 && grid[r][at.c].color === color; r -= 1) vertical += 1;
  for (let r = at.r + 1; r < rows && grid[r][at.c].color === color; r += 1) vertical += 1;
  return Math.max(horizontal, vertical);
}

function expandSpecialClears(grid: Match3Cell[][], matched: Coord[]): Coord[] {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  const extra: Coord[] = [];
  const seen = new Set(matched.map((m) => `${m.r}:${m.c}`));
  const add = (r: number, c: number) => {
    const k = `${r}:${c}`;
    if (seen.has(k)) return;
    seen.add(k);
    extra.push({ r, c });
  };

  for (const cell of matched) {
    const tile = grid[cell.r][cell.c];
    if (tile.special === "burst") {
      for (let c = 0; c < cols; c += 1) add(cell.r, c);
    }
    if (tile.special === "nova") {
      const color = tile.color;
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          if (grid[r][c].color === color) add(r, c);
        }
      }
    }
  }
  return extra;
}

function applyGravity(grid: Match3Cell[][], holes: Set<string>, colorCount: number, rng: () => number): void {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  for (let c = 0; c < cols; c += 1) {
    const stack: Match3Cell[] = [];
    for (let r = rows - 1; r >= 0; r -= 1) {
      if (!holes.has(`${r}:${c}`)) stack.push(grid[r][c]);
    }
    for (let r = rows - 1; r >= 0; r -= 1) {
      const kept = stack.shift();
      if (kept) {
        grid[r][c] = kept;
      } else {
        grid[r][c] = makeCell(pickSafeColor(grid, r, c, colorCount, rng));
      }
    }
  }
}

function hasAnyMove(grid: Match3Cell[][]): boolean {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  const trySwap = (a: Coord, b: Coord): boolean => {
    const copy = cloneGrid(grid);
    const tmp = copy[a.r][a.c];
    copy[a.r][a.c] = copy[b.r][b.c];
    copy[b.r][b.c] = tmp;
    return findMatchedCoords(copy).length > 0;
  };
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (grid[r][c].special === "nova") return true;
      if (c + 1 < cols && trySwap({ r, c }, { r, c: c + 1 })) return true;
      if (r + 1 < rows && trySwap({ r, c }, { r: r + 1, c })) return true;
    }
  }
  return false;
}

function reshuffle(state: Match3Snapshot, rng: () => number): void {
  let guard = 0;
  do {
    state.grid = fillWithoutMatches(state, rng);
    guard += 1;
  } while (!hasAnyMove(state.grid) && guard < 12);
}

function finishStatus(state: Match3Snapshot): void {
  if (state.score >= state.scoreToWin) {
    state.status = "won";
    state.lastMessage =
      state.level >= state.levelCount
        ? "You cleared every level. Nice work."
        : "Level cleared. Tap next level when you are ready.";
    return;
  }
  if (state.movesLeft <= 0) {
    state.status = "lost";
    state.lastMessage = "Out of moves. Restart the level, or buy extra moves.";
  }
}

function resolveMatches(
  state: Match3Snapshot,
  rng: () => number,
  origin: Coord | null,
  opts?: { novaColor?: number },
): void {
  let combo = 0;
  if (opts?.novaColor != null) {
    const holes = new Set<string>();
    for (let r = 0; r < state.rows; r += 1) {
      for (let c = 0; c < state.cols; c += 1) {
        if (state.grid[r][c].color === opts.novaColor) holes.add(`${r}:${c}`);
      }
    }
    state.score += holes.size * TILE_SCORE + NOVA_BONUS;
    state.lastCleared += holes.size;
    applyGravity(state.grid, holes, state.colorCount, rng);
    combo += 1;
  }

  for (let wave = 0; wave < MAX_CASCADE; wave += 1) {
    const matched = findMatchedCoords(state.grid);
    if (matched.length === 0) break;
    const extra = expandSpecialClears(state.grid, matched);
    const all = [...matched, ...extra];
    const holes = new Set(all.map((cell) => `${cell.r}:${cell.c}`));
    combo += 1;
    const longest = origin ? longestRunThrough(state.grid, origin) : matched.length;
    let bonus = 0;
    if (longest >= 5) bonus += FIVE_BONUS;
    else if (longest >= 4) bonus += FOUR_BONUS;
    if (extra.length) bonus += BURST_BONUS;
    const waveScore = all.length * TILE_SCORE * combo + bonus;
    state.score += waveScore;
    state.lastCleared += all.length;

    let special: Match3Special = "none";
    if (longest >= 5) special = "nova";
    else if (longest >= 4) special = "burst";
    const dropAt = origin && holes.has(`${origin.r}:${origin.c}`) ? origin : matched[0];
    const specialColor = dropAt ? state.grid[dropAt.r][dropAt.c].color : 0;

    applyGravity(state.grid, holes, state.colorCount, rng);
    if (special !== "none" && dropAt && wave === 0) {
      state.grid[dropAt.r][dropAt.c] = makeCell(specialColor, special);
    }
  }
  state.combo = combo;
  if (combo >= 2) {
    state.lastMessage = `Combo x${combo}!`;
  } else if (combo === 1) {
    state.lastMessage = "Nice match.";
  }
  if (!hasAnyMove(state.grid)) {
    reshuffle(state, rng);
    state.lastMessage = "Board shuffled so you have a move.";
  }
}

export function createMatch3Game(config: Match3Config): Match3Snapshot {
  nextCellId = config.seed ?? 1;
  const rng = createRng(config.seed ?? Date.now() % 1_000_000);
  let grid = fillWithoutMatches(config, rng);
  let guard = 0;
  while (!hasAnyMove(grid) && guard < 12) {
    grid = fillWithoutMatches(config, rng);
    guard += 1;
  }
  return {
    rows: config.rows,
    cols: config.cols,
    colorCount: config.colorCount,
    grid,
    score: 0,
    movesLeft: config.moveLimit,
    combo: 0,
    level: config.level,
    levelCount: config.levelCount,
    scoreToWin: config.scoreToWin,
    status: "playing",
    selected: null,
    lastCleared: 0,
    lastMessage: "Swap two UR tiles. Match three or more.",
  };
}

export function createMatch3FromGrid(
  grid: Match3Cell[][],
  config: Omit<Match3Config, "rows" | "cols" | "colorCount"> & { colorCount?: number },
): Match3Snapshot {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  const colorCount =
    config.colorCount ??
    Math.max(2, ...grid.flatMap((row) => row.map((cell) => cell.color + 1)));
  return {
    rows,
    cols,
    colorCount,
    grid: cloneGrid(grid),
    score: 0,
    movesLeft: config.moveLimit,
    combo: 0,
    level: config.level,
    levelCount: config.levelCount,
    scoreToWin: config.scoreToWin,
    status: "playing",
    selected: null,
    lastCleared: 0,
    lastMessage: "Swap two UR tiles. Match three or more.",
  };
}

function swapOnGrid(grid: Match3Cell[][], a: Coord, b: Coord): void {
  const tmp = grid[a.r][a.c];
  grid[a.r][a.c] = grid[b.r][b.c];
  grid[b.r][b.c] = tmp;
}

export function swapAndScore(
  state: Match3Snapshot,
  a: Coord,
  b: Coord,
  seed = 7,
): Match3Snapshot {
  if (state.status !== "playing") return state;
  if (!inBounds(state, a.r, a.c) || !inBounds(state, b.r, b.c)) return state;
  if (!areAdjacent(a, b)) return { ...state, lastMessage: "Tap a neighbor of the first UR tile." };

  const next: Match3Snapshot = {
    ...state,
    grid: cloneGrid(state.grid),
    selected: null,
    lastCleared: 0,
  };
  const rng = createRng(seed + next.score + next.movesLeft);

  const aCell = next.grid[a.r][a.c];
  const bCell = next.grid[b.r][b.c];
  swapOnGrid(next.grid, a, b);

  const novaColor =
    aCell.special === "nova" ? bCell.color : bCell.special === "nova" ? aCell.color : undefined;

  const matched = findMatchedCoords(next.grid);
  if (!matched.length && novaColor == null) {
    swapOnGrid(next.grid, a, b);
    next.lastMessage = "That swap does not make a match.";
    return next;
  }

  next.movesLeft = Math.max(0, next.movesLeft - 1);
  resolveMatches(next, rng, a, novaColor != null ? { novaColor } : undefined);
  finishStatus(next);
  return next;
}

export function tapMatch3Tile(state: Match3Snapshot, r: number, c: number, seed = 7): Match3Snapshot {
  if (state.status !== "playing") return state;
  if (!inBounds(state, r, c)) return state;
  if (!state.selected) {
    return { ...state, selected: { r, c }, lastMessage: "Now tap a neighbor to swap." };
  }
  if (state.selected.r === r && state.selected.c === c) {
    return { ...state, selected: null, lastMessage: "Swap two UR tiles. Match three or more." };
  }
  if (!areAdjacent(state.selected, { r, c })) {
    return { ...state, selected: { r, c }, lastMessage: "Now tap a neighbor to swap." };
  }
  return swapAndScore(state, state.selected, { r, c }, seed);
}

export function applyExtraMoves(state: Match3Snapshot, extra: number): Match3Snapshot {
  if (extra <= 0) return state;
  const movesLeft = state.movesLeft + extra;
  const stillLost = state.status === "lost" && state.score < state.scoreToWin;
  return {
    ...state,
    movesLeft,
    status: stillLost ? "playing" : state.status === "lost" ? "playing" : state.status,
    lastMessage: `Added ${extra} extra moves.`,
  };
}

export function levelConfigFromBase(
  base: Pick<Match3Config, "rows" | "cols" | "colorCount" | "moveLimit" | "scoreToWin" | "levelCount">,
  level: number,
): Match3Config {
  const index = Math.max(1, Math.min(level, base.levelCount)) - 1;
  return {
    ...base,
    level: index + 1,
    moveLimit: Math.max(8, base.moveLimit - index * 2),
    scoreToWin: base.scoreToWin + index * Math.round(base.scoreToWin * 0.85),
    colorCount: Math.min(6, base.colorCount + Math.floor(index / 2)),
  };
}
