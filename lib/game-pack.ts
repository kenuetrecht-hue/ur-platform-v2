/**
 * Phone download pack — a small JSON description, not art or video.
 * The built-in engine plays this spec on the phone later.
 */

import {
  type PlayableGameSpec,
  playableSpecHasNoCode,
  sanitizePlayableGameSpec,
} from "./match3-game-spec";

export const GAME_PACK_KIND = "ur-platform-game-spec" as const;
export const GAME_PACK_VERSION = 1;
export const DOWNLOADED_GAMES_MAX = 24;

export type GamePackFile = {
  v: typeof GAME_PACK_VERSION;
  kind: typeof GAME_PACK_KIND;
  spec: PlayableGameSpec;
  savedAt: string;
};

export function gamePackFileName(spec: PlayableGameSpec): string {
  const slug = spec.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  return `${slug || "ur-glow"}.ur-game.json`;
}

export function serializeGamePack(spec: PlayableGameSpec): string {
  const pack: GamePackFile = {
    v: GAME_PACK_VERSION,
    kind: GAME_PACK_KIND,
    spec,
    savedAt: new Date().toISOString(),
  };
  return JSON.stringify(pack);
}

export function parseGamePack(raw: string): GamePackFile | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return null;
    const record = parsed as Record<string, unknown>;
    if (record.kind !== GAME_PACK_KIND) return null;
    if (record.v !== GAME_PACK_VERSION) return null;
    const spec = sanitizePlayableGameSpec(record.spec, {
      id: typeof (record.spec as { id?: string } | undefined)?.id === "string"
        ? (record.spec as PlayableGameSpec).id
        : "downloaded",
      origin: "builtin",
      createdAt: typeof record.savedAt === "string" ? record.savedAt : undefined,
    });
    if (!playableSpecHasNoCode(spec)) return null;
    return {
      v: GAME_PACK_VERSION,
      kind: GAME_PACK_KIND,
      spec,
      savedAt: typeof record.savedAt === "string" ? record.savedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function gamePackByteLength(spec: PlayableGameSpec): number {
  return new TextEncoder().encode(serializeGamePack(spec)).length;
}
