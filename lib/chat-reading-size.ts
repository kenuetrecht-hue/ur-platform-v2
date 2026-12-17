/** Steps for the chat magnifying glass. The middle step is the starting size. */
export const CHAT_READING_SIZES = [16, 20, 24, 28, 34] as const;

export const CHAT_READING_SIZE_START = 1;

/** Shorter typing box once a question is on screen, so the answer can fill the phone. */
export const CHAT_READING_COMPOSER_HEIGHT = 96;

export function chatReadingFontSize(index: number): number {
  const safe = Math.min(CHAT_READING_SIZES.length - 1, Math.max(0, Math.trunc(index)));
  return CHAT_READING_SIZES[safe];
}

export function stepChatReadingSize(index: number, direction: -1 | 1): number {
  return Math.min(CHAT_READING_SIZES.length - 1, Math.max(0, Math.trunc(index) + direction));
}
