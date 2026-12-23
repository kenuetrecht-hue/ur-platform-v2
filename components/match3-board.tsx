import { useEffect, useMemo, useRef, useState } from "react";
import { View, Text, StyleSheet, useWindowDimensions } from "react-native";
import { useColors } from "@/hooks/use-colors";
import { AppPressable } from "@/components/app-pressable";
import {
  applyExtraMoves,
  createMatch3Game,
  levelConfigFromBase,
  tapMatch3Tile,
  type Match3Snapshot,
} from "@/lib/match3-engine";
import type { PlayableGameSpec } from "@/lib/match3-game-spec";
import { GAME_EXTRA_MOVES_COUNT } from "@/lib/games-pricing";
import { MATCH3_TILE_GAP, match3GridWidth, match3TileSize } from "@/lib/match3-layout";
import { loadMatch3Progress, saveMatch3Progress } from "@/lib/match3-progress-store";

type Props = {
  spec: PlayableGameSpec;
  extraMovesReady?: number;
  onNeedExtraMoves?: () => void;
  onUseExtraMoves?: () => Promise<number | void>;
  fullPlay?: boolean;
};

const TILE_GAP = MATCH3_TILE_GAP;
const SAME_TILE_GUARD_MS = 70;

function startLevel(spec: PlayableGameSpec, level: number): Match3Snapshot {
  return createMatch3Game(
    levelConfigFromBase(
      {
        rows: spec.rows,
        cols: spec.cols,
        colorCount: spec.tileColors.length,
        moveLimit: spec.moveLimit,
        scoreToWin: spec.scoreToWin,
        levelCount: spec.levelCount,
      },
      level,
    ),
  );
}

export function Match3Board({ spec, extraMovesReady = 0, onNeedExtraMoves, onUseExtraMoves, fullPlay = false }: Props) {
  const colors = useColors();
  const { width } = useWindowDimensions();
  const [level, setLevel] = useState(1);
  const [board, setBoard] = useState(() => startLevel(spec, 1));
  const [boardReady, setBoardReady] = useState(false);
  const playerMoved = useRef(false);
  const lastTap = useRef({ at: 0, r: -1, c: -1 });

  useEffect(() => {
    let cancelled = false;
    playerMoved.current = false;
    setBoardReady(false);
    void loadMatch3Progress(spec.id)
      .then((saved) => {
        if (cancelled || playerMoved.current) return;
        if (saved && saved.levelCount === spec.levelCount && saved.rows === spec.rows && saved.cols === spec.cols) {
          setLevel(saved.level);
          setBoard({ ...saved, selected: null });
        } else {
          setLevel(1);
          setBoard(startLevel(spec, 1));
        }
        setBoardReady(true);
      })
      .catch(() => {
        if (cancelled || playerMoved.current) return;
        setBoardReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [spec.id, spec.moveLimit, spec.scoreToWin, spec.levelCount, spec.rows, spec.cols]);

  useEffect(() => {
    if (!boardReady) return;
    void saveMatch3Progress(spec.id, board);
  }, [board, spec.id, boardReady]);

  const tileSize = useMemo(
    () => match3TileSize(width, spec.cols, TILE_GAP, fullPlay ? 16 : 36),
    [fullPlay, spec.cols, width],
  );
  const gridWidth = match3GridWidth(tileSize, spec.cols, TILE_GAP);

  const progress = Math.min(1, board.score / Math.max(1, board.scoreToWin));

  function handleTileTap(r: number, c: number) {
    if (!boardReady || board.status !== "playing") return;
    const now = Date.now();
    if (lastTap.current.r === r && lastTap.current.c === c && now - lastTap.current.at < SAME_TILE_GUARD_MS) {
      return;
    }
    lastTap.current = { at: now, r, c };
    playerMoved.current = true;
    setBoard((current) => tapMatch3Tile(current, r, c));
  }

  return (
    <View
      style={[
        styles.wrap,
        { backgroundColor: "#312E81", borderColor: "#FFD700", marginHorizontal: fullPlay ? 8 : 16 },
      ]}
    >
      <Text style={[styles.kicker, { color: colors.gold }]}>
        UR match · Level {board.level} of {board.levelCount}
      </Text>
      <Text style={[styles.title, { color: colors.gold }]}>{spec.title}</Text>
      <View style={styles.stats}>
        <Text style={[styles.stat, { color: "#FFFBEA" }]}>Score {board.score}</Text>
        <Text style={[styles.stat, { color: "#FFFBEA" }]}>Goal {board.scoreToWin}</Text>
        <Text style={[styles.stat, { color: "#FFFBEA" }]}>Moves {board.movesLeft}</Text>
      </View>
      <View style={[styles.barTrack, { backgroundColor: colors.border }]}>
        <View style={[styles.barFill, { width: `${Math.round(progress * 100)}%`, backgroundColor: colors.primary }]} />
      </View>
      <Text style={[styles.message, { color: "#FFF4B0" }]}>{board.lastMessage}</Text>

      <View style={[styles.grid, { width: gridWidth }]} pointerEvents={boardReady ? "auto" : "none"}>
        {board.grid.map((row, r) => (
          <View key={`r${r}`} style={styles.row}>
            {row.map((cell, c) => {
              const selected = board.selected?.r === r && board.selected?.c === c;
              const fill = spec.tileColors[cell.color] ?? spec.tileColors[0];
              return (
                <AppPressable
                  key={`${r}-${c}`}
                  onPressIn={() => handleTileTap(r, c)}
                  disabled={!boardReady || board.status !== "playing"}
                  delayPressIn={0}
                  hitSlop={TILE_GAP}
                  pressRetentionOffset={20}
                  accessibilityRole="button"
                  accessibilityLabel={`UR tile row ${r + 1} column ${c + 1}`}
                  accessibilityState={{ selected }}
                  style={[
                    styles.tile,
                    {
                      width: tileSize,
                      height: tileSize,
                      backgroundColor: fill,
                      borderColor: selected ? "#FFD700" : "rgba(255,255,255,0.35)",
                    },
                  ]}
                >
                  {cell.special === "burst" ? (
                    <Text pointerEvents="none" style={styles.special}>
                      ✦
                    </Text>
                  ) : null}
                  {cell.special === "nova" ? (
                    <Text pointerEvents="none" style={styles.special}>
                      ◎
                    </Text>
                  ) : null}
                  <View pointerEvents="none" style={styles.shine} />
                </AppPressable>
              );
            })}
          </View>
        ))}
      </View>

      <View style={styles.actions}>
        <AppPressable
          onPress={() => {
            playerMoved.current = true;
            setBoard(startLevel(spec, level));
          }}
          style={[styles.btn, { backgroundColor: colors.primary }]}
        >
          <Text pointerEvents="none" style={styles.btnText}>
            Restart level
          </Text>
        </AppPressable>
        {board.status === "won" && level < spec.levelCount ? (
          <AppPressable
            onPress={() => {
              const next = level + 1;
              playerMoved.current = true;
              setLevel(next);
              setBoard(startLevel(spec, next));
            }}
            style={[styles.btn, { backgroundColor: colors.primary }]}
          >
            <Text pointerEvents="none" style={styles.btnText}>
              Next level
            </Text>
          </AppPressable>
        ) : null}
        {board.status === "lost" ? (
          <AppPressable
            onPress={async () => {
              if (extraMovesReady >= GAME_EXTRA_MOVES_COUNT && onUseExtraMoves) {
                const used = await onUseExtraMoves();
                const added = typeof used === "number" ? used : GAME_EXTRA_MOVES_COUNT;
                setBoard((current) => applyExtraMoves(current, added));
                return;
              }
              onNeedExtraMoves?.();
            }}
            style={[styles.btn, { backgroundColor: colors.primary }]}
          >
            <Text pointerEvents="none" style={styles.btnText}>
              Extra moves
            </Text>
          </AppPressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginHorizontal: 16,
    borderRadius: 28,
    borderWidth: 4,
    padding: 14,
    gap: 8,
  },
  kicker: { fontSize: 11, fontWeight: "700" },
  title: { fontSize: 22, fontWeight: "800" },
  stats: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  stat: { fontSize: 13, fontWeight: "700" },
  barTrack: { height: 8, borderRadius: 99, overflow: "hidden" },
  barFill: { height: 8, borderRadius: 99 },
  message: { fontSize: 13, lineHeight: 18 },
  grid: { alignSelf: "center", gap: TILE_GAP, paddingVertical: 8, overflow: "visible" },
  row: { flexDirection: "row", flexWrap: "nowrap", gap: TILE_GAP },
  tile: {
    borderRadius: 999,
    borderWidth: 3,
    alignItems: "center",
    justifyContent: "center",
  },
  shine: {
    position: "absolute",
    top: 5,
    left: 7,
    width: "38%",
    height: "28%",
    borderRadius: 99,
    backgroundColor: "rgba(255,255,255,0.35)",
  },
  special: { color: "#fff", fontWeight: "800", fontSize: 14 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  btn: { borderRadius: 12, paddingVertical: 10, paddingHorizontal: 14 },
  btnText: { color: "#fff", fontWeight: "800" },
});
