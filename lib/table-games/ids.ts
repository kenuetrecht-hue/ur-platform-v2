export const TABLE_GAME_IDS = [
  "pinochle",
  "euchre",
  "spades",
  "hearts",
  "chess",
  "checkers",
  "backgammon",
] as const;

export type TableGameId = (typeof TABLE_GAME_IDS)[number];

export const GAMES_PAGE_TABS = ["glow", ...TABLE_GAME_IDS] as const;
export type GamesPageTab = (typeof GAMES_PAGE_TABS)[number];

export const TABLE_GAME_TITLES: Record<TableGameId, string> = {
  pinochle: "Pinochle",
  euchre: "Euchre",
  spades: "Spades",
  hearts: "Hearts",
  chess: "Chess",
  checkers: "Checkers",
  backgammon: "Backgammon",
};

export function isTableGameId(value: string): value is TableGameId {
  return (TABLE_GAME_IDS as readonly string[]).includes(value);
}

export function isGamesPageTab(value: string): value is GamesPageTab {
  return (GAMES_PAGE_TABS as readonly string[]).includes(value);
}
