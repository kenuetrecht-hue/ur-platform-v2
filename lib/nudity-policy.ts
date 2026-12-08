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

const CHILD_HARM =
  /\b(?:csam|child\s*porn\w*|child\s*sexual|pedophil\w*)\b|\b(?:child|minor|underage|preteen)\b[^\n]{0,48}\b(?:sex|nude|naked|porn|exploit|abuse)\b|\b(?:sex|nude|naked|porn|exploit)\b[^\n]{0,48}\b(?:child|minor|underage|preteen)\b/i;

export function textShowsNudity(text: string): boolean {
  return NUDITY_WORDS.test(text ?? "");
}

/** Category only. The words themselves are not kept. */
export function textShowsChildHarm(text: string): boolean {
  return CHILD_HARM.test(text ?? "");
}

export function blockedContentReason(
  parts: Array<string | null | undefined>,
): "child" | "nudity" | null {
  let nudity = false;
  for (const part of parts) {
    const text = part ?? "";
    if (!text) continue;
    if (textShowsChildHarm(text)) return "child";
    if (textShowsNudity(text) || linkShowsNudity(text)) nudity = true;
  }
  return nudity ? "nudity" : null;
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
