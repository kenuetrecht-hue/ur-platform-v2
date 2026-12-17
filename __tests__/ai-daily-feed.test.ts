import { describe, expect, it } from "vitest";
import { AI_FREE_BOARD_SEEDS } from "../lib/ai-free-board-catalog";
import { dueAiDailyPosts, isAiDailyFeedLive } from "../lib/ai-daily-feed";

describe("AI daily feed", () => {
  it("stays on the opening board before January 1, 2027", () => {
    const before = new Date("2026-12-17T15:00:00.000Z");
    expect(isAiDailyFeedLive(before)).toBe(false);
    expect(dueAiDailyPosts(before, AI_FREE_BOARD_SEEDS)).toHaveLength(0);
  });

  it("posts one lesson in the morning and adds the evening lesson after 6", () => {
    const morning = new Date("2027-01-01T13:30:00.000Z");
    const evening = new Date("2027-01-01T23:30:00.000Z");
    const morningPosts = dueAiDailyPosts(morning, AI_FREE_BOARD_SEEDS);
    const eveningPosts = dueAiDailyPosts(evening, AI_FREE_BOARD_SEEDS);
    expect(morningPosts).toHaveLength(1);
    expect(morningPosts[0]?.slot).toBe("morning");
    expect(eveningPosts.map((post) => post.slot)).toEqual(["morning", "evening"]);
    expect(eveningPosts[0]?.id).toBe(morningPosts[0]?.id);
    expect(eveningPosts[0]?.seed.creatorAiId).not.toBe(eveningPosts[1]?.seed.creatorAiId);
  });
});
