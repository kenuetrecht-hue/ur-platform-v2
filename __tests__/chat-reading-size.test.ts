import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CHAT_READING_COMPOSER_HEIGHT,
  CHAT_READING_SIZES,
  chatReadingFontSize,
  stepChatReadingSize,
} from "../lib/chat-reading-size";

describe("chat reading size", () => {
  it("steps the magnifying glass and stops at the ends", () => {
    expect(chatReadingFontSize(1)).toBe(20);
    expect(stepChatReadingSize(0, -1)).toBe(0);
    expect(stepChatReadingSize(CHAT_READING_SIZES.length - 1, 1)).toBe(CHAT_READING_SIZES.length - 1);
    expect(chatReadingFontSize(stepChatReadingSize(1, 1))).toBe(24);
    expect(CHAT_READING_COMPOSER_HEIGHT).toBeLessThan(300);
  });

  it("gives the answer the screen after a question, and keeps a text-size control", () => {
    const chat = readFileSync("components/creator-ai-interface.tsx", "utf8");
    const bar = readFileSync("components/chat-text-size-bar.tsx", "utf8");
    expect(chat).toContain("ChatTextSizeBar");
    expect(chat).toContain("readingLayout");
    expect(chat).toContain("scrollAsPage || readingLayout ? CHAT_READING_COMPOSER_HEIGHT");
    expect(chat).not.toContain("scrollIntoView");
    expect(readFileSync("components/chat-composer-input.tsx", "utf8")).toContain("preventScroll: true");
    expect(chat).toContain("showsVerticalScrollIndicator");
    expect(chat).toContain("ur-chat-page");
    expect(readFileSync("app/ai/[creatorId]/chat.tsx", "utf8")).toContain("scrollAsPage");
    expect(readFileSync("global.css", "utf8")).toContain("max-height: none !important");
    expect(bar).toContain('testID="ai-text-smaller"');
    expect(bar).toContain('testID="ai-text-bigger"');
    expect(bar).toContain("Smaller text");
    expect(bar).toContain("Bigger text");
  });
});