import { readFileSync } from "fs";
import { describe, expect, it } from "vitest";
import { FORGE_TEMPLATES, forgeTemplateHasGravity, listForgeTemplates } from "../server/_core/forge-templates";
import { applyGravityPresetToFiles, filesHaveGravityConstant } from "../lib/forge-game-gravity";

describe("GameForge template gravity", () => {
  it("marks only templates that already have a gravity constant", () => {
    expect(forgeTemplateHasGravity(FORGE_TEMPLATES["godot-2d"])).toBe(true);
    expect(forgeTemplateHasGravity(FORGE_TEMPLATES["html5-game"])).toBe(true);
    expect(forgeTemplateHasGravity(FORGE_TEMPLATES["expo-mobile-game"])).toBe(true);
    expect(forgeTemplateHasGravity(FORGE_TEMPLATES["unity-2d"])).toBe(false);
    expect(forgeTemplateHasGravity(FORGE_TEMPLATES["expo-app"])).toBe(false);
    expect(listForgeTemplates("game").some((t) => forgeTemplateHasGravity(t))).toBe(true);
  });

  it("writes Earth, low, and off gravity into those starter files", () => {
    const godotOff = applyGravityPresetToFiles(FORGE_TEMPLATES["godot-2d"].files, "off");
    expect(godotOff.find((f) => f.path === "project.godot")?.content).toContain("2d/default_gravity=0");

    const htmlLow = applyGravityPresetToFiles(FORGE_TEMPLATES["html5-game"].files, "low");
    expect(htmlLow.find((f) => f.path === "game.js")?.content).toContain("const GRAVITY = 0.1");

    const expoEarth = applyGravityPresetToFiles(FORGE_TEMPLATES["expo-mobile-game"].files, "earth");
    expect(expoEarth.find((f) => f.path === "App.tsx")?.content).toContain("const GRAVITY = 0.55");

    const expoOff = applyGravityPresetToFiles(FORGE_TEMPLATES["expo-mobile-game"].files, "off");
    expect(expoOff.find((f) => f.path === "App.tsx")?.content).toContain("const GRAVITY = 0");
    expect(filesHaveGravityConstant(expoOff)).toBe(true);
  });

  it("does not add a runnable physics engine to the public match-3 games page", () => {
    const games = readFileSync("app/games.tsx", "utf8");
    expect(games).not.toMatch(/rapier|cannon-es|@dimforge\/rapier3d|workspace-physics/);
  });
});
