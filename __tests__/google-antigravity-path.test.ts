import { readFileSync } from "fs";
import { describe, expect, it } from "vitest";
import {
  GOOGLE_ANTIGRAVITY_BRING_BACK_NOTE,
  GOOGLE_ANTIGRAVITY_ROBOTICS_NOTE,
  GOOGLE_ANTIGRAVITY_SANDBOX_NOTE,
  GOOGLE_ANTIGRAVITY_URL,
} from "../lib/google-antigravity-path";
import { STORE_SIGN_IN_ENABLED } from "../lib/social-sign-in";
import { SANDBOX_LAYER_PRICE_USD } from "../lib/sandbox-layers";

describe("Google Antigravity signed-in path", () => {
  it("links only to the confirmed Google Antigravity page", () => {
    expect(GOOGLE_ANTIGRAVITY_URL).toBe("https://antigravity.google/");
    expect(GOOGLE_ANTIGRAVITY_SANDBOX_NOTE).toMatch(/own Google account/);
    expect(GOOGLE_ANTIGRAVITY_SANDBOX_NOTE).toMatch(/does not embed/i);
    expect(GOOGLE_ANTIGRAVITY_SANDBOX_NOTE).toMatch(/paid preview Antigravity API stays off/);
    expect(GOOGLE_ANTIGRAVITY_SANDBOX_NOTE).toMatch(/owner approval/);
    expect(GOOGLE_ANTIGRAVITY_BRING_BACK_NOTE).toMatch(/sandbox/);
    expect(GOOGLE_ANTIGRAVITY_ROBOTICS_NOTE).toMatch(/no robotics code sandbox/);
  });

  it("shows the path on TechBuilder and GameForge, and a note on robotics", () => {
    expect(readFileSync("components/tech-builder-sandbox-panel.tsx", "utf8")).toContain(
      "GoogleAntigravityPathPanel",
    );
    expect(readFileSync("components/game-forge-sandbox-panel.tsx", "utf8")).toContain(
      "GoogleAntigravityPathPanel",
    );
    expect(readFileSync("components/ai-creator-panel.tsx", "utf8")).toContain('variant="robotics"');
    expect(readFileSync("components/google-antigravity-path-panel.tsx", "utf8")).toContain(
      "GOOGLE_ANTIGRAVITY_URL",
    );
    expect(readFileSync("app/games.tsx", "utf8")).not.toContain("antigravity.google");
  });

  it("does not embed the IDE, turn on store sign-in, or change sandbox prices", () => {
    const panel = readFileSync("components/google-antigravity-path-panel.tsx", "utf8");
    expect(panel).not.toMatch(/iframe|WebView/);
    expect(STORE_SIGN_IN_ENABLED).toBe(false);
    expect(SANDBOX_LAYER_PRICE_USD).toEqual({ small: 0, medium: 9.99, large: 24.99 });
    expect(readFileSync("server/_core/index.ts", "utf8")).not.toMatch(/antigravity/i);
  });
});
