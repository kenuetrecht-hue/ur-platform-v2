import { useEffect, useMemo, useState } from "react";
import { View, Text, Pressable, StyleSheet, useWindowDimensions } from "react-native";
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
import { loadMatch3Progress, saveMatch3Progress } from "@/lib/match3-progress-store";

type Props = {
  spec: PlayableGameSpec;
  extraMovesReady?: number;
  onNeedExtraMoves?: () => void;
  onUseExtraMoves?: () => Promise<number | void>;
};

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

export function Match3Board({ spec, extraMovesReady = 0, onNeedExtraMoves, onUseExtraMoves }: Props) {
  const colors = useColors();
  const { width } = useWindowDimensions();
  const [level, setLevel] = useState(1);
  const [board, setBoard] = useState(() => startLevel(spec, 1));

  useEffect(() => {
    let cancelled = false;
    void loadMatch3Progress(spec.id).then((saved) => {
      if (cancelled) return;
      if (saved && saved.levelCount === spec.levelCount && saved.rows === spec.rows && saved.cols === spec.cols) {
        setLevel(saved.level);
        setBoard(saved);
        return;
      }
      setLevel(1);
      setBoard(startLevel(spec, 1));
    });
    return () => {
      cancelled = true;
    };
  }, [spec.id, spec.moveLimit, spec.scoreToWin, spec.levelCount, spec.rows, spec.cols]);

  useEffect(() => {
    void saveMatch3Progress(spec.id, board);
  }, [board, spec.id]);

  const tileSize = useMemo(() => {
    const maxBoard = Math.min(width - 36, 420);
    return Math.floor(maxBoard / spec.cols) - 4;
  }, [spec.cols, width]);

  const progress = Math.min(1, board.score / Math.max(1, board.scoreToWin));

  return (
    <View style={[styles.wrap, { backgroundColor: colors.surface, borderColor: colors.gold }]}>
      <Text style={[styles.kicker, { color: colors.gold }]}>
        UR match · Level {board.level} of {board.levelCount}
      </Text>
      <Text style={[styles.title, { color: colors.gold }]}>{spec.title}</Text>
      <View style={styles.stats}>
        <Text style={[styles.stat, { color: colors.foreground }]}>Score {board.score}</Text>
        <Text style={[styles.stat, { color: colors.foreground }]}>Goal {board.scoreToWin}</Text>
        <Text style={[styles.stat, { color: colors.foreground }]}>Moves {board.movesLeft}</Text>
      </View>
      <View style={[styles.barTrack, { backgroundColor: colors.border }]}>
        <View style={[styles.barFill, { width: `${Math.round(progress * 100)}%`, backgroundColor: colors.primary }]} />
      </View>
      <Text style={[styles.message, { color: colors.muted }]}>{board.lastMessage}</Text>

      <View style={styles.grid}>
        {board.grid.map((row, r) => (
          <View key={`r${r}`} style={styles.row}>
            {row.map((cell, c) => {
              const selected = board.selected?.r === r && board.selected?.c === c;
              const fill = spec.tileColors[cell.color] ?? spec.tileColors[0];
              return (
                <Pressable
                  key={cell.id}
                  onPress={() => setBoard((current) => tapMatch3Tile(current, r, c))}
                  disabled={board.status !== "playing"}
                  accessibilityRole="button"
                  accessibilityLabel={`UR tile row ${r + 1} column ${c + 1}`}
                  style={[
                    styles.tile,
                    {
                      width: tileSize,
                      height: tileSize,
                      backgroundColor: fill,
                      borderColor: selected ? "#FFD700" : "rgba(255,255,255,0.35)",
                      borderWidth: selected ? 3 : 1,
                    },
                  ]}
                >
                  {cell.special === "burst" ? <Text style={styles.special}>✦</Text> : null}
                  {cell.special === "nova" ? <Text style={styles.special}>◎</Text> : null}
                  <View style={styles.shine} />
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>

      <View style={styles.actions}>
        <AppPressable
          onPress={() => {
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
              setLevel(next);
              setBoard(startLevel(spec, next));
            }}
            style={[styles.btn, { backgroundColor: "#15803d" }]}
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
    borderRadius: 18,
    borderWidth: 1,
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
  grid: { alignSelf: "center", gap: 4, paddingVertical: 8 },
  row: { flexDirection: "row", gap: 4 },
  tile: {
    borderRadius: 999,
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
