import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  DOWNLOADED_GAMES_MAX,
  parseGamePack,
  serializeGamePack,
  type GamePackFile,
} from "./game-pack";
import type { PlayableGameSpec } from "./match3-game-spec";

const STORAGE_KEY = "ur.games.downloaded.v1";

async function readAll(): Promise<GamePackFile[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => parseGamePack(typeof item === "string" ? item : JSON.stringify(item)))
      .filter((item): item is GamePackFile => item !== null)
      .slice(0, DOWNLOADED_GAMES_MAX);
  } catch {
    return [];
  }
}

export async function listDownloadedGamePacks(): Promise<GamePackFile[]> {
  return readAll();
}

export async function saveGamePackToPhone(spec: PlayableGameSpec): Promise<GamePackFile> {
  const packs = await readAll();
  const pack = parseGamePack(serializeGamePack(spec));
  if (!pack) throw new Error("That game file was not safe to save.");
  const next = [pack, ...packs.filter((row) => row.spec.id !== spec.id)].slice(0, DOWNLOADED_GAMES_MAX);
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return pack;
}
