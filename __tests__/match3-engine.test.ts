import { readFileSync } from "fs";
import { describe, expect, it } from "vitest";
import {
  createMatch3FromGrid,
  swapAndScore,
  tapMatch3Tile,
  type Match3Cell,
} from "../lib/match3-engine";
import { match3GridWidth, match3TileSize } from "../lib/match3-layout";

function cell(id: number, color: number): Match3Cell {
  return { id, color, special: "none" };
}

function matchGrid() {
  return [
    [cell(1, 0), cell(2, 1), cell(3, 0)],
    [cell(4, 2), cell(5, 0), cell(6, 1)],
    [cell(7, 1), cell(8, 2), cell(9, 2)],
  ];
}

function noMatchGrid() {
  return [
    [cell(1, 0), cell(2, 1), cell(3, 2)],
    [cell(4, 1), cell(5, 2), cell(6, 0)],
    [cell(7, 2), cell(8, 0), cell(9, 1)],
  ];
}

function startFrom(grid: Match3Cell[][]) {
  return createMatch3FromGrid(grid, {
    moveLimit: 10,
    scoreToWin: 500,
    level: 1,
    levelCount: 1,
    colorCount: 3,
  });
}

describe("match-3 engine", () => {
  it("scores a match after a swap", () => {
    const start = startFrom(matchGrid());
    const after = swapAndScore(start, { r: 0, c: 1 }, { r: 1, c: 1 }, 11);
    expect(after.score).toBeGreaterThan(0);
    expect(after.lastCleared).toBeGreaterThanOrEqual(3);
    expect(after.movesLeft).toBe(9);
  });

  it("selects a tile on the first tap", () => {
    const start = startFrom(matchGrid());
    const after = tapMatch3Tile(start, 0, 1);
    expect(after.selected).toEqual({ r: 0, c: 1 });
    expect(after.movesLeft).toBe(10);
    expect(after.grid[0][1].id).toBe(2);
  });

  it("swaps neighboring tiles on the second tap", () => {
    const start = startFrom(matchGrid());
    const selected = tapMatch3Tile(start, 0, 1);
    const after = tapMatch3Tile(selected, 1, 1, 11);
    expect(after.selected).toBeNull();
    expect(after.score).toBeGreaterThan(0);
    expect(after.lastCleared).toBeGreaterThanOrEqual(3);
    expect(after.movesLeft).toBe(9);
  });

  it("still swaps neighbors when the swap does not match, then puts them back", () => {
    const start = startFrom(noMatchGrid());
    const selected = tapMatch3Tile(start, 0, 0);
    const after = tapMatch3Tile(selected, 0, 1, 11);
    expect(after.selected).toBeNull();
    expect(after.score).toBe(0);
    expect(after.movesLeft).toBe(10);
    expect(after.grid[0][0].id).toBe(1);
    expect(after.grid[0][1].id).toBe(2);
    expect(after.lastMessage).toMatch(/does not make a match/i);
  });

  it("clears the selection when the same tile is tapped twice", () => {
    const start = startFrom(matchGrid());
    const selected = tapMatch3Tile(start, 1, 1);
    const after = tapMatch3Tile(selected, 1, 1);
    expect(after.selected).toBeNull();
    expect(after.movesLeft).toBe(10);
    expect(after.grid[1][1].id).toBe(5);
  });

  it("makes a non-neighbor the new selection", () => {
    const start = startFrom(matchGrid());
    const selected = tapMatch3Tile(start, 0, 0);
    const after = tapMatch3Tile(selected, 2, 2);
    expect(after.selected).toEqual({ r: 2, c: 2 });
    expect(after.movesLeft).toBe(10);
    expect(after.grid[0][0].id).toBe(1);
    expect(after.grid[2][2].id).toBe(9);
  });
});

describe("UR Glow tap board", () => {
  it("uses finger-friendly tile presses and tap-then-tap swaps", () => {
    const board = readFileSync("components/match3-board.tsx", "utf8");
    expect(board).toContain("tapMatch3Tile");
    expect(board).toContain("onPressIn={() => handleTileTap(r, c)}");
    expect(board).toContain("AppPressable");
    expect(board).toContain('pointerEvents="none"');
    expect(board).toContain("hitSlop={TILE_GAP}");
    expect(board).toContain("selected: null");
    expect(board).toContain("#FFD700");
    expect(board).not.toMatch(/<Pressable/);
    expect(board).toContain("match3TileSize");
    expect(board).toContain("match3GridWidth");
  });

  it("keeps phone tiles in a spaced grid that fits the screen", () => {
    for (const width of [280, 320, 375, 414]) {
      const tile = match3TileSize(width, 7);
      const grid = match3GridWidth(tile, 7);
      expect(tile).toBeGreaterThanOrEqual(18);
      expect(grid).toBeLessThanOrEqual(Math.min(Math.max(width - 36, 168), 420) + 1);
    }
  });
});
