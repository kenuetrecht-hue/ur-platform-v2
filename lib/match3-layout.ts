/** UR Glow tiles stay in a spaced grid that fits the phone width. */

export const MATCH3_TILE_GAP = 4;

export function match3BoardMaxWidth(windowWidth: number, chrome = 36): number {
  return Math.min(Math.max(windowWidth - chrome, 168), 420);
}

export function match3TileSize(
  windowWidth: number,
  cols: number,
  gap = MATCH3_TILE_GAP,
  chrome = 36,
): number {
  const maxBoard = match3BoardMaxWidth(windowWidth, chrome);
  const safeCols = Math.max(1, cols);
  const raw = Math.floor((maxBoard - gap * (safeCols - 1)) / safeCols);
  return Math.max(18, raw);
}

export function match3GridWidth(tileSize: number, cols: number, gap = MATCH3_TILE_GAP): number {
  const safeCols = Math.max(1, cols);
  return safeCols * tileSize + gap * Math.max(0, safeCols - 1);
}
