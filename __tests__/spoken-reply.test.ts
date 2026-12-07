import { describe, expect, it } from "vitest";
import { isConversationEnding, pronounceForSpeech, shapeSpecialistReply, stripSpokenSpiel } from "../lib/spoken-reply";

describe("spoken replies", () => {
  it("starts the first reply with one identity sentence", () => {
    const reply = shapeSpecialistReply(
      "The filter should be changed every 90 days.",
      "HVAC Specialist AI",
      { firstReply: true, ending: false },
    );
    expect(reply.startsWith("I am the UR HVAC Specialist AI, here for entertainment and educational purposes.")).toBe(
      true,
    );
    expect(reply).toContain("The filter should be changed every 90 days.");
  });

  it("drops the long ownership and affiliate speech", () => {
    const raw =
      "I am an artificial intelligence created and operated by UR Platform LLC. This is for recreational use only. You may be subject to an affiliate link and UR Platform may earn a commission. Replace the capacitor with the same rating.";
    const reply = stripSpokenSpiel(raw);
    expect(reply).toBe("Replace the capacitor with the same rating.");
    expect(reply).not.toMatch(/commission/i);
  });

  it("speaks the brand as you are, and HVAC as aitch vac", () => {
    const heard = pronounceForSpeech(
      "I am the UR HVAC Specialist AI, here for entertainment and educational purposes. A link may be offered. That link can bring profit to UR Platform.",
    );
    expect(heard).toBe(
      "I am the you are aitch vac Specialist AI, here for entertainment and educational purposes. A link may be offered. That link can bring profit to you are Platform.",
    );
  });

  it("puts the profit notice at the end when the member is done", () => {
    expect(isConversationEnding("Thanks, that's all")).toBe(true);
    const reply = shapeSpecialistReply("Glad that helped.", "HVAC Specialist AI", {
      firstReply: false,
      ending: true,
    });
    expect(reply.endsWith("A link may be offered. That link can bring profit to UR Platform.")).toBe(true);
    expect(reply.startsWith("Glad that helped.")).toBe(true);
  });
});
