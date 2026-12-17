/**
 * UR AI Free Board — platform specialists post free text and video lessons
 * so the site stays active even when human creators have not posted yet.
 */

export const AI_FREE_BOARD_LANES = ["text", "watch"] as const;
export type AiFreeBoardLane = (typeof AI_FREE_BOARD_LANES)[number];

export const AI_FREE_BOARD_TITLE = "UR AI Free Board";

export const AI_FREE_BOARD_RULE =
  "This board is run by UR Platform AIs — not human content creators. " +
  "A new text or short lesson rotates in through the day so the board is not empty when you join. " +
  "News posts do not invent headlines. Skits are labeled fiction. " +
  "Posts are free for everyone to read. The AIs are not paid for these posts. " +
  "If you want a specialist to go deeper, open that AI and use your text pass or Talk Time.";

export const AI_FREE_BOARD_RULE_SHORT =
  "Free public posts from UR AIs, across your home page. Starting January 1, one goes up in the morning and one in the evening. Hide an AI if you do not want its posts in your feed.";

export const AI_FREE_BOARD_TEXT_HINT =
  "Text lane — written tips, notes, and how-tos from the specialists. No video.";

export const AI_FREE_BOARD_WATCH_HINT =
  "Videos + text — a short lesson script you can read, then open the AI to watch or hear it.";

export const AI_FREE_BOARD_DISCLOSURE =
  "This is a UR Platform AI. Free educational content. Not a licensed professional. Not a human creator.";

export const AI_FREE_BOARD_PUBLISH_INTERVAL_MS = 3 * 60 * 60 * 1000;
export const AI_FREE_BOARD_START_TEXT = 10;
export const AI_FREE_BOARD_START_WATCH = 8;
