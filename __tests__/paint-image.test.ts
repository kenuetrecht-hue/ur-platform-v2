import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readGeminiGeneratedImages } from "../server/_core/google-ai";

describe("paint image drawing", () => {
  const previousKey = process.env.CONTENTMATE_GEMINI_API_KEY;
  const previousMediaDir = process.env.MEMBER_FEED_MEDIA_DIR;

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
    if (previousKey == null) delete process.env.CONTENTMATE_GEMINI_API_KEY;
    else process.env.CONTENTMATE_GEMINI_API_KEY = previousKey;
    if (previousMediaDir == null) delete process.env.MEMBER_FEED_MEDIA_DIR;
    else process.env.MEMBER_FEED_MEDIA_DIR = previousMediaDir;
  });

  it("reads the picture bytes the model sends back", () => {
    const images = readGeminiGeneratedImages({
      candidates: [
        {
          content: {
            parts: [
              { text: "Here is the barn." },
              { inlineData: { mimeType: "image/png", data: "abc123" } },
            ],
          },
        },
      ],
    });
    expect(images).toEqual([{ base64: "abc123", mimeType: "image/png" }]);
  });

  it("saves a picture from the Gemini key without Vertex", async () => {
    process.env.MEMBER_FEED_MEDIA_DIR = mkdtempSync(join(tmpdir(), "ur-paint-"));
    process.env.CONTENTMATE_GEMINI_API_KEY = "paint-test-key";
    const png = Buffer.alloc(64, 7).toString("base64");
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          candidates: [
            { content: { parts: [{ inlineData: { mimeType: "image/png", data: png } }] } },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const { generateImage } = await import("../server/_core/imageGeneration");
    const drawn = await generateImage({ prompt: "a red barn at sunrise" });

    expect(drawn.url).toMatch(/^\/api\/member-feed-media\/[a-f0-9]{32}$/);
    expect(drawn.model).toBe("gemini-2.5-flash-image");
    expect(fetchMock).toHaveBeenCalled();
    const firstCall = fetchMock.mock.calls[0]?.[0];
    expect(String(firstCall)).toContain("gemini-2.5-flash-image:generateContent");
    expect(String(firstCall)).not.toContain("paint-test-key");
  });
});
