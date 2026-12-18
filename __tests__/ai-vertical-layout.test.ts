import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("AI section scrolls up and down", () => {
  it("stacks the specialist list and the buttons inside each AI", () => {
    const picker = readFileSync("components/ai-specialist-picker.tsx", "utf8");
    const tabs = readFileSync("components/ai-hub-tab-row.tsx", "utf8");
    const panel = readFileSync("components/ai-creator-panel.tsx", "utf8");
    const learn = readFileSync("components/tech-builder-learn-panel.tsx", "utf8");
    const game = readFileSync("components/game-forge-learn-panel.tsx", "utf8");
    for (const source of [picker, tabs, panel, learn, game]) {
      expect(source).not.toContain("horizontal");
    }
    expect(picker).toContain('flexWrap: "wrap"');
    expect(tabs).toContain('flexWrap: "wrap"');
    expect(panel).toContain('flexWrap: "wrap"');
    expect(readFileSync("app/(tabs)/ais.tsx", "utf8")).toContain("TabPageScroll");
  });
});