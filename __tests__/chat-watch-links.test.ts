import { describe, expect, it } from "vitest";
import { chatPlayableVideoUrl, chatWatchLinks } from "../lib/chat-watch-links";

describe("chat watch links", () => {
  it("plays a real YouTube link or mp4 and drops anything else", () => {
    expect(chatPlayableVideoUrl("https://youtu.be/abcdefghijk")).toBe(
      "https://www.youtube-nocookie.com/embed/abcdefghijk",
    );
    expect(chatPlayableVideoUrl("https://cdn.example.com/lesson.mp4")).toBe(
      "https://cdn.example.com/lesson.mp4",
    );
    expect(chatPlayableVideoUrl("http://cdn.example.com/lesson.mp4")).toBeNull();
    expect(chatPlayableVideoUrl("https://evil.example/watch")).toBeNull();

    const links = chatWatchLinks("Watch this\nhttps://www.youtube.com/watch?v=abcdefghijk\nthen stop.");
    expect(links).toEqual(["https://www.youtube-nocookie.com/embed/abcdefghijk"]);
  });
});