import { describe, expect, it } from "vitest";
import {
  createMatch3FromGrid,
  swapAndScore,
  type Match3Cell,
} from "../lib/match3-engine";

function cell(id: number, color: number): Match3Cell {
  return { id, color, special: "none" };
}

describe("match-3 engine", () => {
  it("scores a match after a swap", () => {
    const grid = [
      [cell(1, 0), cell(2, 1), cell(3, 0)],
      [cell(4, 2), cell(5, 0), cell(6, 1)],
      [cell(7, 1), cell(8, 2), cell(9, 2)],
    ];
    const start = createMatch3FromGrid(grid, {
      moveLimit: 10,
      scoreToWin: 500,
      level: 1,
      levelCount: 1,
      colorCount: 3,
    });
    const after = swapAndScore(start, { r: 0, c: 1 }, { r: 1, c: 1 }, 11);
    expect(after.score).toBeGreaterThan(0);
    expect(after.lastCleared).toBeGreaterThanOrEqual(3);
    expect(after.movesLeft).toBe(9);
  });
});
