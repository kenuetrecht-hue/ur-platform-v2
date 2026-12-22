import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Match3Snapshot } from "./match3-engine";

const PREFIX = "ur.games.progress.v1.";

function withoutTapSelection(snapshot: Match3Snapshot): Match3Snapshot {
  return { ...snapshot, selected: null };
}

export async function loadMatch3Progress(gameId: string): Promise<Match3Snapshot | null> {
  try {
    const raw = await AsyncStorage.getItem(PREFIX + gameId);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Match3Snapshot;
    if (!parsed || !Array.isArray(parsed.grid) || typeof parsed.score !== "number") return null;
    return withoutTapSelection(parsed);
  } catch {
    return null;
  }
}

export async function saveMatch3Progress(gameId: string, snapshot: Match3Snapshot): Promise<void> {
  try {
    await AsyncStorage.setItem(PREFIX + gameId, JSON.stringify(withoutTapSelection(snapshot)));
  } catch {
    /* play can continue without a saved board */
  }
}
