/**
 * Every playable game stays on UR Platform: site colors, the UR name,
 * learning and specialist subjects. Never another company's game, and
 * never coins or token names.
 */

export const UR_GAME_FALLBACK_TITLE = "UR Glow";

export const UR_GAME_FALLBACK_DESCRIPTION =
  "Match three UR tiles in gold, indigo, and specialist colors. Short levels for learning and play on UR Platform.";

/** Indigo, violet, gold, deep purple, amber, green — from the site theme. */
export const UR_GAME_TILE_COLORS = [
  "#4F46E5",
  "#7C3AED",
  "#FFD700",
  "#6D28D9",
  "#F59E0B",
  "#10B981",
] as const;

export const UR_GAME_ALLOWED_COLORS = new Set<string>(UR_GAME_TILE_COLORS);

const FORBIDDEN_BRANDS =
  /candy\s*crush|candycrush|king\.com|king digital|soda saga|farm heroes|pet rescue|crusher saga|mario\b|pokemon|pokémon|fortnite|minecraft|zelda|sonic the hedgehog/i;

/** Coins and token names stay out of games and the rest of the product. */
const FORBIDDEN_COINS =
  /\brlusd\b|\bripple\b|\bxrp\b|\bbitcoin\b|\bethereum\b|\beth\b|\bcrypto\b|\bnft\b|\bstablecoin\b|\btokenomics\b|\bdogecoin\b|\bsolana\b|\btether\b|\busdc\b|\bcoinbase\b/i;

const GENERIC_OFF_BRAND_WORLD =
  /\bforest\b|\bocean\b|\bjungle\b|\bcastle\b|\bsaga\b|\bgalaxy\b|\bspace\b|\bstars?\b|\bcandy\b|\bsoda\b|\bnight\b|\binvaders\b/i;

const SPECIALIST_TITLE: Array<{ match: RegExp; title: string }> = [
  { match: /language|translat|lingua|vocab/i, title: "UR Language Match" },
  { match: /legal|law\b|rights/i, title: "UR Legal Match" },
  { match: /music|song|lyric|beat/i, title: "UR Music Match" },
  { match: /\b3d\b|workspace|blueprint/i, title: "UR 3D Match" },
  { match: /tech|coder|builder|website/i, title: "UR Tech Match" },
  { match: /creator|content|video|studio/i, title: "UR Creator Match" },
  { match: /learn|lesson|school|study|tutor/i, title: "UR Learn Match" },
  { match: /cook|kitchen|food|recipe|culinary/i, title: "UR Kitchen Match" },
];

export function textLooksLikeForbiddenBrand(value: string): boolean {
  return FORBIDDEN_BRANDS.test(value);
}

export function textLooksLikeForbiddenCoin(value: string): boolean {
  return FORBIDDEN_COINS.test(value);
}

export function textLooksLikeOffBrandGame(value: string): boolean {
  return textLooksLikeForbiddenBrand(value) || textLooksLikeForbiddenCoin(value);
}

export function specialistTitleFromIdea(idea: string): string {
  if (textLooksLikeOffBrandGame(idea)) return UR_GAME_FALLBACK_TITLE;
  for (const row of SPECIALIST_TITLE) {
    if (row.match.test(idea)) return row.title;
  }
  return UR_GAME_FALLBACK_TITLE;
}

export function ensureUrGameTitle(cleaned: string): string {
  if (!cleaned || textLooksLikeOffBrandGame(cleaned) || GENERIC_OFF_BRAND_WORLD.test(cleaned)) {
    return UR_GAME_FALLBACK_TITLE;
  }
  const specialist = specialistTitleFromIdea(cleaned);
  if (specialist !== UR_GAME_FALLBACK_TITLE) return specialist;
  if (/^ur\b/i.test(cleaned)) return cleaned;
  return `UR ${cleaned}`.slice(0, 40).trim() || UR_GAME_FALLBACK_TITLE;
}

export function ensureUrGameDescription(cleaned: string, fallback = UR_GAME_FALLBACK_DESCRIPTION): string {
  if (!cleaned || textLooksLikeOffBrandGame(cleaned)) return fallback;
  if (GENERIC_OFF_BRAND_WORLD.test(cleaned) && !/\bUR\b/i.test(cleaned)) {
    return fallback;
  }
  if (/\bUR\b|UR Platform|learn|specialist|language|legal|music|creator|tech/i.test(cleaned)) {
    return cleaned;
  }
  return `A UR Platform match. ${cleaned}`.slice(0, 220);
}

export function constrainToUrTileColors(colors: string[]): string[] {
  const allowed = colors.filter((color) => UR_GAME_ALLOWED_COLORS.has(color));
  const unique = [...new Set(allowed)];
  if (unique.length < 4) return [...UR_GAME_TILE_COLORS];
  return unique.slice(0, 6);
}
