import { describe, expect, it } from "vitest";
import { sanitizePlayableGameSpec } from "../lib/match3-game-spec";
import { PULSE_ORBS_SPEC } from "../lib/match3-game-spec";
import {
  specialistTitleFromIdea,
  textLooksLikeForbiddenCoin,
  UR_GAME_TILE_COLORS,
} from "../lib/ur-game-theme";
import { GAMES_PAGE_TITLE } from "../lib/games-copy";

describe("UR Platform game theme", () => {
  it("keeps the trial on UR Glow with site colors", () => {
    expect(PULSE_ORBS_SPEC.title).toBe("UR Glow");
    expect(PULSE_ORBS_SPEC.description).toMatch(/UR/);
    expect(PULSE_ORBS_SPEC.tileColors).toEqual([...UR_GAME_TILE_COLORS]);
    expect(GAMES_PAGE_TITLE).toBe("UR Games");
  });

  it("rewrites Candy Crush names and random off-brand worlds", () => {
    const crush = sanitizePlayableGameSpec(
      { title: "Candy Crush Saga", description: "Match candy like the famous saga." },
      { id: "crush", origin: "owner" },
    );
    expect(crush.title).toBe("UR Glow");
    expect(crush.description.toLowerCase()).not.toContain("candy crush");

    const forest = sanitizePlayableGameSpec(
      { title: "Forest Glow", description: "Match three leaves in a quiet forest." },
      { id: "forest", origin: "owner" },
    );
    expect(forest.title).toBe("UR Glow");
    expect(forest.description).toMatch(/UR/);
  });

  it("drops coin names and keeps site tile colors", () => {
    expect(textLooksLikeForbiddenCoin("Sitting on RLUSD's advisory board")).toBe(true);
    expect(textLooksLikeForbiddenCoin("Ripple and XRP")).toBe(true);

    const coined = sanitizePlayableGameSpec(
      {
        title: "RLUSD Match",
        description: "Match Ripple coins on a board.",
        tileColors: ["#0EA5E9", "#22D3EE", "#2563EB", "#A5F3FC"],
      },
      { id: "coins", origin: "member" },
    );
    expect(coined.title).toBe("UR Glow");
    expect(coined.description.toLowerCase()).not.toMatch(/rlusd|ripple|coin/);
    expect(coined.tileColors).toEqual([...UR_GAME_TILE_COLORS]);
  });

  it("maps specialist ideas to UR titles", () => {
    expect(specialistTitleFromIdea("help people practice languages")).toBe("UR Language Match");
    expect(specialistTitleFromIdea("a music lesson match")).toBe("UR Music Match");
    const spec = sanitizePlayableGameSpec(
      { title: "Language Match", description: "Practice vocabulary by matching three tiles." },
      { id: "lang", origin: "member" },
    );
    expect(spec.title).toBe("UR Language Match");
    expect(spec.description).toMatch(/UR|language|vocabulary/i);
  });
});
