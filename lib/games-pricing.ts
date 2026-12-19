/**
 * Games checkout reuses published amounts. Do not add a new dollar price here.
 * Access: existing membership / platform text pass.
 * Extra moves: same cents as the existing $1 web checkout pack.
 */

import { AI_TALK_PACKS } from "./ai-talk-pricing";

export const GAME_EXTRA_MOVES_COUNT = 8;

/** Same published web amount as the $1 talk pack — not a new catalog price. */
export const GAME_EXTRA_MOVES_CENTS = AI_TALK_PACKS.talk_1.priceCents;

export function extraMovesLabel(): string {
  return `${GAME_EXTRA_MOVES_COUNT} extra UR moves`;
}

export const GAMES_ACCESS_COPY =
  "Play UR Games with an active day, week, month, or year membership, or a platform text pass. Extra moves in a level use the same $1 website checkout already on UR. Card checkout stays in the browser — store sign-in and app-store purchases stay off.";

export const GAMES_MEMBER_BUILD_COPY =
  "Signed-in members with access can type a UR idea — learning or a specialist subject — and play it on this phone. Titles and colors stay on UR. The public list is posted by the platform owner only, at most one new public game a week.";
