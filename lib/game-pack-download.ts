import { Platform, Share } from "react-native";
import { gamePackFileName, serializeGamePack } from "./game-pack";
import { saveGamePackToPhone } from "./game-pack-store";
import type { PlayableGameSpec } from "./match3-game-spec";

export type GamePackDownloadResult = { ok: boolean; detail: string };

export async function downloadGamePackToPhone(spec: PlayableGameSpec): Promise<GamePackDownloadResult> {
  await saveGamePackToPhone(spec);
  const json = serializeGamePack(spec);
  const name = gamePackFileName(spec);

  if (Platform.OS === "web" && typeof document !== "undefined") {
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    return { ok: true, detail: "Saved on this phone and downloaded a small game file." };
  }

  try {
    const FileSystem = await import("expo-file-system/legacy");
    const dir = FileSystem.documentDirectory ?? FileSystem.cacheDirectory;
    if (dir) {
      const path = `${dir}${name}`;
      await FileSystem.writeAsStringAsync(path, json);
      await Share.share({
        title: spec.title,
        url: path,
        message: Platform.OS === "android" ? path : spec.title,
      });
    }
  } catch {
    // Already saved in on-phone storage for this UR game.
  }
  return { ok: true, detail: "Saved on this phone. Open Games later — this title is in Downloaded." };
}
