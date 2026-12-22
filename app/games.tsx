import { useMemo, useState } from "react";
import { ScrollView, View, Text, TextInput, StyleSheet, ActivityIndicator } from "react-native";
import { Stack, useRouter } from "expo-router";
import { ScreenContainer } from "@/components/screen-container";
import { TabScreenHeader } from "@/components/tab-screen-header";
import { PlatformSectionGate } from "@/components/platform-section-gate";
import { AppPressable } from "@/components/app-pressable";
import { Match3Board } from "@/components/match3-board";
import { BillingStatePicker } from "@/components/billing-state-picker";
import { NoRefundPurchaseAck } from "@/components/no-refund-purchase-ack";
import { useColors } from "@/hooks/use-colors";
import { usePlatformOwner } from "@/lib/use-platform-owner";
import { trpc } from "@/lib/trpc";
import {
  GAMES_ACCESS_COPY,
  GAMES_DOWNLOAD_COPY,
  GAMES_INGAME_BUY_COPY,
  GAMES_MEMBER_BUILD_COPY,
  GAMES_NO_ACCESS_COPY,
  GAMES_PAGE_SUBTITLE,
  GAMES_PAGE_TITLE,
  GAMES_WEEKLY_COPY,
  SITE_REQUEST_COPY,
} from "@/lib/games-copy";
import { GAME_IDEA_MAX, PULSE_ORBS_SPEC, type PlayableGameSpec } from "@/lib/match3-game-spec";
import { extraMovesLabel } from "@/lib/games-pricing";
import { downloadGamePackToPhone } from "@/lib/game-pack-download";
import { listDownloadedGamePacks } from "@/lib/game-pack-store";
import { getClientPlatform, openExternalCheckoutUrl } from "@/lib/web-checkout";
import { useBillingState } from "@/hooks/use-billing-state";
import type { UsStateCode } from "@/lib/us-state-taxes";
import { useEffect } from "react";
import { SiteConnectPanel } from "@/components/site-connect-panel";
import { TableGamePanel } from "@/components/table-game-panel";
import { GAMES_PAGE_TABS, TABLE_GAME_TITLES, type GamesPageTab } from "@/lib/table-games/ids";

export default function GamesScreen() {
  const colors = useColors();
  const router = useRouter();
  const { isPlatformOwner } = usePlatformOwner();
  const catalog = trpc.games.catalog.useQuery();
  const utils = trpc.useUtils();
  const [playing, setPlaying] = useState<PlayableGameSpec | null>(PULSE_ORBS_SPEC);
  const [idea, setIdea] = useState("");
  const [siteBrief, setSiteBrief] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [acceptedNoRefund, setAcceptedNoRefund] = useState(false);
  const [downloaded, setDownloaded] = useState<PlayableGameSpec[]>([]);
  const { stateCode: billingState, setStateCode: setBillingState } = useBillingState();
  const [pageTab, setPageTab] = useState<GamesPageTab>("glow");

  useEffect(() => {
    void listDownloadedGamePacks().then((packs) => setDownloaded(packs.map((p) => p.spec)));
  }, []);

  const access = catalog.data?.access;
  const canPlay = Boolean(access?.canPlay);
  const extraMoves = access?.extraMoves ?? 0;
  const tableSession = trpc.games.tableSession.useQuery(undefined, { enabled: canPlay });
  const saveTableTab = trpc.games.saveTableTab.useMutation();

  useEffect(() => {
    if (tableSession.data?.selectedTab) setPageTab(tableSession.data.selectedTab);
  }, [tableSession.data?.selectedTab]);

  const playQuery = trpc.games.play.useQuery(
    { gameId: playing?.id ?? PULSE_ORBS_SPEC.id },
    { enabled: Boolean(playing) && canPlay },
  );

  const buildPrivate = trpc.games.buildPrivate.useMutation({
    onSuccess: (spec) => {
      setPlaying(spec);
      setNotice("Your private game is ready. It is not on the public list.");
      void utils.games.catalog.invalidate();
    },
  });
  const mySites = trpc.games.myWebsiteRequests.useQuery();
  const requestSite = trpc.games.requestWebsite.useMutation({
    onSuccess: () => {
      setSiteBrief("");
      setNotice("Site draft is in TechBuilder. Connect GitHub and GitHub Pages here, then ask the owner when you want it public.");
      void utils.games.myWebsiteRequests.invalidate();
    },
  });
  const askPublish = trpc.games.askOwnerToPublishWebsite.useMutation({
    onSuccess: () => {
      setNotice("The owner will review this site before it goes public.");
      void utils.games.myWebsiteRequests.invalidate();
    },
  });
  const buyMoves = trpc.games.buyExtraMoves.useMutation({
    onSuccess: (data) => {
      if ("checkoutUrl" in data && data.checkoutUrl) {
        void openExternalCheckoutUrl(data.checkoutUrl);
        return;
      }
      setNotice("message" in data ? data.message : "Extra moves added.");
      void utils.games.catalog.invalidate();
    },
  });
  const useMoves = trpc.games.useExtraMoves.useMutation({
    onSuccess: () => void utils.games.catalog.invalidate(),
  });

  const games = catalog.data?.games ?? [PULSE_ORBS_SPEC];
  const drafts = catalog.data?.drafts ?? [];
  const stateCode = (billingState ?? "IN") as UsStateCode;

  const accessBlock = useMemo(() => {
    if (canPlay) return null;
    return (
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.body, { color: colors.foreground }]}>{GAMES_NO_ACCESS_COPY}</Text>
        <Text style={[styles.body, { color: colors.muted }]}>{GAMES_ACCESS_COPY}</Text>
        <AppPressable
          onPress={() => router.push("/(tabs)/ais")}
          style={[styles.btn, { backgroundColor: colors.primary }]}
        >
          <Text pointerEvents="none" style={styles.btnText}>
            Membership and text pass
          </Text>
        </AppPressable>
      </View>
    );
  }, [canPlay, colors, router]);

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <ScreenContainer className="bg-background">
        <PlatformSectionGate sectionId="games">
          <ScrollView contentContainerStyle={{ paddingBottom: 48, gap: 12 }}>
            <TabScreenHeader icon="🕹️" title={GAMES_PAGE_TITLE} subtitle={GAMES_PAGE_SUBTITLE} />
            <Text style={[styles.copy, { color: colors.muted }]}>{GAMES_WEEKLY_COPY}</Text>
            {notice ? (
              <Text style={[styles.copy, { color: colors.foreground }]}>{notice}</Text>
            ) : null}
            {catalog.isLoading ? <ActivityIndicator color={colors.primary} /> : null}
            {accessBlock}

            {canPlay ? (
              <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Text style={[styles.h, { color: colors.foreground }]}>Game tabs</Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {GAMES_PAGE_TABS.map((tab) => {
                    const label = tab === "glow" ? "UR Glow" : TABLE_GAME_TITLES[tab];
                    const on = pageTab === tab;
                    return (
                      <AppPressable
                        key={tab}
                        onPress={() => {
                          setPageTab(tab);
                          saveTableTab.mutate({ selectedTab: tab });
                        }}
                        style={[
                          styles.btn,
                          { backgroundColor: on ? colors.primary : colors.surface, borderWidth: 1, borderColor: colors.gold },
                        ]}
                      >
                        <Text pointerEvents="none" style={[styles.btnText, { color: on ? "#fff" : colors.foreground }]}>
                          {label}
                        </Text>
                      </AppPressable>
                    );
                  })}
                </View>
              </View>
            ) : null}

            {canPlay && pageTab !== "glow" ? <TableGamePanel gameId={pageTab} /> : null}

            {pageTab === "glow" ? (
            <>
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.h, { color: colors.foreground }]}>Public games</Text>
              {games.map((game) => (
                <AppPressable
                  key={game.id}
                  onPress={() => setPlaying(game)}
                  style={[styles.gameRow, { borderColor: colors.border }]}
                >
                  <Text pointerEvents="none" style={{ color: colors.foreground, fontWeight: "800" }}>
                    {game.title}
                  </Text>
                  <Text pointerEvents="none" style={{ color: colors.muted, fontSize: 12 }}>
                    {game.description}
                  </Text>
                </AppPressable>
              ))}
            </View>

            {canPlay && playing ? (
              <Match3Board
                spec={playQuery.data?.spec ?? playing}
                extraMovesReady={extraMoves}
                onNeedExtraMoves={() => setNotice(GAMES_INGAME_BUY_COPY)}
                onUseExtraMoves={async () => {
                  const result = await useMoves.mutateAsync();
                  return result.added;
                }}
              />
            ) : null}

            {canPlay && playing ? (
              <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Text style={[styles.body, { color: colors.muted }]}>{GAMES_DOWNLOAD_COPY}</Text>
                <AppPressable
                  onPress={async () => {
                    const result = await downloadGamePackToPhone(playing);
                    setNotice(result.detail);
                    const packs = await listDownloadedGamePacks();
                    setDownloaded(packs.map((p) => p.spec));
                  }}
                  style={[styles.btn, { backgroundColor: colors.primary }]}
                >
                  <Text pointerEvents="none" style={styles.btnText}>
                    Download to this phone
                  </Text>
                </AppPressable>
              </View>
            ) : null}

            {downloaded.length ? (
              <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Text style={[styles.h, { color: colors.foreground }]}>On this phone</Text>
                {downloaded.map((game) => (
                  <AppPressable key={`dl-${game.id}`} onPress={() => setPlaying(game)}>
                    <Text pointerEvents="none" style={{ color: colors.foreground, fontWeight: "700" }}>
                      {game.title}
                    </Text>
                  </AppPressable>
                ))}
              </View>
            ) : null}

            {canPlay ? (
              <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Text style={[styles.h, { color: colors.foreground }]}>Build your own</Text>
                <Text style={[styles.body, { color: colors.muted }]}>{GAMES_MEMBER_BUILD_COPY}</Text>
                <TextInput
                  value={idea}
                  onChangeText={setIdea}
                  maxLength={GAME_IDEA_MAX}
                  placeholder="A UR language match for short lessons"
                  placeholderTextColor={colors.muted}
                  style={[styles.input, { color: colors.foreground, borderColor: colors.border }]}
                />
                <AppPressable
                  onPress={() => idea.trim().length >= 8 && buildPrivate.mutate({ idea: idea.trim() })}
                  style={[styles.btn, { backgroundColor: colors.primary }]}
                >
                  <Text pointerEvents="none" style={styles.btnText}>
                    {buildPrivate.isPending ? "Building…" : "Build a private game"}
                  </Text>
                </AppPressable>
                {drafts.map((game) => (
                  <AppPressable key={game.id} onPress={() => setPlaying(game)}>
                    <Text pointerEvents="none" style={{ color: colors.foreground }}>
                      {game.title} (private)
                    </Text>
                  </AppPressable>
                ))}
              </View>
            ) : null}

            {canPlay ? (
              <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Text style={[styles.h, { color: colors.foreground }]}>{extraMovesLabel()}</Text>
                <Text style={[styles.body, { color: colors.muted }]}>{GAMES_INGAME_BUY_COPY}</Text>
                <BillingStatePicker value={billingState} onChange={setBillingState} />
                <NoRefundPurchaseAck
                  checked={acceptedNoRefund}
                  onToggle={() => setAcceptedNoRefund((v) => !v)}
                />
                <AppPressable
                  onPress={() => {
                    if (!acceptedNoRefund) return;
                    buyMoves.mutate({
                      stateCode,
                      clientPlatform: getClientPlatform(),
                      acceptedNoRefund: true,
                    });
                  }}
                  style={[styles.btn, { backgroundColor: colors.primary, opacity: acceptedNoRefund ? 1 : 0.5 }]}
                >
                  <Text pointerEvents="none" style={styles.btnText}>
                    Buy extra moves
                  </Text>
                </AppPressable>
              </View>
            ) : null}
            </>
            ) : null}

            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.h, { color: colors.foreground }]}>Ask for a website</Text>
              <Text style={[styles.body, { color: colors.muted }]}>{SITE_REQUEST_COPY}</Text>
              <TextInput
                value={siteBrief}
                onChangeText={setSiteBrief}
                maxLength={400}
                placeholder="A bakery site with hours and a photo of the store"
                placeholderTextColor={colors.muted}
                style={[styles.input, { color: colors.foreground, borderColor: colors.border }]}
              />
              <AppPressable
                onPress={() => siteBrief.trim().length >= 12 && requestSite.mutate({ brief: siteBrief.trim() })}
                style={[styles.btn, { backgroundColor: colors.primary }]}
              >
                <Text pointerEvents="none" style={styles.btnText}>
                  {requestSite.isPending ? "Starting draft…" : "Ask TechBuilder"}
                </Text>
              </AppPressable>
              {(mySites.data ?? []).length ? (
                <SiteConnectPanel
                  returnTo="/games"
                  autoHint="When this site needs GitHub or a host, connect them here. GitHub will open its own sign-in. Your UR login does not sign you into GitHub."
                />
              ) : null}
              {(mySites.data ?? []).map((row) => (
                <View key={row.id} style={{ gap: 6 }}>
                  <Text style={{ color: colors.foreground }}>
                    {row.status}: {row.brief}
                    {row.publicUrl ? ` · ${row.publicUrl}` : ""}
                  </Text>
                  {row.status === "draft" ? (
                    <AppPressable
                      onPress={() => askPublish.mutate({ requestId: row.id })}
                      style={[styles.btn, { backgroundColor: colors.primary }]}
                    >
                      <Text pointerEvents="none" style={styles.btnText}>
                        Ask owner to publish
                      </Text>
                    </AppPressable>
                  ) : null}
                </View>
              ))}
            </View>

            {isPlatformOwner ? (
              <AppPressable onPress={() => router.push("/owner-ops")} style={[styles.btn, { backgroundColor: colors.primary, marginHorizontal: 16 }]}>
                <Text pointerEvents="none" style={styles.btnText}>
                  Administration — UR Games
                </Text>
              </AppPressable>
            ) : null}
          </ScrollView>
        </PlatformSectionGate>
      </ScreenContainer>
    </>
  );
}

const styles = StyleSheet.create({
  copy: { paddingHorizontal: 16, fontSize: 13, lineHeight: 19 },
  card: { marginHorizontal: 16, borderRadius: 16, borderWidth: 1, padding: 14, gap: 8 },
  h: { fontSize: 16, fontWeight: "800" },
  body: { fontSize: 13, lineHeight: 19 },
  gameRow: { borderWidth: 1, borderRadius: 12, padding: 10, gap: 4 },
  btn: { borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, alignItems: "center" },
  btnText: { color: "#fff", fontWeight: "800" },
  input: { borderWidth: 1, borderRadius: 12, padding: 10, minHeight: 48 },
});
