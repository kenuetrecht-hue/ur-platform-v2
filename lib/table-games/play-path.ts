import { isGamesPageTab, type GamesPageTab } from "./ids";

export const GAMES_LIST_PATH = "/games";

export function gamesPlayPath(game: GamesPageTab, specId?: string): string {
  if (game === "glow" && specId && specId !== "pulse-orbs") {
    return `/games/play/glow?spec=${encodeURIComponent(specId)}`;
  }
  return `/games/play/${game}`;
}

export function parsePlayGameParam(value: string | string[] | undefined): GamesPageTab | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) return null;
  return isGamesPageTab(raw) ? raw : null;
}

export function parsePlaySpecParam(value: string | string[] | undefined): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  const spec = raw?.trim() ?? "";
  if (!spec || spec.length > 64) return null;
  return spec;
}
