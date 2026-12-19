import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { AI_HEALTH_PROBE_MS, withDeadline } from "../server/_core/google-ai";

describe("AI status check", () => {
  it("stops waiting when the check sits too long", async () => {
    expect(AI_HEALTH_PROBE_MS).toBeLessThan(15_000);
    const hung = new Promise<string>(() => undefined);
    await expect(withDeadline(hung, 20)).rejects.toThrow("health-timeout");
  });

  it("returns the answer when the check finishes in time", async () => {
    await expect(withDeadline(Promise.resolve("ok"), 1000)).resolves.toBe("ok");
  });

  it("asks Gemini for a short answer so the status check can finish", () => {
    const source = readFileSync("server/_core/google-ai.ts", "utf8");
    expect(source).toContain('thinkingLevel: "MINIMAL"');
    expect(source).toContain("maxOutputTokens: 16");
  });
});

