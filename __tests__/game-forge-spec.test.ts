import { describe, expect, it } from "vitest";
import {
  parseModelGameSpecJson,
  playableSpecHasNoCode,
  sanitizePlayableGameSpec,
  specTextLooksLikeCode,
} from "../lib/match3-game-spec";
import { gamePackByteLength, parseGamePack, serializeGamePack } from "../lib/game-pack";

describe("game spec safety", () => {
  it("strips script tags and code from a generated spec", () => {
    const dirty = {
      title: "<script>alert(1)</script>Night Sky",
      description: "Match three. function(){ eval('x') }",
      tileColors: ["#7C3AED", "#06B6D4", "#F59E0B", "javascript:alert(1)"],
      rows: 7,
      cols: 7,
      moveLimit: 20,
      levelCount: 3,
      scoreToWin: 200,
    };
    const spec = sanitizePlayableGameSpec(dirty, { id: "test-spec", origin: "owner" });
    expect(spec.title.toLowerCase()).not.toContain("script");
    expect(spec.description.toLowerCase()).not.toContain("eval");
    expect(spec.tileColors.every((color) => /^#[0-9A-F]{6}$/.test(color))).toBe(true);
    expect(playableSpecHasNoCode(spec)).toBe(true);
    expect(specTextLooksLikeCode("<script>alert(1)</script>")).toBe(true);
    expect(parseModelGameSpecJson('{"title":"<script>x</script>"}').title).toBeUndefined();
  });

  it("keeps a downloaded pack as a small description file", () => {
    const spec = sanitizePlayableGameSpec(
      { title: "UR Language Match", description: "Match three UR language tiles on a small board." },
      { id: "ur-language-match", origin: "owner" },
    );
    const json = serializeGamePack(spec);
    expect(json).not.toContain("<script");
    expect(gamePackByteLength(spec)).toBeLessThan(4_000);
    expect(parseGamePack(json)?.spec.title).toBe("UR Language Match");
  });
});
