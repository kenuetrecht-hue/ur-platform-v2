import { useState } from "react";
import { View, Text, TextInput, StyleSheet } from "react-native";
import { useRouter } from "expo-router";
import { useColors } from "@/hooks/use-colors";
import { AppPressable } from "@/components/app-pressable";
import { trpc } from "@/lib/trpc";
import { GAME_IDEA_MAX } from "@/lib/match3-game-spec";
import { Match3Board } from "@/components/match3-board";
import { PULSE_ORBS_SPEC } from "@/lib/match3-game-spec";

/** Owner-only GameForge controls. Staff and members never see this panel. */
export function OwnerGamesBoardPanel() {
  const colors = useColors();
  const router = useRouter();
  const utils = trpc.useUtils();
  const control = trpc.games.buildControl.useQuery();
  const weekly = trpc.games.catalog.useQuery();
  const sites = trpc.games.listWebsiteRequests.useQuery();
  const [idea, setIdea] = useState("");
  const [showTrial, setShowTrial] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = () => {
    void utils.games.buildControl.invalidate();
    void utils.games.catalog.invalidate();
    void utils.games.listWebsiteRequests.invalidate();
  };

  const setEnabled = trpc.games.setBuildingEnabled.useMutation({
    onSuccess: (data) => {
      setNotice(data.message);
      refresh();
    },
  });
  const approve = trpc.games.approveNextGame.useMutation({
    onSuccess: (data) => {
      setNotice(data.message);
      refresh();
    },
  });
  const queue = trpc.games.queueGameIdea.useMutation({
    onSuccess: () => {
      setIdea("");
      setNotice("Saved in Waiting. It will not build until you approve the next game.");
      refresh();
    },
  });
  const dismiss = trpc.games.dismissWaitingIdea.useMutation({ onSuccess: refresh });
  const buildWeek = trpc.games.buildThisWeek.useMutation({
    onSuccess: (data) => {
      setNotice(data.message ?? (data.queued ? "Waiting for your okay." : "Review the new spec, then publish if you like it."));
      refresh();
    },
  });
  const publishWeek = trpc.games.publishThisWeek.useMutation({
    onSuccess: (spec) => {
      setNotice(`Published ${spec.title}.`);
      refresh();
    },
  });
  const reviewSite = trpc.games.reviewWebsiteRequest.useMutation({ onSuccess: refresh });
  const shop = trpc.games.tableAvatarShop.useQuery();
  const generateAvatars = trpc.games.generateTableAvatars.useMutation({
    onSuccess: (data) => {
      setNotice(data?.message ?? "A new table avatar set is in the shop.");
      void utils.games.tableAvatarShop.invalidate();
    },
    onError: (error) => setNotice(error.message),
  });

  const data = control.data;
  const waiting = data?.waiting ?? [];
  const reviewSpec = weekly.data?.weekly?.spec ?? null;

  return (
    <View style={[styles.wrap, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text style={[styles.title, { color: colors.gold }]}>UR Games — owner control</Text>
      <Text style={[styles.body, { color: colors.muted }]}>
        {data?.trialNote ?? "UR Glow is the one trial. Nothing else builds until you say yes."}
      </Text>
      {notice ? <Text style={[styles.body, { color: colors.foreground }]}>{notice}</Text> : null}

      <View style={styles.row}>
        <AppPressable
          onPress={() => setShowTrial((v) => !v)}
          style={[styles.btn, { backgroundColor: colors.primary }]}
        >
          <Text pointerEvents="none" style={styles.btnText}>
            {showTrial ? "Hide trial" : "Try the trial"}
          </Text>
        </AppPressable>
        <AppPressable
          onPress={() => router.push("/games")}
          style={[styles.btn, { borderWidth: 1, borderColor: colors.border }]}
        >
          <Text pointerEvents="none" style={{ color: colors.foreground, fontWeight: "800" }}>
            Open Games
          </Text>
        </AppPressable>
      </View>

      {showTrial ? <Match3Board spec={data?.trial ?? PULSE_ORBS_SPEC} /> : null}

      <Text style={[styles.sub, { color: colors.foreground }]}>Table shop avatars</Text>
      <Text style={[styles.body, { color: colors.muted }]}>
        Only you can generate or rotate these. Paint draws original UR portraits. Players buy them for{" "}
        {shop.data?.priceLabel ?? "$1.00"} on the website. Free photos and free UR marks stay free.
      </Text>
      <AppPressable
        onPress={() => generateAvatars.mutate()}
        style={[styles.btn, { backgroundColor: colors.primary }]}
      >
        <Text pointerEvents="none" style={styles.btnText}>
          {generateAvatars.isPending ? "Drawing avatars…" : shop.data?.shop.length ? "Rotate shop avatars" : "Generate shop avatars"}
        </Text>
      </AppPressable>
      {(shop.data?.shop ?? []).map((avatar) => (
        <Text key={avatar.id} style={[styles.body, { color: colors.foreground }]}>
          {avatar.name}
        </Text>
      ))}

      <Text style={[styles.sub, { color: colors.foreground }]}>
        Building is {data?.buildingEnabled ? "on" : "off"}
        {data?.approvedNext ? " · next game approved" : " · waiting for your okay"}
      </Text>
      <View style={styles.row}>
        <AppPressable
          onPress={() => setEnabled.mutate({ enabled: !data?.buildingEnabled })}
          style={[styles.btn, { backgroundColor: data?.buildingEnabled ? "#b45309" : "#15803d" }]}
        >
          <Text pointerEvents="none" style={styles.btnText}>
            {data?.buildingEnabled ? "Turn building off" : "Turn building on"}
          </Text>
        </AppPressable>
        <AppPressable
          onPress={() => approve.mutate()}
          disabled={!data?.buildingEnabled}
          style={[styles.btn, { backgroundColor: colors.primary, opacity: data?.buildingEnabled ? 1 : 0.5 }]}
        >
          <Text pointerEvents="none" style={styles.btnText}>
            Approve next game
          </Text>
        </AppPressable>
      </View>

      <TextInput
        value={idea}
        onChangeText={setIdea}
        maxLength={GAME_IDEA_MAX}
        placeholder="UR idea for the next public game (learn, language, music…)"
        placeholderTextColor={colors.muted}
        style={[styles.input, { color: colors.foreground, borderColor: colors.border }]}
      />
      <View style={styles.row}>
        <AppPressable
          onPress={() => idea.trim().length >= 8 && queue.mutate({ idea: idea.trim() })}
          style={[styles.btn, { borderWidth: 1, borderColor: colors.border }]}
        >
          <Text pointerEvents="none" style={{ color: colors.foreground, fontWeight: "800" }}>
            Put in waiting
          </Text>
        </AppPressable>
        <AppPressable
          onPress={() => idea.trim().length >= 8 && buildWeek.mutate({ idea: idea.trim() })}
          style={[styles.btn, { backgroundColor: colors.primary }]}
        >
          <Text pointerEvents="none" style={styles.btnText}>
            Build this week
          </Text>
        </AppPressable>
      </View>

      <Text style={[styles.sub, { color: colors.foreground }]}>Waiting ({waiting.length})</Text>
      {waiting.length === 0 ? (
        <Text style={[styles.body, { color: colors.muted }]}>Nothing waiting.</Text>
      ) : (
        waiting.map((row) => (
          <View key={row.id} style={styles.waitRow}>
            <Text style={{ color: colors.foreground, flex: 1 }}>{row.idea}</Text>
            <AppPressable onPress={() => dismiss.mutate({ id: row.id })}>
              <Text pointerEvents="none" style={{ color: colors.muted, fontWeight: "700" }}>
                Remove
              </Text>
            </AppPressable>
          </View>
        ))
      )}

      {reviewSpec ? (
        <View style={{ gap: 8, marginTop: 8 }}>
          <Text style={[styles.sub, { color: colors.foreground }]}>This week’s review: {reviewSpec.title}</Text>
          <Text style={[styles.body, { color: colors.muted }]}>{reviewSpec.description}</Text>
          <Match3Board spec={reviewSpec} />
          <AppPressable
            onPress={() => publishWeek.mutate()}
            style={[styles.btn, { backgroundColor: "#15803d" }]}
          >
            <Text pointerEvents="none" style={styles.btnText}>
              Publish this week
            </Text>
          </AppPressable>
        </View>
      ) : null}

      <Text style={[styles.sub, { color: colors.foreground }]}>Website drafts waiting</Text>
      {(sites.data ?? []).length === 0 ? (
        <Text style={[styles.body, { color: colors.muted }]}>No site requests.</Text>
      ) : (
        (sites.data ?? []).map((row) => (
          <View key={row.id} style={styles.waitRow}>
            <Text style={{ color: colors.foreground, flex: 1 }}>
              {row.status}: {row.brief}
            </Text>
            {row.status === "awaiting_owner" ? (
              <>
                <AppPressable onPress={() => reviewSite.mutate({ requestId: row.id, approve: true })}>
                  <Text pointerEvents="none" style={{ color: colors.primary, fontWeight: "800" }}>
                    Approve
                  </Text>
                </AppPressable>
                <AppPressable onPress={() => reviewSite.mutate({ requestId: row.id, approve: false })}>
                  <Text pointerEvents="none" style={{ color: colors.muted, fontWeight: "800" }}>
                    Reject
                  </Text>
                </AppPressable>
              </>
            ) : null}
          </View>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { margin: 12, borderRadius: 16, borderWidth: 1, padding: 14, gap: 10 },
  title: { fontSize: 18, fontWeight: "800" },
  sub: { fontSize: 14, fontWeight: "800", marginTop: 4 },
  body: { fontSize: 13, lineHeight: 19 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  btn: { borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12 },
  btnText: { color: "#fff", fontWeight: "800" },
  input: { borderWidth: 1, borderRadius: 12, padding: 10, minHeight: 48 },
  waitRow: { flexDirection: "row", alignItems: "center", gap: 8 },
});
