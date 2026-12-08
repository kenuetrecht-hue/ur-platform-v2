/**
 * No bare bodies on UR. A bathing suit or lingerie that covers is allowed.
 * This checks words and links. It does not open a picture.
 */

const NUDITY_WORDS =
  /\b(nudes?|nudity|topless|bottomless|porn(?:ography)?|xxx|onlyfans|uncensored|sex\s*tape)\b|\bnaked\b(?!\s+(?:eye|wire|cable|conductor|wires|cables))|\b(?:no|without)\s+clothes\b/i;

const ADULT_HOST =
  /(^|\.)(pornhub|xvideos|xnxx|xhamster|redtube|youporn|onlyfans|chaturbate|stripchat)\./i;

export const NUDITY_BLOCK_MESSAGE =
  "Nudity is not allowed. A bathing suit or lingerie that covers is allowed.";

export const CHILD_SAFETY_MESSAGE =
  "We saved the report and stopped that account if it is on UR. Do not send the picture to us or to anyone else. File it with the National Center for Missing & Exploited Children at https://report.cybertip.org/ so the police get it.";

export function textShowsNudity(text: string): boolean {
  return NUDITY_WORDS.test(text ?? "");
}

export function linkShowsNudity(url: string): boolean {
  const raw = (url ?? "").trim();
  if (!raw) return false;
  try {
    const host = new URL(raw).hostname;
    return ADULT_HOST.test(host);
  } catch {
    return ADULT_HOST.test(raw);
  }
}
