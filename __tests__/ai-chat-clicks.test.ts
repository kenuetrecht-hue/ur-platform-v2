import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";

describe("AI texting clicks", () => {
  it("lets people tap specialists and Send on the website", () => {
    const picker = readFileSync("components/ai-specialist-picker.tsx", "utf8");
    const hub = readFileSync("components/ai-hub-tab-row.tsx", "utf8");
    const ais = readFileSync("app/(tabs)/ais.tsx", "utf8");
    const chat = readFileSync("components/creator-ai-interface.tsx", "utf8");
    const composer = readFileSync("components/chat-composer-input.tsx", "utf8");

    expect(picker).toContain("AppPressable");
    expect(picker).toContain('pointerEvents="none"');
    expect(hub).toContain("AppPressable");
    expect(ais).toContain("AppPressable");
    expect(ais).toContain('testID="ai-browse-specialists"');
    expect(ais).toContain('pathname: "/ai/[creatorId]"');
    const specialistPage = readFileSync("app/ai/[creatorId]/index.tsx", "utf8");
    const chatPage = readFileSync("app/ai/[creatorId]/chat.tsx", "utf8");
    expect(specialistPage).toContain('testID="ai-open-chat"');
    expect(specialistPage).toContain("Post for the day");
    expect(chatPage).toContain("AiCreatorPanel");
    expect(chatPage).toContain("pageScroll={false}");
    expect(chatPage).toContain("onBack");
    expect(chatPage).toContain("buildAiChatDisclosure");
    expect(chatPage).toContain("You are talking to an AI");
    expect(chat).toContain('testID="ai-chat-send"');
    expect(chat).toContain("ChatRecoveryBar");
    const recovery = readFileSync("components/chat-recovery-bar.tsx", "utf8");
    expect(recovery).toContain('testID="ai-sign-in-again"');
    expect(recovery).toContain('testID="ai-chat-retry"');
    expect(recovery).toContain('testID="ai-chat-history"');
    expect(recovery).toContain('testID="ai-chat-clear"');
    const rail = chat.slice(chat.indexOf("styles.toolRail"), chat.indexOf("styles.writingColumn"));
    expect(rail.indexOf("VoicePromptMicButton")).toBeLessThan(rail.indexOf('testID="ai-chat-send"'));
    expect(rail.indexOf('testID="ai-chat-send"')).toBeLessThan(rail.indexOf("accessibilityLabel=\"Paint\""));
    const side = readFileSync("components/chat-side-composer.tsx", "utf8");
    expect(side.indexOf("styles.toolRail")).toBeLessThan(side.indexOf("{send}"));
    expect(side.indexOf("{send}")).toBeLessThan(side.indexOf("styles.writingColumn"));
    expect(chat).toContain("AppPressable");
    expect(composer).toContain("onKeyDown");
    expect(composer).toContain("onSubmitEditing");

    const mic = readFileSync("components/voice-prompt-mic-button.tsx", "utf8");
    expect(mic).toContain("AppPressable");
    expect(mic).toContain('testID="ai-talk-mic"');
    expect(mic).toContain('pointerEvents="none"');
    expect(chat).toContain('testID="ai-talk-hear"');
    expect(chat).toContain('testID="ai-talk-stop"');
    expect(chat).toContain('testID="ai-text-button"');
    expect(chat).toContain("onSpokenQuestion");
    expect(mic).toContain("onSpokenQuestion");

    const language = readFileSync("components/language-ai-interface.tsx", "utf8");
    const learn = readFileSync("components/ai-creator-panel.tsx", "utf8");
    const personal = readFileSync("components/personal-ai-interface.tsx", "utf8");
    const techLearn = readFileSync("components/tech-builder-learn-panel.tsx", "utf8");
    const gameLearn = readFileSync("components/game-forge-learn-panel.tsx", "utf8");
    for (const source of [language, learn, personal, techLearn, gameLearn]) {
      expect(source).toContain('testID="ai-text-button"');
      expect(source).toContain("onSpokenQuestion");
    }
    for (const source of [learn, techLearn, gameLearn]) {
      expect(source).toContain('testID="learn-trade-scroll"');
      expect(source).toContain('className: "ur-page-scroll"');
      expect(source).toContain("pinned={false}");
      expect(source).toContain("CHAT_COMPOSER_INPUT");
      expect(source).not.toMatch(/learnRoot:[^}]*overflow:\s*"hidden"/);
      expect(source).not.toContain("learnColumn:");
    }

    const handler = readFileSync("server/_core/ai-chat-handler.ts", "utf8");
    expect(handler).toContain("Answer the question they just asked");
  });
});
