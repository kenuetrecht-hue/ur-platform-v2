import { describe, expect, it } from "vitest";
import { chatSendNoticeKind } from "../lib/chat-send-notice";

describe("chat send notice", () => {
  it("puts sign-in and retry next to the matching failure", () => {
    expect(chatSendNoticeKind("Your sign-in expired. Sign in again, then press Send.")).toBe("signin");
    expect(chatSendNoticeKind("The AI took too long. Your question stays in the box.")).toBe("timeout");
    expect(chatSendNoticeKind("The AI server hit an error. Try again.")).toBe("retry");
    expect(chatSendNoticeKind("Working on your question. The answer will show here.")).toBeNull();
    expect(chatSendNoticeKind("Working on that bigger request. The answer will show here.")).toBeNull();
    expect(chatSendNoticeKind("The photo stays in the chat box. Send it when you're back online.")).toBeNull();
    expect(chatSendNoticeKind("Tap Clear again to erase this chat.")).toBeNull();
  });
});
