import { Component, useCallback, useEffect, useState, type ReactNode } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Platform,
} from "react-native";
import { useColors } from "@/hooks/use-colors";
import { AppPressable } from "@/components/app-pressable";
import { trpc } from "@/lib/trpc";
import { CreatorAIInterface } from "@/components/creator-ai-interface";
import { LanguageAIInterface } from "@/components/language-ai-interface";
import { OWNER_OPS_AI_IDS } from "@/lib/owner-platform-ops-catalog";
import { usePlatformOwner } from "@/lib/use-platform-owner";
import { AI_CHAT_OWNER_HISTORY_TURNS, AI_CHAT_OWNER_MESSAGE_MAX } from "@/lib/ai-chat-limits";
import { useRouter } from "expo-router";
import { TechBuilderSandboxPanel } from "@/components/tech-builder-sandbox-panel";
import { TechBuilderLearnPanel } from "@/components/tech-builder-learn-panel";
import { GameForgeSandboxPanel } from "@/components/game-forge-sandbox-panel";
import { GameForgeLearnPanel } from "@/components/game-forge-learn-panel";
import { isForgeSpecialist, forgeLearnLabel, isChainSmith, isLogoBrand } from "@/lib/forge-specialists";
import { TEACHING_CHAIN_STARTER_FILE } from "@/lib/teaching-blockchain-starter";

import { AiLiveSessionsPanel } from "@/components/ai-live-sessions-panel";
import { AiSpecialistPricingPanel } from "@/components/ai-specialist-pricing-panel";
import { useOverlapInsets } from "@/hooks/use-overlap-insets";
import { LAYOUT_OVERLAP } from "@/lib/layout-overlap";
import { ChatSideComposer, chatRailButtonStyle } from "@/components/chat-side-composer";
import { ComposerDock } from "@/components/composer-dock";
import { ChatComposerInput } from "@/components/chat-composer-input";
import { CHAT_COMPOSER_INPUT, CHAT_COMPOSER_SEND } from "@/lib/chat-composer-layout";
import { newestConversationFirst } from "@/lib/chat-newest-first";

import { SpecialistJobToolsPanel } from "@/components/specialist-job-tools-panel";
import { hasSpecialistJobTools } from "@/lib/specialist-job-tools";
import { LETTERING_ON_COLOR } from "@/lib/gold-lettering";
import { VoicePromptMicButton } from "@/components/voice-prompt-mic-button";
import { MarkdownMessage, SpokenReplyText } from "@/components/markdown-message";
import { AiChatMessageMedia } from "@/components/ai-chat-message-media";
import { ChatAttachButtons, ChatPendingAttachments } from "@/components/chat-attachment-bar";
import {
  chatAttachmentCaption,
  chatAttachmentPayload,
  type PickedChatAttachment,
} from "@/lib/chat-attachment-picker";
import type { ChatMessageAttachmentPreview } from "@/lib/chat-attachment-types";
import { CHAT_PHOTO_LOOK_MESSAGE, CHAT_PHOTO_SIGN_IN_MESSAGE, plainChatError } from "@/lib/chat-photo-send";
import { refreshChatAccessToken } from "@/lib/refresh-chat-session";
import { speakText } from "@/lib/azure-tts-service";
import { TabPageScroll } from "@/components/tab-page-scroll";

type SurfaceMode = "chat" | "learn" | "build" | "live" | "pricing" | "tools";

/** A broken tab stays inside UR and offers Chat, instead of a blank page. */
class SurfaceErrorBoundary extends Component<
  { children: ReactNode; onBack: () => void },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <View style={{ padding: 20, gap: 12 }}>
        <Text style={{ color: LETTERING_ON_COLOR, fontWeight: "800", fontSize: 16 }}>
          This tab could not open.
        </Text>
        <Text style={{ color: LETTERING_ON_COLOR, fontSize: 14, lineHeight: 20 }}>
          You are still in UR. Go back to Chat.
        </Text>
        <AppPressable
          testID="surface-back-to-chat"
          onPress={() => {
            this.setState({ failed: false });
            this.props.onBack();
          }}
          style={{ backgroundColor: "#4F46E5", borderRadius: 12, padding: 14, alignItems: "center" }}
        >
          <Text pointerEvents="none" style={{ color: "#fff", fontWeight: "800" }}>
            Back to Chat
          </Text>
        </AppPressable>
      </View>
    );
  }
}
type LearnLevel = "beginner" | "intermediate" | "advanced";
type LearnMode = "lesson" | "practice" | "certification" | "on_the_job";

type ChatMessage = {
  role: "user" | "ai";
  text: string;
  attachments?: ChatMessageAttachmentPreview[];
};

export type AiCreatorPanelProps = {
  creatorId: string;
  creatorName: string;
  creatorAvatar?: string;
  welcomeMessage?: string;
  initialPrompt?: string;
  /** Hide duplicate chat header when parent screen shows specialist info. */
  hideChatHeader?: boolean;
  /** Reserve the phone tab bar under the composer. Off on the standalone chat page. */
  embedded?: boolean;
  /** Open pricing tab (e.g. web checkout handoff ?subscribe=1). */
  initialSurface?: SurfaceMode;
  /** Keyboard overlap — parent tab chrome above this panel. */
  overlapHeaderHeight?: number;
  /** Grow with the page scroll so text and talk sit below the chat, not clipped. */
  pageScroll?: boolean;
  /** Conversation scrolls as its own page instead of inside a short box. */
  scrollAsPage?: boolean;
};

const LEARN_LEVELS: LearnLevel[] = ["beginner", "intermediate", "advanced"];
const LEARN_MODES: { id: LearnMode; label: string; emoji: string }[] = [
  { id: "lesson", label: "Lesson", emoji: "📖" },
  { id: "practice", label: "Practice", emoji: "✏️" },
  { id: "certification", label: "Cert prep", emoji: "🎓" },
  { id: "on_the_job", label: "On the job", emoji: "🔧" },
];

export function AiCreatorPanel({
  creatorId,
  creatorName,
  creatorAvatar = "✨",
  welcomeMessage,
  initialPrompt,
  hideChatHeader = false,
  embedded,
  initialSurface,
  overlapHeaderHeight,
  pageScroll = false,
  scrollAsPage = false,
}: AiCreatorPanelProps) {
  const colors = useColors();
  const router = useRouter();
  const [surface, setSurface] = useState<SurfaceMode>(initialSurface ?? "chat");
  const [sandboxSeed, setSandboxSeed] = useState<{ path: string; content: string } | null>(null);

  const isOwnerOps = OWNER_OPS_AI_IDS.includes(creatorId);

  const liveEnabled = trpc.aiLiveSessions.isLiveEnabled.useQuery(
    { creatorAiId: creatorId },
    { enabled: creatorId !== "linguamate" && !isOwnerOps },
  );
  const upcomingLive = trpc.aiLiveSessions.listUpcoming.useQuery(
    { creatorAiId: creatorId },
    { enabled: creatorId !== "linguamate" && !isOwnerOps },
  );

  useEffect(() => {
    if (initialSurface) setSurface(initialSurface);
  }, [initialSurface, creatorId]);

  if (isOwnerOps) {
    return (
      <View style={[styles.root, styles.opsBlocked, { borderColor: colors.border, backgroundColor: colors.surface }]}>
        <Text style={{ fontSize: 28, textAlign: "center" }}>🔐</Text>
        <Text style={{ color: colors.foreground, fontWeight: "800", fontSize: 16, textAlign: "center" }}>
          Administration-only AI
        </Text>
        <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 20, textAlign: "center" }}>
          Doctor AI, Administration AI, Security AI, and Business Steward AI are private to the Administration Dashboard.
          They are not available in the public AI Specialists tab.
        </Text>
        <Pressable
          onPress={() => router.push("/(tabs)/admin")}
          style={{ backgroundColor: colors.primary, borderRadius: 10, padding: 14, alignItems: "center" }}
        >
          <Text style={{ color: "#fff", fontWeight: "700" }}>Open Administration Dashboard</Text>
        </Pressable>
      </View>
    );
  }

  if (creatorId === "linguamate") {
    return (
      <View style={[styles.root, pageScroll ? styles.rootPage : null]}>
        <SurfaceToggle
          surface={surface}
          onChange={setSurface}
          colors={colors}
          learnLabel="Learn languages"
          showBuild={false}
          showLive={false}
          chatOnlyWithPricing
        />
        {surface === "pricing" ? (
          <TabPageScroll>
            <AiSpecialistPricingPanel
              creatorId="linguamate"
              creatorName="LinguaMate"
              creatorAvatar="🌍"
            />
          </TabPageScroll>
        ) : (
          <LanguageAIInterface pageScroll={pageScroll} scrollAsPage={scrollAsPage} reserveTabBar={embedded ?? hideChatHeader} />
        )}
      </View>
    );
  }

  const isForge = isForgeSpecialist(creatorId);
  const isTechBuilder = creatorId === "ai-coder-001";
  const isGameForge = creatorId === "ai-game-dev-001";
  const chainSmith = isChainSmith(creatorId);
  const logoBrand = isLogoBrand(creatorId);

  const showLiveTab =
    !isOwnerOps &&
    (liveEnabled.data?.enabled === true || (upcomingLive.data?.length ?? 0) > 0);

  return (
    <View style={[styles.root, pageScroll ? styles.rootPage : null]}>
      {!isOwnerOps ? (
        <SurfaceToggle
          surface={surface}
          onChange={setSurface}
          colors={colors}
          learnLabel={isForge ? forgeLearnLabel(creatorId) : "Learn the trade"}
          showBuild={isForge}
          showLive={showLiveTab}
          showTools={hasSpecialistJobTools(creatorId)}
        />
      ) : null}
      <SurfaceErrorBoundary key={surface} onBack={() => setSurface("chat")}>
      {surface === "tools" && hasSpecialistJobTools(creatorId) ? (
        <TabPageScroll>
          <SpecialistJobToolsPanel creatorId={creatorId} creatorName={creatorName} />
        </TabPageScroll>
      ) : surface === "pricing" ? (
        <TabPageScroll>
          <AiSpecialistPricingPanel
            creatorId={creatorId}
            creatorName={creatorName}
            creatorAvatar={creatorAvatar}
          />
        </TabPageScroll>
      ) : surface === "live" && showLiveTab ? (
        <TabPageScroll>
          <AiLiveSessionsPanel creatorId={creatorId} creatorName={creatorName} />
        </TabPageScroll>
      ) : surface === "build" && (isTechBuilder || chainSmith || logoBrand) ? (
        <TechBuilderSandboxPanel
          initialFilePath={sandboxSeed?.path ?? (chainSmith ? TEACHING_CHAIN_STARTER_FILE.path : undefined)}
          initialFileContent={
            sandboxSeed?.content ?? (chainSmith ? TEACHING_CHAIN_STARTER_FILE.content : undefined)
          }
        />
      ) : surface === "build" && isGameForge ? (
        <GameForgeSandboxPanel
          initialFilePath={sandboxSeed?.path}
          initialFileContent={sandboxSeed?.content}
        />
      ) : surface === "chat" || isOwnerOps ? (
        <View style={[styles.chatSurface, pageScroll ? styles.chatSurfacePage : null]}>
        <CreatorAIInterface
          creatorId={creatorId}
          creatorName={creatorName}
          creatorAvatar={creatorAvatar}
          welcomeMessage={welcomeMessage}
          initialPrompt={initialPrompt}
          hideHeader={hideChatHeader}
          embedded={embedded ?? hideChatHeader}
          pageScroll={pageScroll}
          scrollAsPage={scrollAsPage}
          overlapHeaderHeight={overlapHeaderHeight}
        />
        </View>
      ) : isTechBuilder || chainSmith ? (
        <TechBuilderLearnPanel
          creatorId={creatorId}
          creatorName={creatorName}
          onTryInSandbox={(file) => {
            setSandboxSeed(file);
            setSurface("build");
          }}
        />
      ) : isGameForge ? (
        <GameForgeLearnPanel
          creatorId={creatorId}
          creatorName={creatorName}
          onTryInSandbox={(file) => {
            setSandboxSeed(file);
            setSurface("build");
          }}
        />
      ) : (
        <AiLearnSurface
          creatorId={creatorId}
          creatorName={creatorName}
          creatorAvatar={creatorAvatar}
          overlapOptions={{
            headerChromeHeight:
              (overlapHeaderHeight ?? LAYOUT_OVERLAP.AIS_TAB_CHROME_HEIGHT) + 48,
            reserveTabBar: true,
          }}
        />
      )}
      </SurfaceErrorBoundary>
    </View>
  );
}

function SurfaceToggle({
  surface,
  onChange,
  colors,
  learnLabel,
  showBuild = false,
  showLive = false,
  showTools = false,
  chatOnlyWithPricing = false,
}: {
  surface: SurfaceMode;
  onChange: (m: SurfaceMode) => void;
  colors: ReturnType<typeof useColors>;
  learnLabel: string;
  showBuild?: boolean;
  showLive?: boolean;
  showTools?: boolean;
  /** LinguaMate — chat + pricing only */
  chatOnlyWithPricing?: boolean;
}) {
  const tabs: { id: SurfaceMode; label: string }[] = [{ id: "chat", label: "💬 Chat" }];

  if (chatOnlyWithPricing) {
    tabs.push({ id: "pricing", label: "💳 Pricing" });
  } else {
    tabs.push({ id: "learn", label: `📚 ${learnLabel}` });
    if (showLive) tabs.push({ id: "live", label: "🎥 Live" });
    if (showBuild) tabs.push({ id: "build", label: "🏗️ Build" });
    if (showTools) tabs.push({ id: "tools", label: "🧰 Tools" });
    tabs.push({ id: "pricing", label: "💳 Pricing" });
  }

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.surfaceScroll}
      contentContainerStyle={styles.surfaceScrollContent}
      keyboardShouldPersistTaps="handled"
    >
      <View style={[styles.surfaceRow, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      {tabs.map((tab) => {
        const active = surface === tab.id;
        return (
          <AppPressable
            key={tab.id}
            onPress={() => onChange(tab.id)}
            hitSlop={6}
            style={({ pressed }) => [
              styles.surfaceTab,
              {
                backgroundColor: active ? colors.primary : "transparent",
                opacity: pressed ? 0.85 : 1,
              },
            ]}
          >
            <Text
              pointerEvents="none"
              style={{ color: active ? "#fff" : colors.foreground, fontWeight: "700", fontSize: 12 }}
              numberOfLines={1}
            >
              {tab.label}
            </Text>
          </AppPressable>
        );
      })}
      </View>
    </ScrollView>
  );
}

export function AiLearnSurface({
  creatorId,
  creatorName,
  creatorAvatar,
  overlapOptions,
}: {
  creatorId: string;
  creatorName: string;
  creatorAvatar: string;
  overlapOptions?: { reserveTabBar?: boolean; headerChromeHeight?: number };
}) {
  const colors = useColors();
  const { isPlatformOwner } = usePlatformOwner();
  const learnMessageMax = isPlatformOwner ? AI_CHAT_OWNER_MESSAGE_MAX : 4000;
  const learnHistoryTurns = isPlatformOwner ? AI_CHAT_OWNER_HISTORY_TURNS : 10;
  const overlap = useOverlapInsets({
    headerChromeHeight: overlapOptions?.headerChromeHeight ?? LAYOUT_OVERLAP.AIS_TAB_CHROME_HEIGHT,
    reserveTabBar: overlapOptions?.reserveTabBar ?? true,
  });
  const utils = trpc.useUtils();

  const [level, setLevel] = useState<LearnLevel>("beginner");
  const [learnMode, setLearnMode] = useState<LearnMode>("lesson");
  const [activeTopic, setActiveTopic] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState("");
  const [pendingAttachments, setPendingAttachments] = useState<PickedChatAttachment[]>([]);
  const [textFocusNonce, setTextFocusNonce] = useState(0);
  const [loading, setLoading] = useState(false);

  const curriculum = trpc.aiLearning.getCurriculum.useQuery({ creatorId });
  const profile = trpc.aiLearning.getProfile.useQuery({ creatorId });
  const practiceQuestions = trpc.aiLearning.getPracticeQuestions.useQuery(
    { creatorId, count: 5 },
    { enabled: learnMode === "practice" },
  );
  const certPrep = trpc.aiLearning.getCertificationPrep.useQuery(
    { creatorId },
    { enabled: learnMode === "certification" },
  );

  const teach = trpc.aiLearning.teach.useMutation();
  const setLevelMutation = trpc.aiLearning.setLevel.useMutation({
    onSuccess: () => void utils.aiLearning.getProfile.invalidate({ creatorId }),
  });
  const completeTopic = trpc.aiLearning.completeTopic.useMutation({
    onSuccess: () => void utils.aiLearning.getProfile.invalidate({ creatorId }),
  });

  useEffect(() => {
    if (profile.data?.progress.level) {
      setLevel(profile.data.progress.level);
    }
  }, [profile.data?.progress.level]);

  useEffect(() => {
    const intro = `Welcome to **Learn mode** with ${creatorName} — an AI teacher, not a human professional. Pick a topic below or ask to start a ${level} ${learnMode.replace(/_/g, " ")} session. I'll teach you step-by-step for **entertainment and educational purposes only**. If you want professional advice, consult a qualified licensed expert.`;
    setMessages([{ role: "ai", text: intro }]);
    setActiveTopic(null);
  }, [creatorId, creatorName, level, learnMode]);

  const sendLearnMessage = useCallback(
    async (raw: string, options?: { speak?: boolean; withAttachments?: boolean }) => {
      const files = options?.withAttachments ? pendingAttachments : [];
      const text = raw.trim().slice(0, learnMessageMax);
      if ((!text && files.length === 0) || loading) return;
      const displayText = chatAttachmentCaption(files, text);
      const message = text || CHAT_PHOTO_LOOK_MESSAGE;

      if (files.length > 0) {
        const signedIn = await refreshChatAccessToken();
        if (!signedIn) {
          setInputText(raw.slice(0, learnMessageMax));
          setMessages((prev) => [...prev, { role: "ai", text: CHAT_PHOTO_SIGN_IN_MESSAGE }]);
          return;
        }
      }

      setLoading(true);
      if (files.length > 0) setPendingAttachments([]);
      setMessages((prev) => [
        ...prev,
        {
          role: "user",
          text: displayText,
          attachments: files.map((file) => ({
            mimeType: file.mimeType,
            previewUri: file.previewUri,
            fileName: file.fileName,
          })),
        },
      ]);
      setInputText("");

      const history = messages.slice(-learnHistoryTurns).map((m) => ({
        role: m.role === "ai" ? ("assistant" as const) : ("user" as const),
        content: m.text,
      }));

      try {
        const result = await teach.mutateAsync({
          creatorId,
          message,
          history,
          level,
          mode: learnMode,
          topic: activeTopic ?? undefined,
          attachments: files.length ? chatAttachmentPayload(files) : undefined,
        });
        setMessages((prev) => [...prev, { role: "ai", text: result.lesson }]);
        if (options?.speak && result.lesson.trim()) {
          const spoken = result.lesson.replace(/\s+/g, " ").trim().slice(0, 1200);
          try {
            await speakText(spoken);
          } catch {
            /* The lesson stays on screen if the speaker is busy. */
          }
        }
      } catch (error) {
        if (files.length > 0) setPendingAttachments(files);
        const msg = plainChatError(error, "Lesson unavailable. Try again.");
        setMessages((prev) => [...prev, { role: "ai", text: msg }]);
      } finally {
        setLoading(false);
      }
    },
    [activeTopic, creatorId, learnMode, level, loading, messages, pendingAttachments, teach, learnMessageMax, learnHistoryTurns],
  );

  const startModule = (title: string) => {
    setActiveTopic(title);
    void sendLearnMessage(`Start a ${level} ${learnMode} on: ${title}`);
  };

  const pct = profile.data?.percentComplete ?? 0;
  const selfPacedSteps = curriculum.data?.selfPacedPaths?.[level] ?? [];
  const modules = curriculum.data?.modules ?? [];

  return (
    <ScrollView
      {...(Platform.OS === "web" ? { className: "ur-page-scroll" } : null)}
      style={styles.learnRoot}
      contentContainerStyle={[styles.learnPage, { paddingBottom: 28 + overlap.scrollPaddingBottom }]}
      keyboardShouldPersistTaps="handled"
      nestedScrollEnabled
      showsVerticalScrollIndicator
      testID="learn-trade-scroll"
    >
        <View style={styles.learnChrome}>
        <View style={[styles.progressBar, { backgroundColor: colors.border }]}>
          <View style={[styles.progressFill, { width: `${pct}%`, backgroundColor: colors.primary }]} />
        </View>
        <Text style={{ color: colors.muted, fontSize: 11, paddingHorizontal: 12, paddingTop: 4 }} numberOfLines={2}>
          {pct}% · {profile.data?.modulesCompleted ?? 0}/{profile.data?.totalModules ?? "?"} modules
          {curriculum.data?.tagline ? ` · ${curriculum.data.tagline}` : ""}
        </Text>

        <View style={styles.chipWrap}>
          {LEARN_LEVELS.map((lv) => (
            <Pressable
              key={lv}
              onPress={() => {
                setLevel(lv);
                void setLevelMutation.mutateAsync({ creatorId, level: lv });
              }}
              style={[
                styles.chip,
                { backgroundColor: level === lv ? colors.primary : colors.surface, borderColor: colors.border },
              ]}
            >
              <Text style={{ color: level === lv ? "#fff" : colors.foreground, fontSize: 12, fontWeight: "600" }}>
                {lv}
              </Text>
            </Pressable>
          ))}
          {LEARN_MODES.map((m) => (
            <Pressable
              key={m.id}
              onPress={() => setLearnMode(m.id)}
              style={[
                styles.chip,
                { backgroundColor: learnMode === m.id ? colors.primary : colors.surface, borderColor: colors.border },
              ]}
            >
              <Text style={{ color: learnMode === m.id ? "#fff" : colors.foreground, fontSize: 12, fontWeight: "600" }}>
                {m.emoji} {m.label}
              </Text>
            </Pressable>
          ))}
        </View>

        {learnMode === "practice" && practiceQuestions.data?.questions.length ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.hScroll}
            contentContainerStyle={styles.moduleRow}
          >
            {practiceQuestions.data.questions.map((q) => (
              <Pressable
                key={q.id}
                onPress={() => void sendLearnMessage(q.question)}
                style={[styles.moduleCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
              >
                <Text style={{ color: colors.foreground, fontWeight: "600", fontSize: 11 }} numberOfLines={3}>
                  {q.topic}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : learnMode === "certification" && certPrep.data ? (
          <View style={{ paddingHorizontal: 12, paddingBottom: 6, gap: 4 }}>
            <Text style={{ color: colors.foreground, fontWeight: "700", fontSize: 12 }} numberOfLines={1}>
              {certPrep.data.title}
            </Text>
            <Pressable
              onPress={() =>
                void sendLearnMessage(`Start certification prep for: ${certPrep.data!.topics[0] ?? "fundamentals"}`)
              }
              style={[styles.chip, { alignSelf: "flex-start", backgroundColor: colors.primary, borderColor: colors.primary }]}
            >
              <Text style={{ color: "#fff", fontSize: 12, fontWeight: "600" }}>Start cert prep</Text>
            </Pressable>
          </View>
        ) : selfPacedSteps.length > 0 || modules.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.hScroll}
            contentContainerStyle={styles.moduleRow}
          >
            {selfPacedSteps.map((step) => (
              <Pressable
                key={`${step.order}-${step.title}`}
                onPress={() => {
                  setActiveTopic(step.moduleTitle);
                  void sendLearnMessage(
                    `Start self-paced step: "${step.title}" (${step.moduleTitle}). Guide me step by step.`,
                  );
                }}
                style={[styles.moduleCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
              >
                <Text style={{ color: colors.primary, fontSize: 10, fontWeight: "700" }}>
                  Step {step.order} · {step.estimatedMinutes}m
                </Text>
                <Text style={{ color: colors.foreground, fontWeight: "700", fontSize: 12 }} numberOfLines={2}>
                  {step.title}
                </Text>
              </Pressable>
            ))}
            {modules.map((mod) => {
              const done = profile.data?.progress.completedTopics.includes(mod.title);
              return (
                <Pressable
                  key={mod.id}
                  onPress={() => startModule(mod.title)}
                  style={[
                    styles.moduleCard,
                    {
                      backgroundColor: activeTopic === mod.title ? `${colors.primary}18` : colors.surface,
                      borderColor: done ? "#22c55e" : colors.border,
                    },
                  ]}
                >
                  <Text style={{ color: colors.foreground, fontWeight: "700", fontSize: 12 }} numberOfLines={2}>
                    {done ? "✓ " : ""}
                    {mod.title}
                  </Text>
                  <Text style={{ color: colors.muted, fontSize: 10, marginTop: 2 }} numberOfLines={2}>
                    {mod.description}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}
        </View>

      <View style={styles.learnMessages}>
        <View style={[styles.learnHeader, { backgroundColor: colors.primary }]}>
          <Text style={styles.learnHeaderAvatar}>{creatorAvatar}</Text>
          <Text style={styles.learnHeaderTitle} numberOfLines={1}>
            {creatorName} — Learn
          </Text>
        </View>
        {loading ? <ActivityIndicator color={colors.primary} /> : null}
        {newestConversationFirst(messages).map((msg, i) => (
          <View
            key={`${i}-${msg.role}`}
            style={[
              styles.bubble,
              msg.role === "user"
                ? { alignSelf: "flex-end", backgroundColor: colors.primary }
                : {
                    alignSelf: "flex-start",
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    borderWidth: 1,
                  },
            ]}
          >
            {msg.role === "ai" ? (
              <SpokenReplyText text={msg.text} color={colors.foreground} fontSize={14} />
            ) : (
              <MarkdownMessage text={msg.text} color="#fff" fontSize={14} />
            )}
            <AiChatMessageMedia attachments={msg.attachments} text={msg.text} />
          </View>
        ))}
      </View>

      {activeTopic ? (
        <Pressable
          onPress={() => void completeTopic.mutateAsync({ creatorId, topic: activeTopic, mode: learnMode })}
          style={[styles.completeBtn, { borderColor: "#22c55e" }]}
        >
          <Text style={{ color: "#22c55e", fontWeight: "700", fontSize: 12 }} numberOfLines={1}>
            Mark "{activeTopic}" complete
          </Text>
        </Pressable>
      ) : null}

      <ComposerDock pinned={false} paddingBottom={overlap.dockPaddingBottom}>
        <ChatPendingAttachments
          pending={pendingAttachments}
          onRemove={(index) => setPendingAttachments((prev) => prev.filter((_, idx) => idx !== index))}
        />
        <ChatSideComposer
          tools={
            <>
        <ChatAttachButtons
          disabled={loading}
          count={pendingAttachments.length}
          buttonStyle={chatRailButtonStyle}
          onPicked={(picked) =>
            setPendingAttachments((prev) => [...prev, ...picked].slice(0, 2))
          }
          onError={(message) => setMessages((prev) => [...prev, { role: "ai", text: message }])}
        />
        <AppPressable
          testID="ai-text-button"
          accessibilityLabel="Text"
          onPress={() => setTextFocusNonce((n) => n + 1)}
          hitSlop={8}
          style={{
            ...chatRailButtonStyle,
            borderColor: colors.border,
            backgroundColor: colors.surface,
          }}
        >
          <Text pointerEvents="none" style={{ color: colors.foreground, fontWeight: "800", fontSize: 13 }}>
            Text
          </Text>
        </AppPressable>
        <VoicePromptMicButton
          creatorId={creatorId}
          labeled
          fullWidth
          disabled={loading}
          onTranscript={(text) => {
            if (text) setInputText(text.slice(0, learnMessageMax));
          }}
          onSpokenQuestion={(question) => {
            setInputText("");
            void sendLearnMessage(question, { speak: true, withAttachments: true });
          }}
        />
            </>
          }
          send={
        <TouchableOpacity
          onPress={() => void sendLearnMessage(inputText, { withAttachments: true })}
          disabled={loading || (!inputText.trim() && pendingAttachments.length === 0)}
          style={[styles.sendBtn, { backgroundColor: loading || (!inputText.trim() && pendingAttachments.length === 0) ? colors.muted : colors.primary, alignSelf: "stretch", width: "100%" }]}
        >
          <Text style={{ color: "#fff", fontWeight: "700" }}>Send</Text>
        </TouchableOpacity>
          }
        >
        <ChatComposerInput
          value={inputText}
          onChangeText={setInputText}
          focusNonce={textFocusNonce}
          placeholder="Ask for a lesson, practice quiz, or certification topic…"
          placeholderTextColor={colors.muted}
          style={[styles.input, { color: colors.foreground, backgroundColor: colors.background, borderColor: colors.border }]}
          maxLength={learnMessageMax}
        />
        </ChatSideComposer>
      </ComposerDock>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, minHeight: 0, overflow: "hidden" },
  rootPage: { flex: 0, overflow: "visible", width: "100%" },
  chatSurface: { flex: 1, minHeight: 0, overflow: "hidden" },
  chatSurfacePage: { flex: 0, overflow: "visible", width: "100%" },
  opsBlocked: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 24,
    gap: 12,
    justifyContent: "center",
    alignItems: "stretch",
  },
  surfaceScroll: {
    flexGrow: 0,
    flexShrink: 0,
    marginHorizontal: 8,
    marginBottom: 4,
  },
  surfaceScrollContent: {
    flexGrow: 0,
  },
  surfaceRow: {
    flexDirection: "row",
    flexShrink: 0,
    borderRadius: 12,
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  surfaceTab: {
    flexShrink: 0,
    minWidth: 88,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 10,
    alignItems: "center",
  },
  learnRoot: { flex: 1, minHeight: 0 },
  learnPage: { flexGrow: 1, gap: 8 },
  learnChrome: { flexGrow: 0, flexShrink: 0 },
  hScroll: { flexGrow: 0, flexShrink: 0, maxHeight: 88 },
  progressBar: { height: 4, marginHorizontal: 12, borderRadius: 2, overflow: "hidden" },
  progressFill: { height: "100%" },
  chipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  chip: { borderRadius: 20, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 6 },
  moduleRow: { paddingHorizontal: 12, paddingBottom: 8, gap: 8, flexGrow: 0, alignItems: "stretch" },
  moduleCard: { width: 132, borderRadius: 12, borderWidth: 1.5, padding: 8 },
  learnMessages: { minHeight: 280, padding: 12, gap: 10 },
  learnHeader: { borderRadius: 12, padding: 12, flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 4 },
  learnHeaderAvatar: { fontSize: 22 },
  learnHeaderTitle: { color: "#fff", fontWeight: "700", fontSize: 16, flex: 1 },
  bubble: { maxWidth: "92%", borderRadius: 14, padding: 12 },
  completeBtn: {
    flexShrink: 0,
    marginHorizontal: 12,
    marginBottom: 4,
    padding: 8,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
  },
  inputRow: { flexDirection: "row", alignItems: "flex-end", gap: 8, flexShrink: 0 },
  input: { ...CHAT_COMPOSER_INPUT },
  sendBtn: { ...CHAT_COMPOSER_SEND },
});
