import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { Redirect, Stack, useLocalSearchParams, useRouter, type Href } from "expo-router";
import { ScreenContainer } from "@/components/screen-container";
import { PlatformSectionGate } from "@/components/platform-section-gate";
import { AppPressable } from "@/components/app-pressable";
import { Match3Board } from "@/components/match3-board";
import { TableGamePanel } from "@/components/table-game-panel";
import { useColors } from "@/hooks/use-colors";
import { trpc } from "@/lib/trpc";
import { GAMES_INGAME_BUY_COPY, GAMES_NO_ACCESS_COPY } from "@/lib/games-copy";
import { PULSE_ORBS_SPEC } from "@/lib/match3-game-spec";
import { TABLE_GAME_TITLES, isTableGameId } from "@/lib/table-games/ids";
import { GAMES_LIST_PATH, parsePlayGameParam, parsePlaySpecParam } from "@/lib/table-games/play-path";
import { UR_TABLE_LOOK } from "@/lib/table-games/ur-look";

const GLOW_RULES = [
  "Tap one UR tile, then tap a neighbor to swap.",
  "Match three or more of the same tile to score.",
  "Reach the goal before the moves run out.",
];

export default function GamePlayScreen() {
  const colors = useColors();
  const router = useRouter();
  const params = useLocalSearchParams<{ game?: string; spec?: string }>();
  const game = parsePlayGameParam(params.game);
  const specParam = parsePlaySpecParam(params.spec);
  const catalog = trpc.games.catalog.useQuery();
  const saveTableTab = trpc.games.saveTableTab.useMutation();
  const useMoves = trpc.games.useExtraMoves.useMutation({
    onSuccess: () => void catalog.refetch(),
  });
  const [glowTab, setGlowTab] = useState<"rules" | "play">("play");
  const [notice, setNotice] = useState<string | null>(null);

  const access = catalog.data?.access;
  const canPlay = Boolean(access?.canPlay);
  const extraMoves = access?.extraMoves ?? 0;
  const glowId = specParam ?? PULSE_ORBS_SPEC.id;
  const playQuery = trpc.games.play.useQuery({ gameId: glowId }, { enabled: canPlay && game === "glow" });

  useEffect(() => {
    if (game && canPlay) saveTableTab.mutate({ selectedTab: game });
  }, [canPlay, game]);

  const title = useMemo(() => {
    if (!game) return "UR Games";
    if (game === "glow") return playQuery.data?.spec.title ?? "UR Glow";
    return TABLE_GAME_TITLES[game];
  }, [game, playQuery.data?.spec.title]);

  if (!game) return <Redirect href={GAMES_LIST_PATH} />;

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <ScreenContainer className="bg-background">
        <PlatformSectionGate sectionId="games">
          <View style={styles.shell}>
            <View style={styles.topBar}>
              <AppPressable
                onPress={() => router.push(GAMES_LIST_PATH as Href)}
                style={[styles.backBtn, { backgroundColor: colors.primary, borderColor: colors.gold }]}
              >
                <Text pointerEvents="none" style={styles.backText}>
                  Back to games
                </Text>
              </AppPressable>
              <Text style={[styles.title, { color: colors.gold }]}>{title}</Text>
            </View>
            {notice ? <Text style={[styles.notice, { color: colors.foreground }]}>{notice}</Text> : null}
            {catalog.isLoading ? <ActivityIndicator color={colors.primary} /> : null}
            {!catalog.isLoading && !canPlay ? (
              <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Text style={{ color: colors.foreground }}>{GAMES_NO_ACCESS_COPY}</Text>
              </View>
            ) : null}

            {canPlay && isTableGameId(game) ? (
              <ScrollView contentContainerStyle={styles.playScroll} style={styles.playArea}>
                <TableGamePanel gameId={game} fullPlay />
              </ScrollView>
            ) : null}

            {canPlay && game === "glow" ? (
              <ScrollView contentContainerStyle={styles.playScroll} style={styles.playArea}>
                <View style={styles.tabRow}>
                  <AppPressable
                    onPress={() => setGlowTab("rules")}
                    style={[styles.backBtn, { backgroundColor: colors.primary, borderColor: colors.gold }]}
                  >
                    <Text pointerEvents="none" style={styles.backText}>
                      Rules
                    </Text>
                  </AppPressable>
                  <AppPressable
                    onPress={() => setGlowTab("play")}
                    style={[styles.backBtn, { backgroundColor: colors.primary, borderColor: colors.gold }]}
                  >
                    <Text pointerEvents="none" style={styles.backText}>
                      Play
                    </Text>
                  </AppPressable>
                </View>
                {glowTab === "rules" ? (
                  <View style={[styles.card, { backgroundColor: UR_TABLE_LOOK.indigoDeep, borderColor: colors.gold }]}>
                    <Text style={[styles.title, { color: colors.gold }]}>UR Glow rules</Text>
                    {GLOW_RULES.map((line) => (
                      <Text key={line} style={{ color: UR_TABLE_LOOK.cream, lineHeight: 19 }}>
                        {line}
                      </Text>
                    ))}
                  </View>
                ) : playQuery.isLoading ? (
                  <ActivityIndicator color={colors.gold} />
                ) : (
                  <Match3Board
                    fullPlay
                    spec={playQuery.data?.spec ?? PULSE_ORBS_SPEC}
                    extraMovesReady={extraMoves}
                    onNeedExtraMoves={() => setNotice(GAMES_INGAME_BUY_COPY)}
                    onUseExtraMoves={async () => {
                      const result = await useMoves.mutateAsync();
                      return result.added;
                    }}
                  />
                )}
              </ScrollView>
            ) : null}
          </View>
        </PlatformSectionGate>
      </ScreenContainer>
    </>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1, gap: 8 },
  topBar: { paddingHorizontal: 12, paddingTop: 8, gap: 8 },
  backBtn: { alignSelf: "flex-start", borderRadius: 12, borderWidth: 1, paddingVertical: 10, paddingHorizontal: 12 },
  backText: { color: "#fff", fontWeight: "800" },
  title: { fontSize: 20, fontWeight: "800" },
  notice: { paddingHorizontal: 12, fontSize: 13 },
  playArea: { flex: 1 },
  playScroll: { paddingBottom: 24, gap: 10, flexGrow: 1 },
  tabRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 8 },
  card: { marginHorizontal: 8, borderRadius: 16, borderWidth: 1, padding: 14, gap: 8 },
});
