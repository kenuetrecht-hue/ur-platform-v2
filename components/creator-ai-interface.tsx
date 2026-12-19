import React, { useState, useRef, useCallback, useEffect, useLayoutEffect } from "react";
import {
  View,
  Text,
  ScrollView,
  ActivityIndicator,
  StyleSheet,
  Pressable,
  Platform,
  KeyboardAvoidingView,
} from "react-native";
import { useColors } from "@/hooks/use-colors";
import { trpc } from "@/lib/trpc";
import { getApiBaseUrl } from "@/constants/oauth";
import { isForgeSpecialist } from "@/lib/forge-specialists";
import { AFFILIATE_ASSOCIATE_ID } from "@/lib/affiliate-associate-catalog";
import { speakText } from "@/lib/azure-tts-service";
import { useRouter } from "expo-router";
import { useOverlapInsets } from "@/hooks/use-overlap-insets";
import { LAYOUT_OVERLAP } from "@/lib/layout-overlap";
import { ChatComposerActionRow, ComposerDock } from "@/components/composer-dock";
import { ChatComposerInput } from "@/components/chat-composer-input";
import { CHAT_COMPOSER_INPUT, CHAT_COMPOSER_SEND } from "@/lib/chat-composer-layout";
import { useAiTalkMeterPlayback } from "@/hooks/use-ai-talk-meter-playback";
import { useNetworkConnectivity, isMeteringConnected } from "@/hooks/use-network-connectivity";
import { openExternalCheckoutUrl } from "@/lib/web-checkout";
import { useAiChatSync, type SyncedChatMessage } from "@/hooks/use-ai-chat-sync";
import { useConversationEndNotice } from "@/hooks/use-conversation-end-notice";
import { useAiChatOutbox } from "@/hooks/use-ai-chat-outbox";
import { useAuth } from "@/lib/auth-context";
import { usePlatformOwner } from "@/lib/use-platform-owner";
import { METER_HEARTBEAT_INTERVAL_MS } from "@/lib/ai-metering-policy";
import { buildAiChatDisclosure, spokenIdentityLine } from "@/lib/platform-disclosure-copy";
import { stripSpokenSpiel } from "@/lib/spoken-reply";
import { UsageUpgradePanel } from "@/components/usage-upgrade-panel";
import { UsageAllowanceBanner } from "@/components/usage-allowance-banner";
import { UsageTrackerDashboard } from "@/components/usage-tracker-dashboard";
import { AiTalkLowBalanceNotice } from "@/components/ai-talk-low-balance-notice";
import { AiTalkTimePanel } from "@/components/ai-talk-time-panel";
import { isTalkTimeLowBalance } from "@/lib/ai-talk-time-policy";
import type { ChatMessageAttachmentPreview, ChatSearchCitation } from "@/lib/chat-attachment-types";
import { CHAT_PHOTO_LOOK_MESSAGE, CHAT_PHOTO_SIGN_IN_MESSAGE } from "@/lib/chat-photo-send";
import { refreshChatAccessToken } from "@/lib/refresh-chat-session";
import { ChatRecoveryBar } from "@/components/chat-recovery-bar";
import { ChatTextSizeBar, useChatReadingSize } from "@/components/chat-text-size-bar";
import { CHAT_READING_COMPOSER_HEIGHT } from "@/lib/chat-reading-size";
import { AiChatSearchCitations } from "@/components/ai-chat-search-citations";
import { newestConversationFirst } from "@/lib/chat-newest-first";
import { mergeUnsavedChatTail } from "@/lib/merge-unsaved-chat-tail";
import { LETTERING_ON_WHITE } from "@/lib/gold-lettering";
import { MarkdownMessage, SpokenReplyText } from "@/components/markdown-message";
import { markdownToSpeech } from "@/lib/safe-markdown";
import { useScrollChatToNewest } from "@/hooks/use-scroll-chat-to-newest";
import { AiChatMessageMedia } from "@/components/ai-chat-message-media";
import { VoicePromptMicButton } from "@/components/voice-prompt-mic-button";
import { ThanksStampsWall } from "@/components/thanks-stamps-wall";
import { FloatingCard } from "@/components/floating-card";
import { BUSINESS_STEWARD_AI_ID, isOwnerOpsAiId } from "@/lib/owner-platform-ops-catalog";
import { playExclusiveAudio, stopExclusiveAudio, unlockWebAudio } from "@/lib/exclusive-audio-player";
import type { PickedChatAttachment } from "@/lib/chat-attachment-picker";
import { ChatAttachButtons, ChatPendingAttachments } from "@/components/chat-attachment-bar";
import { AppPressable } from "@/components/app-pressable";
import { OfficeAgentDesk, StewardAssignPanel } from "@/components/office-agent-desk";
import { AiLearnSurface } from "@/components/ai-creator-panel";
import { AI_CHAT_MEMBER_MESSAGE_MAX, AI_CHAT_OWNER_HISTORY_TURNS, AI_CHAT_OWNER_MESSAGE_MAX } from "@/lib/ai-chat-limits";

type AiToolTab = "chat" | "email" | "call" | "bill" | "learn" | "assign" | "paint" | "hive" | "video";

interface ChatMessage {
  role: "user" | "ai";
  text: string;
  id: string;
  /** Queued locally while offline — flushes when API is reachable. */
  pending?: boolean;
  attachments?: ChatMessageAttachmentPreview[];
  searchCitations?: ChatSearchCitation[];
  generatedImageUrl?: string;
}

export type CreatorAIInterfaceProps = {
  creatorId: string;
  creatorName: string;
  creatorAvatar?: string;
  welcomeMessage?: string;
  initialPrompt?: string;
  onClose?: () => void;
  /** Hide the in-chat header when the parent screen already shows specialist info. */
  hideHeader?: boolean;
  /** Compact layout for the AIs tab — hides extra chrome, docks composer to message list. */
  embedded?: boolean;
  /** Fixed UI height above chat (for keyboard offset). Defaults to AIs tab estimate when embedded. */
  overlapHeaderHeight?: number;
  /** Sit in the page scroll so the text box and talk controls are reachable. */
  pageScroll?: boolean;
  /** The conversation is the page. Scroll the whole page, not a short box. */
  scrollAsPage?: boolean;
  /**
   * When set, this decides whether every reply is spoken.
   * Omit it and the usual talk-time rule applies.
   * Talk still speaks the answer either way.
   */
  speakReplies?: boolean;
  /** Stack attach, text, talk, and paint beside the writing box so lines run across. */
  toolRail?: "left";
};

export function CreatorAIInterface({
  creatorId,
  creatorName,
  creatorAvatar = "✨",
  welcomeMessage,
  initialPrompt,
  onClose,
  hideHeader = false,
  embedded = false,
  overlapHeaderHeight,
  pageScroll = false,
  scrollAsPage = false,
  speakReplies,
  toolRail = "left",
}: CreatorAIInterfaceProps) {
  const colors = useColors();
  const router = useRouter();
  const overlap = useOverlapInsets({
    reserveTabBar: embedded,
    headerChromeHeight: embedded
      ? (overlapHeaderHeight ?? LAYOUT_OVERLAP.AIS_TAB_CHROME_HEIGHT)
      : 0,
  });
  const defaultWelcome =
    welcomeMessage ??
    `${spokenIdentityLine(creatorName)} How can I help you today?`;
  const messageSeq = useRef(0);
  const loadingRef = useRef(false);
  const hadExchangeRef = useRef(false);
  useConversationEndNotice(creatorId, hadExchangeRef);
  const speakReplyRef = useRef<(text: string) => void>(() => undefined);
  const { isAuthenticated } = useAuth();

  const applySyncedMessages = useCallback(
    (synced: SyncedChatMessage[]) => {
      if (loadingRef.current || synced.length === 0) return;
      setMessages((prev) =>
        mergeUnsavedChatTail(
          prev,
          synced.map((m) => ({
            id: m.id,
            role: m.role,
            text: m.text,
          })),
        ),
      );
    },
    [],
  );

  const { connected: chatSyncConnected, refetch: refetchChatThread } = useAiChatSync({
    creatorId,
    enabled: isAuthenticated,
    onSync: applySyncedMessages,
  });

  const { enqueue: enqueueOutbox } = useAiChatOutbox({
    creatorId,
    enabled: isAuthenticated,
    onFlushed: () => void refetchChatThread(),
  });

  const makeMessage = useCallback(
    (role: ChatMessage["role"], text: string): ChatMessage => {
      messageSeq.current += 1;
      return { role, text, id: `${creatorId}-${messageSeq.current}` };
    },
    [creatorId],
  );

  const [messages, setMessages] = useState<ChatMessage[]>([
    { role: "ai", text: defaultWelcome, id: `${creatorId}-welcome` },
  ]);
  const [inputText, setInputText] = useState("");
  const [textFocusNonce, setTextFocusNonce] = useState(0);
  const [speechHint, setSpeechHint] = useState<string | null>(null);
  const [pendingAttachments, setPendingAttachments] = useState<PickedChatAttachment[]>([]);
  const [imageGenPrompt, setImageGenPrompt] = useState("");
  const [paintPictureUrl, setPaintPictureUrl] = useState<string | null>(null);
  const [paintNote, setPaintNote] = useState<string | null>(null);
  const [showImageGen, setShowImageGen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [hiveMode, setHiveMode] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);
  const [awaitingPitchConsent, setAwaitingPitchConsent] = useState(false);
  const isStewardDesk = creatorId === BUSINESS_STEWARD_AI_ID;
  const ownerOpsChat = isOwnerOpsAiId(creatorId);
  const hasOfficeTools = creatorId === "contentmate" || isStewardDesk;
  const [toolTab, setToolTab] = useState<AiToolTab>("chat");
  const [showExtras, setShowExtras] = useState(false);
  const [showTalkTopUp, setShowTalkTopUp] = useState(false);
  const [apiReachable, setApiReachable] = useState<boolean | null>(null);
  const [aiReachable, setAiReachable] = useState<boolean | null>(null);
  const [aiHint, setAiHint] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const base = getApiBaseUrl();
    if (!base) {
      setApiReachable(false);
      return;
    }
    fetch(`${base}/api/health`)
      .then(async (res) => {
        if (cancelled) return;
        if (!res.ok) {
          setApiReachable(false);
          return;
        }
        setApiReachable(true);
        const body = (await res.json()) as {
          ai?: { reachable?: boolean; hint?: string };
        };
        setAiReachable(body.ai?.reachable ?? null);
        setAiHint(body.ai?.hint ?? null);
      })
      .catch(() => {
        if (!cancelled) setApiReachable(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function formatChatError(error: unknown): string {
    const fromTrpc =
      typeof error === "object" &&
      error &&
      "message" in error &&
      typeof (error as { message: unknown }).message === "string"
        ? String((error as { message: string }).message)
        : "";
    const raw =
      error instanceof Error
        ? error.message
        : fromTrpc || "Unknown error";
    if (/fetch|network|failed to connect|ECONNREFUSED/i.test(raw)) {
      return "The website could not be reached. Your question stays in the box. Press Try again.";
    }
    if (/unexpected error occurred|upstream service error/i.test(raw)) {
      return "The AI service hit an error. Your question stays in the box. Press Try again.";
    }
    if (/rate limit|429|quota/i.test(raw)) {
      return "The AI is busy right now. Wait a minute, then press Try again.";
    }
    if (/invalid|api key/i.test(raw)) {
      return "The AI service is not ready. Wait a minute, then press Try again.";
    }
    if (/please login|\b10001\b|unauthorized|sign in again|jwt|token is expired/i.test(raw)) {
      return "Your sign-in expired. Sign in again, then press Send. Your question stays in the box.";
    }
    if (/timed out|aborted|abort/i.test(raw)) {
      return "That answer took too long. Your question stays in the box. Press Send to try again.";
    }
    return raw || "Sorry, I encountered an error. Please try again.";
  }

  const chatMutation = trpc.aiCreators.sendMessage.useMutation();
  const imageGenMutation = trpc.aiCreators.generateImage.useMutation();
  const voiceMutation = trpc.aiCreators.synthesizeVoice.useMutation();
  const premium = trpc.aiCreators.premiumMediaStatus.useQuery();
  const talkStatus = trpc.aiTalk.getStatus.useQuery();
  const buyTalk = trpc.aiTalk.purchase.useMutation({
    onSuccess: (data) => {
      if ("checkoutUrl" in data && data.checkoutUrl) {
        void openExternalCheckoutUrl(data.checkoutUrl);
        return;
      }
      void premium.refetch();
      void talkStatus.refetch();
    },
  });
  const buyVideo = trpc.aiTalk.purchase.useMutation({
    onSuccess: (data) => {
      if ("checkoutUrl" in data && data.checkoutUrl) {
        void openExternalCheckoutUrl(data.checkoutUrl);
        return;
      }
      void premium.refetch();
      void talkStatus.refetch();
    },
  });
  const buyAffiliateVoice = trpc.partnerDashboard.purchaseAffiliateVoice.useMutation({
    onSuccess: () => void premium.refetch(),
  });
  const assertVideo = trpc.aiCreators.assertVideoTalkAccess.useMutation();
  const [videoActive, setVideoActive] = useState(false);
  const [videoMeterSessionId, setVideoMeterSessionId] = useState<string | null>(null);
  const { playMeteredAudio, stopPlayback } = useAiTalkMeterPlayback();
  const meterConnectivity = useNetworkConnectivity();
  const meterHeartbeat = trpc.aiTalk.meterHeartbeat.useMutation();
  const meterFinalize = trpc.aiTalk.meterFinalize.useMutation();
  const hiveProfile = trpc.aiCreators.getHiveProfile.useQuery({ creatorId });
  const handoffs = trpc.aiCreators.getHandoffs.useQuery({ creatorId });
  const isAssociateAi = creatorId === AFFILIATE_ASSOCIATE_ID;
  const { isPlatformOwner } = usePlatformOwner();
  const chatMessageMax = isPlatformOwner ? AI_CHAT_OWNER_MESSAGE_MAX : AI_CHAT_MEMBER_MESSAGE_MAX;
  const chatHistoryTurns = isPlatformOwner ? AI_CHAT_OWNER_HISTORY_TURNS : 10;
  const talkMinutes = talkStatus.data?.minutesRemaining ?? premium.data?.talkMinutesRemaining ?? 0;
  const talkMsLeft = talkStatus.data?.millisecondsRemaining ?? talkMinutes * 60_000;
  const talkLoseBy = talkStatus.data?.earliestLoseByLabel;
  const ownerTalkIncluded = isPlatformOwner || talkStatus.data?.ownerComplimentary === true;
  const hasTalkTime = ownerTalkIncluded || talkStatus.data?.hasTalkAccess === true || talkMinutes > 0;
  const talkLowBalance = ownerTalkIncluded ? false : (talkStatus.data?.lowBalance ?? isTalkTimeLowBalance(talkMsLeft));
  const supportsVoice = true;
  const forgeEmbedded = embedded && isForgeSpecialist(creatorId);
  const showVoiceHiveControls = !embedded || forgeEmbedded;
  const hasPaidVoice =
    isAssociateAi
      ? Boolean(premium.data?.affiliateVoice)
      : creatorId === "contentmate"
        ? Boolean(premium.data?.creatorVoice)
        : true;

  useEffect(() => {
    if (forgeEmbedded) setShowExtras(true);
  }, [forgeEmbedded]);

  useLayoutEffect(() => {
    messageSeq.current = 0;
    const welcome =
      welcomeMessage ??
      `Hi! I'm ${creatorName}. I understand any language — ask me anything in my area of expertise.`;
    setMessages([makeMessage("ai", welcome)]);
    setInputText(initialPrompt ?? "");
    setLoading(false);
    setSendStatus(null);
    setToolTab("chat");
  }, [creatorId]); // eslint-disable-line react-hooks/exhaustive-deps

  const [sendStatus, setSendStatus] = useState<string | null>(null);
  const [composerFocused, setComposerFocused] = useState(false);
  const [pinReading, setPinReading] = useState(false);
  const [historyOnPage, setHistoryOnPage] = useState(false);
  const readingSize = useChatReadingSize();
  const answerOnScreen = pinReading || loading || messages.some((message) => message.role === "user");
  const readingLayout =
    scrollAsPage || (answerOnScreen && !composerFocused);

  const { ref: scrollViewRef, scrollToNewest: scrollToBottom } = useScrollChatToNewest(
    messages.length + (loading ? 1 : 0),
  );

  const CHAT_TIMEOUT_MS = 90_000;

  const supportsImageGen = Boolean(hiveProfile.data?.capabilities.imageGeneration);

  const sendChatMessage = useCallback(
    async (rawText: string, attachmentOverride?: PickedChatAttachment[], options?: { speak?: boolean }) => {
      const userMessage = rawText.trim().slice(0, chatMessageMax);
      const attachmentsToSend = attachmentOverride ?? pendingAttachments;
      if ((!userMessage && attachmentsToSend.length === 0) || loading) return;
      setPinReading(true);
      setComposerFocused(false);

      const displayText =
        userMessage ||
        (attachmentsToSend.length === 1
          ? `[Attached ${attachmentsToSend[0]?.fileName ?? attachmentsToSend[0]?.mimeType}]`
          : `[Attached ${attachmentsToSend.length} files]`);

      const signedIn = await refreshChatAccessToken();
      if (!signedIn) {
        setInputText(userMessage.slice(0, chatMessageMax));
        setSendStatus("Your sign-in expired. Sign in again, then press Send. Your question stays in the box.");
        return;
      }

      loadingRef.current = true;
      setLoading(true);
      unlockWebAudio();
      const thinkingNote =
        userMessage.length > 80 || hiveMode || attachmentsToSend.length > 0
          ? "Working on that bigger request. The answer will show here, then I'll speak it."
          : "Working on your question. The answer will show here, then I'll speak it.";
      setSendStatus(thinkingNote);
      setVoiceStatus("Working on your question. Hear plays the answer when it's ready.");
      const clearedInput = rawText === inputText;
      if (clearedInput) {
        setInputText("");
      }

      if (isAuthenticated && !chatSyncConnected && apiReachable === false) {
        if (attachmentsToSend.length > 0) {
          if (clearedInput) setInputText(rawText.slice(0, chatMessageMax));
          setSendStatus("The photo stays in the chat box. Send it when you're back online.");
          loadingRef.current = false;
          setLoading(false);
          return;
        }
        const item = await enqueueOutbox({
          creatorId,
          message: userMessage,
          channel: "creators",
          useHiveConsult: hiveMode,
        });
        setMessages((prev) => [
          ...prev,
          { ...makeMessage("user", userMessage), id: item.id, pending: true },
        ]);
        setSendStatus("Queued — sends when you're back online");
        scrollToBottom();
        loadingRef.current = false;
        setLoading(false);
        return;
      }

      if (attachmentsToSend.length > 0) {
        const signedIn = await refreshChatAccessToken();
        if (!signedIn) {
          if (clearedInput) setInputText(rawText.slice(0, chatMessageMax));
          setSendStatus(CHAT_PHOTO_SIGN_IN_MESSAGE);
          loadingRef.current = false;
          setLoading(false);
          return;
        }
      }

      if (!attachmentOverride) {
        setPendingAttachments([]);
      }

      hadExchangeRef.current = true;
      setMessages((prev) => [
        ...prev,
        {
          ...makeMessage("user", displayText),
          attachments: attachmentsToSend.map((a) => ({
            mimeType: a.mimeType,
            previewUri: a.previewUri,
            fileName: a.fileName,
          })),
        },
      ]);
      scrollToBottom();

      try {
        const priorTurns = messages
          .filter((m) => m.role === "user" || m.role === "ai")
          .slice(-chatHistoryTurns)
          .map((m) => ({
            role: m.role === "ai" ? ("assistant" as const) : ("user" as const),
            content: m.text,
          }));
        while (priorTurns.length > 0 && priorTurns[0]?.role === "assistant") {
          priorTurns.shift();
        }

        const result = await Promise.race([
          chatMutation.mutateAsync({
            creatorId,
            message: userMessage || CHAT_PHOTO_LOOK_MESSAGE,
            history: priorTurns,
            useHiveConsult: hiveMode,
            attachments: attachmentsToSend.length
              ? attachmentsToSend.map((a) => ({
                  mimeType: a.mimeType,
                  base64: a.base64,
                  fileName: a.fileName,
                }))
              : undefined,
          }),
          new Promise<never>((_, reject) => {
            setTimeout(
              () =>
                reject(
                  new Error(
                    `Request timed out after ${CHAT_TIMEOUT_MS / 1000}s. ` +
                      `Is the API running? Run: node scripts/free-dev-ports.mjs then pnpm dev`,
                  ),
                ),
              CHAT_TIMEOUT_MS,
            );
          }),
        ]);

        let replyText = result.reply;
        if (result.commissionedWorks?.length) {
          replyText += `\n\n📋 Steward assigned work:\n${result.commissionedWorks
            .map((w) => `• ${w.specialistName} — ${w.title} (${w.status})`)
            .join("\n")}`;
        } else if (result.hiveConsulted?.length) {
          replyText += `\n\n🐝 Hive consulted: ${result.hiveConsulted.map((p) => p.name).join(", ")}`;
        }

        setMessages((prev) => [
          ...prev,
          {
            ...makeMessage("ai", replyText),
            searchCitations: result.searchResults,
          },
        ]);
        setAwaitingPitchConsent(Boolean(result.pitchConsentRequest));
        setSendStatus(null);
        void refetchChatThread();
        const speakThisReply =
          options?.speak === true ||
          (speakReplies === undefined ? ownerTalkIncluded || hasTalkTime : speakReplies);
        if (speakThisReply) {
          setVoiceStatus("Reply ready — speaking it now.");
          speakReplyRef.current(replyText);
        } else {
          setVoiceStatus("Reply ready — the words stay in this chat so you can read them.");
        }
      } catch (error) {
        const errText = formatChatError(error);
        setMessages((prev) => [...prev, makeMessage("ai", errText)]);
        setSendStatus(errText.slice(0, 120));
        if (clearedInput) {
          setInputText(userMessage);
        }
        if (!attachmentOverride && attachmentsToSend.length > 0) {
          setPendingAttachments(attachmentsToSend);
        }
      } finally {
        loadingRef.current = false;
        setLoading(false);
        scrollToBottom();
      }
    },
    [
      apiReachable,
      chatMutation,
      chatSyncConnected,
      creatorId,
      enqueueOutbox,
      hiveMode,
      inputText,
      isAuthenticated,
      loading,
      makeMessage,
      messages,
      hasTalkTime,
      ownerTalkIncluded,
      speakReplies,
      pendingAttachments,
      scrollToBottom,
      refetchChatThread,
      chatMessageMax,
      chatHistoryTurns,
    ],
  );

  const addPendingAttachments = useCallback((picked: PickedChatAttachment[]) => {
    setPendingAttachments((prev) => [...prev, ...picked].slice(0, 2));
    setSendStatus("It's in the chat box. Add a note if you want, then tap Send.");
  }, []);

  const generateImageFromPrompt = useCallback(async () => {
    const prompt = (imageGenPrompt || inputText).trim().slice(0, 2000);
    if (!prompt || !supportsImageGen || imageGenMutation.isPending || loading) return;

    setLoading(true);
    setPaintNote(null);
    setSendStatus("Generating image…");
    setMessages((prev) => [...prev, makeMessage("user", `Generate image: ${prompt}`)]);

    try {
      const result = await imageGenMutation.mutateAsync({
        creatorId,
        prompt,
        aspectRatio: "1:1",
      });
      if (!result.url) {
        throw new Error("The picture came back empty. Try again.");
      }
      setPaintPictureUrl(result.url);
      setPaintNote(null);
      setMessages((prev) => [
        ...prev,
        {
          ...makeMessage("ai", "Here is the picture."),
          generatedImageUrl: result.url,
        },
      ]);
      setSendStatus(null);
    } catch (error) {
      const note = formatChatError(error);
      setPaintNote(note);
      setMessages((prev) => [
        ...prev,
        makeMessage("ai", note),
      ]);
      setSendStatus(note.slice(0, 120));
    } finally {
      setLoading(false);
      scrollToBottom();
    }
  }, [
    creatorId,
    formatChatError,
    imageGenMutation,
    imageGenPrompt,
    inputText,
    loading,
    makeMessage,
    scrollToBottom,
    supportsImageGen,
  ]);

  const speakReplyText = useCallback(async (rawText: string) => {
    const spoken = markdownToSpeech(stripSpokenSpiel(rawText)).slice(0, 1200);
    if (!spoken || voiceMutation.isPending) return;

    if (isAssociateAi && !hasPaidVoice) {
      try {
        await buyAffiliateVoice.mutateAsync();
      } catch (error) {
        setVoiceStatus(error instanceof Error ? error.message : "Could not purchase voice pack");
        return;
      }
    } else if (!isAssociateAi && !hasTalkTime) {
      setVoiceStatus(
        "Purchase talk time first — $5 in the app (20 min), $1 on web (5 min), $120 on web (500 min), or $200 on web (1,000 min). Open AI Talk Time below.",
      );
      return;
    }

    const signedIn = await refreshChatAccessToken();
    if (!signedIn) {
      setVoiceStatus("Your sign-in expired. Sign in again, then press Hear. The words stay in this chat.");
      return;
    }

    stopPlayback();
    stopExclusiveAudio();
    setVoiceStatus("Starting one voice…");
    try {
      const result = await voiceMutation.mutateAsync({
        creatorId,
        text: spoken,
      });
      const studioUrl =
        result.success
          ? result.audioUrl ||
            (result.audioBase64 ? `data:audio/mpeg;base64,${result.audioBase64}` : "")
          : "";
      if (result.success && studioUrl) {
        try {
          setVoiceStatus(`🔊 ${result.persona} — playing`);
          if (result.meterSessionId) {
            await playMeteredAudio({
              meterSessionId: result.meterSessionId,
              audioUrl: studioUrl,
              durationMs: result.durationMs ?? Math.round(result.duration * 1000),
              onStatus: setVoiceStatus,
            });
          } else {
            await playExclusiveAudio(studioUrl);
            setVoiceStatus("Playback finished.");
          }
          return;
        } catch (playError) {
          if (playError instanceof Error && /abort/i.test(playError.message)) {
            setVoiceStatus("Stopped.");
            return;
          }
        }
      }
      setVoiceStatus(
        result.success
          ? "Studio clip would not play — using this device's voice."
          : (result.error ?? "Using this device's voice."),
      );
      await speakText(spoken);
      setVoiceStatus("Playback finished (device voice).");
    } catch (error) {
      const raw = error instanceof Error ? error.message : "Voice failed";
      if (/abort/i.test(raw)) {
        setVoiceStatus("Stopped.");
        return;
      }
      setVoiceStatus(raw);
    }
  }, [buyAffiliateVoice, creatorId, hasPaidVoice, hasTalkTime, isAssociateAi, playMeteredAudio, stopPlayback, voiceMutation]);

  speakReplyRef.current = (text: string) => {
    void speakReplyText(text);
  };

  const speakLastReply = useCallback(() => {
    const lastAi = [...messages].reverse().find((m) => m.role === "ai");
    if (lastAi?.text) void speakReplyText(lastAi.text);
  }, [messages, speakReplyText]);

  useEffect(() => {
    if (!videoActive || !videoMeterSessionId) return;

    const tick = () => {
      const connected = isMeteringConnected(meterConnectivity);
      void meterHeartbeat.mutateAsync({
        sessionId: videoMeterSessionId,
        playbackPositionMs: 0,
        clientOnline: connected,
      });
    };

    tick();
    const interval = setInterval(tick, METER_HEARTBEAT_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [videoActive, videoMeterSessionId, meterConnectivity, meterHeartbeat]);

  const stopVideoTalk = useCallback(async () => {
    if (videoMeterSessionId) {
      try {
        await meterFinalize.mutateAsync({
          sessionId: videoMeterSessionId,
          playbackPositionMs: 0,
        });
        void talkStatus.refetch();
      } catch {
        /* session may already be finalized */
      }
    }
    setVideoMeterSessionId(null);
    setVideoActive(false);
  }, [meterFinalize, talkStatus, videoMeterSessionId]);

  const startVideoTalk = useCallback(async () => {
    try {
      if (!hasTalkTime) {
        setVoiceStatus(
          "Purchase talk time first — $5 in the mobile app (20 min), $1 on web (5 min), $120 on web (500 min), or $200 on web (1,000 min).",
        );
        return;
      }
      const access = await assertVideo.mutateAsync({ creatorId });
      if (access.meterSessionId) {
        setVideoMeterSessionId(access.meterSessionId);
      }
      setVideoActive(true);
      setVoiceStatus("📹 Video talk — billed only while connected");
    } catch (error) {
      setVoiceStatus(error instanceof Error ? error.message : "Video talk unavailable");
    }
  }, [assertVideo, creatorId, hasTalkTime]);

  const showChatPane = !hasOfficeTools || toolTab === "chat";
  const toolTabs: { id: AiToolTab; label: string }[] = hasOfficeTools
    ? [
        { id: "chat", label: "Chat" },
        { id: "email", label: "Email" },
        { id: "call", label: "Call" },
        { id: "bill", label: "Bill" },
        ...(isStewardDesk
          ? [
              { id: "learn" as const, label: "Learn" },
              { id: "assign" as const, label: "Assign" },
            ]
          : []),
        ...(supportsImageGen ? [{ id: "paint" as const, label: "Paint" }] : []),
        ...(showVoiceHiveControls && !isAssociateAi
          ? [
              { id: "hive" as const, label: "Hive" },
              { id: "video" as const, label: "Video" },
            ]
          : []),
      ]
    : [];

  return (
    <KeyboardAvoidingView
      style={[styles.root, embedded && styles.rootEmbedded, pageScroll && styles.rootPage]}
      behavior={Platform.OS === "ios" ? overlap.keyboardBehavior : undefined}
      keyboardVerticalOffset={Platform.OS === "ios" ? overlap.keyboardVerticalOffset : 0}
    >
      <View style={[styles.column, pageScroll && styles.columnPage]}>
      {!hideHeader ? (
      <View style={[styles.header, { backgroundColor: colors.primary }]}>
        <View style={styles.headerRow}>
          <Text style={styles.headerAvatar}>{creatorAvatar}</Text>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {creatorName}
          </Text>
          {onClose ? (
            <Pressable onPress={onClose} style={styles.closeButton} hitSlop={8}>
              <Text style={styles.headerTitle}>✕</Text>
            </Pressable>
          ) : (
            <View style={styles.closePlaceholder} />
          )}
        </View>
      </View>
      ) : null}

      {ownerOpsChat || hideHeader ? null : (
      <View
        style={[
          styles.disclosureBanner,
          { backgroundColor: "#FFFFFF", borderColor: "#E0E7FF", borderWidth: 1 },
        ]}
        accessibilityRole="text"
        accessibilityLabel={buildAiChatDisclosure(creatorName)}
      >
        <Text
          style={{
            color: LETTERING_ON_WHITE,
            fontSize: 10,
            lineHeight: 14,
            textAlign: "center",
            letterSpacing: 0.12,
          }}
          numberOfLines={4}
        >
          {buildAiChatDisclosure(creatorName)}
        </Text>
      </View>
      )}

      {isStewardDesk || hideHeader ? null : (
        <FloatingCard style={{ marginHorizontal: 12, marginBottom: 8, padding: 10 }}>
          <ThanksStampsWall targetType="ai" targetId={creatorId} targetName={creatorName} compact />
        </FloatingCard>
      )}

      {!embedded && apiReachable === false ? (
        <View
          style={[
            styles.apiBanner,
            { backgroundColor: `${colors.error}18`, borderColor: colors.error },
          ]}
        >
          <Text style={{ color: colors.error, fontSize: 11, lineHeight: 16, textAlign: "center" }}>
            The website is offline, so chat cannot send. Try again in a minute.
          </Text>
        </View>
      ) : null}

      {!embedded && apiReachable === true && aiReachable === false ? (
        <View
          style={[
            styles.apiBanner,
            { backgroundColor: `${colors.error}18`, borderColor: colors.error },
          ]}
        >
          <Text style={{ color: colors.error, fontSize: 11, lineHeight: 16, textAlign: "center" }}>
            {aiHint ?? "The AI service is not ready. Try again in a minute."}
          </Text>
        </View>
      ) : null}

      <View
        style={[
          styles.chatBody,
          pageScroll && styles.chatBodyPage,
          embedded && {
            borderWidth: 1,
            borderColor: colors.border,
            borderRadius: 12,
            backgroundColor: colors.surface,
          },
        ]}
      >
        {!embedded && !isStewardDesk && !hideHeader && hiveProfile.data ? (
          <View style={[styles.hiveInfo, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={{ color: colors.muted, fontSize: 11 }}>
              Hive: {hiveProfile.data.hivePeers.length} peers ·{" "}
              {hiveProfile.data.supportsHiveConsult ? "consult enabled" : "solo mode"}
              {hiveProfile.data.capabilities.webSearch ? " · web search" : ""}
              {" · photo/file"}
              {hiveProfile.data.capabilities.imageGeneration ? " · image gen" : ""}
            </Text>
          </View>
        ) : null}

        {isStewardDesk || (readingLayout && hideHeader) ? null : (
          <>
            <UsageAllowanceBanner creatorId={creatorId} creatorName={creatorName} />
            {hideHeader ? null : <UsageTrackerDashboard creatorId={creatorId} compact />}
          </>
        )}

        {hasOfficeTools ? (
          <View
            style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 12, paddingBottom: 8 }}
          >
            {toolTabs.map((tab) => {
              const selected = toolTab === tab.id;
              return (
                <AppPressable
                  key={tab.id}
                  onPress={() => setToolTab(tab.id)}
                  accessibilityLabel={tab.label}
                  style={{
                    borderRadius: 999,
                    paddingHorizontal: 14,
                    paddingVertical: 8,
                    backgroundColor: selected ? colors.primary : colors.surface,
                    borderWidth: 1,
                    borderColor: selected ? colors.primary : colors.border,
                  }}
                >
                  <Text style={{ color: selected ? "#fff" : colors.foreground, fontWeight: "800", fontSize: 13 }}>
                    {tab.label}
                  </Text>
                </AppPressable>
              );
            })}
          </View>
        ) : null}

        {hasOfficeTools && !showChatPane ? (
          <View style={{ flex: 1, minHeight: 0 }}>
            {toolTab === "email" ? <OfficeAgentDesk creatorId={creatorId} section="email" /> : null}
            {toolTab === "call" ? <OfficeAgentDesk creatorId={creatorId} section="call" /> : null}
            {toolTab === "bill" ? <OfficeAgentDesk creatorId={creatorId} section="bill" /> : null}
            {toolTab === "learn" ? (
              <AiLearnSurface
                creatorId={creatorId}
                creatorName={creatorName}
                creatorAvatar={creatorAvatar}
                overlapOptions={{ reserveTabBar: false, headerChromeHeight: 48 }}
              />
            ) : null}
            {toolTab === "assign" ? <StewardAssignPanel /> : null}
            {toolTab === "paint" ? (
              <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 12, gap: 8 }}>
                <Text style={{ color: colors.foreground, fontWeight: "800" }}>Paint</Text>
                <ChatComposerInput
                  style={[styles.input, { color: colors.foreground, backgroundColor: colors.surface, borderColor: colors.border }]}
                  placeholder="Describe the image to generate…"
                  placeholderTextColor={colors.muted}
                  value={imageGenPrompt}
                  onChangeText={(text) => {
                    setImageGenPrompt(text);
                    setPaintNote(null);
                  }}
                  maxLength={2000}
                />
                <AppPressable
                  onPress={() => void generateImageFromPrompt()}
                  disabled={loading || imageGenMutation.isPending || !imageGenPrompt.trim()}
                  style={{ backgroundColor: colors.primary, borderRadius: 8, padding: 10, opacity: imageGenPrompt.trim() ? 1 : 0.6 }}
                >
                  <Text style={{ color: "#fff", fontWeight: "800", textAlign: "center" }}>
                    {imageGenMutation.isPending ? "Drawing…" : "Generate image"}
                  </Text>
                </AppPressable>
                {imageGenMutation.isPending ? <ActivityIndicator color={colors.primary} /> : null}
                {paintNote ? (
                  <Text style={{ color: colors.foreground, fontSize: 14, lineHeight: 20 }}>{paintNote}</Text>
                ) : null}
                {paintPictureUrl ? <AiChatMessageMedia generatedImageUrl={paintPictureUrl} /> : null}
              </ScrollView>
            ) : null}
            {toolTab === "hive" ? (
              <View style={{ padding: 12, gap: 8 }}>
                <Text style={{ color: colors.foreground, fontWeight: "800" }}>Hive</Text>
                <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 18 }}>
                  Turn this on when you want this AI to ask other specialists for help.
                </Text>
                <AppPressable
                  onPress={() => setHiveMode((v) => !v)}
                  style={{
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: colors.border,
                    backgroundColor: hiveMode ? colors.primary : colors.surface,
                    padding: 10,
                  }}
                >
                  <Text style={{ color: hiveMode ? "#fff" : colors.foreground, fontWeight: "700", textAlign: "center" }}>
                    {hiveMode ? "Hive mode is on" : "Turn hive mode on"}
                  </Text>
                </AppPressable>
                {handoffs.data?.suggestions.map((h) => (
                  <AppPressable
                    key={h.targetCreatorId}
                    onPress={() => {
                      if (h.route.startsWith("/3d")) {
                        router.push("/3d-workspace" as never);
                      } else if (h.route.startsWith("/music-studio")) {
                        router.push("/music-studio" as never);
                      } else {
                        router.push({
                          pathname: "/(tabs)/ais",
                          params: { ai: h.targetCreatorId, prompt: h.prefillPrompt },
                        } as never);
                      }
                    }}
                    style={{ borderRadius: 8, borderWidth: 1, borderColor: colors.border, padding: 10 }}
                  >
                    <Text style={{ color: colors.primary, fontWeight: "700" }}>{h.targetName}</Text>
                  </AppPressable>
                ))}
              </View>
            ) : null}
            {toolTab === "video" ? (
              <View style={{ padding: 12, gap: 8 }}>
                <Text style={{ color: colors.foreground, fontWeight: "800" }}>Video</Text>
                <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 18 }}>
                  A live video room with this AI. It stays off until you turn it on here.
                </Text>
                <AppPressable
                  onPress={() => void (videoActive ? stopVideoTalk() : startVideoTalk())}
                  disabled={assertVideo.isPending || buyVideo.isPending}
                  style={{ backgroundColor: videoActive ? colors.primary : colors.surface, borderRadius: 8, borderWidth: 1, borderColor: colors.border, padding: 10 }}
                >
                  <Text style={{ color: videoActive ? "#fff" : colors.foreground, fontWeight: "800", textAlign: "center" }}>
                    {videoActive ? "Video talk is on" : "Start video talk"}
                  </Text>
                </AppPressable>
              </View>
            ) : null}
          </View>
        ) : null}

        {showChatPane ? (
        <>
        <ChatTextSizeBar
          onSmaller={readingSize.smaller}
          onBigger={readingSize.bigger}
          canSmaller={readingSize.canSmaller}
          canBigger={readingSize.canBigger}
        />
        <ScrollView
          ref={scrollViewRef}
          {...(Platform.OS === "web" && scrollAsPage ? { className: "ur-page-scroll ur-chat-page" } : null)}
          style={[
            styles.messages,
            scrollAsPage && styles.messagesPageArea,
            !scrollAsPage && pageScroll && !readingLayout && styles.messagesPage,
            readingLayout && styles.messagesReading,
          ]}
          contentContainerStyle={[
            styles.messagesContent,
            (readingLayout || scrollAsPage) && styles.messagesContentReading,
            { paddingBottom: 16 + overlap.scrollPaddingBottom },
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          nestedScrollEnabled
          showsVerticalScrollIndicator
        >
          {scrollAsPage && historyOnPage ? (
            <View testID="ai-chat-history-list" style={styles.pageHistory}>
              {messages.filter((message) => message.role === "user" || message.role === "ai").length === 0 ? (
                <Text style={{ color: LETTERING_ON_WHITE, fontSize: readingSize.fontSize, lineHeight: Math.round(readingSize.fontSize * 1.45) }}>
                  No saved messages yet.
                </Text>
              ) : (
                messages
                  .filter((message) => message.role === "user" || message.role === "ai")
                  .map((message) => (
                    <Text
                      key={`page-history-${message.id}`}
                      style={{ color: LETTERING_ON_WHITE, fontSize: readingSize.fontSize, lineHeight: Math.round(readingSize.fontSize * 1.45), paddingVertical: 6 }}
                    >
                      {message.role === "user" ? "You" : creatorName}: {message.text}
                    </Text>
                  ))
              )}
            </View>
          ) : null}
          {loading ? (
            <View style={styles.typingRow}>
              <ActivityIndicator color={colors.primary} />
              <Text style={{ color: colors.gold, fontSize: 14, fontWeight: "700", flex: 1 }}>
                Working on your question…
              </Text>
            </View>
          ) : null}
          {newestConversationFirst(messages).map((msg, index) => (
            <View
              key={msg.id}
              style={[
                styles.bubble,
                msg.role === "user"
                  ? [styles.userBubble, { backgroundColor: colors.primary }]
                  : [styles.aiBubble, { backgroundColor: "#FFFFFF", borderColor: colors.border }],
                (readingLayout || scrollAsPage) && styles.bubbleReading,
                (readingLayout || scrollAsPage) && index === 0 && styles.bubbleReadingLead,
              ]}
            >
              {msg.role === "ai" ? (
                <SpokenReplyText text={msg.text} color={LETTERING_ON_WHITE} fontSize={readingSize.fontSize} />
              ) : (
                <MarkdownMessage text={msg.text} color="#fff" fontSize={readingSize.fontSize} />
              )}
              <AiChatMessageMedia
                attachments={msg.attachments}
                generatedImageUrl={msg.generatedImageUrl}
                text={msg.text}
              />
              {msg.role === "ai" && msg.searchCitations?.length ? (
                <AiChatSearchCitations citations={msg.searchCitations} />
              ) : null}
            </View>
          ))}
        </ScrollView>

        <ComposerDock
          pinned={!pageScroll}
          reserveTabBar={embedded}
          paddingBottom={
            ownerOpsChat
              ? LAYOUT_OVERLAP.COMPOSER_MIN_PADDING + LAYOUT_OVERLAP.COMPOSER_DOCK_GAP
              : overlap.dockPaddingBottom
          }
          style={ownerOpsChat ? { marginTop: 4, paddingTop: 6 } : undefined}
        >
          <ChatPendingAttachments
            pending={pendingAttachments}
            onRemove={(index) =>
              setPendingAttachments((prev) => prev.filter((_, idx) => idx !== index))
            }
          />

          <ChatComposerActionRow webClassName={toolRail === "left" && !readingLayout ? "ur-chat-composer-rail" : undefined}>
            {toolRail === "left" && !readingLayout ? (
              <View style={styles.toolRail}>
                <ChatAttachButtons
                  disabled={loading}
                  count={pendingAttachments.length}
                  buttonStyle={[styles.railButton, ownerOpsChat ? styles.railButtonOwner : null]}
                  onPicked={addPendingAttachments}
                  onError={(message) => setSendStatus(message)}
                />
                <AppPressable
                  testID="ai-text-button"
                  accessibilityLabel="Text"
                  onPress={() => setTextFocusNonce((n) => n + 1)}
                  hitSlop={8}
                  style={({ pressed }) => [
                    styles.railButton,
                    {
                      borderColor: colors.border,
                      backgroundColor: colors.surface,
                      opacity: pressed ? 0.85 : 1,
                    },
                  ]}
                >
                  <Text pointerEvents="none" style={{ color: LETTERING_ON_WHITE, fontSize: 12, fontWeight: "800" }}>
                    Text
                  </Text>
                </AppPressable>
                <VoicePromptMicButton
                  creatorId={creatorId}
                  labeled
                  fullWidth
                  onBeforeListen={() => {
                    stopPlayback();
                    stopExclusiveAudio();
                    setVoiceStatus("Mic on — AI voice stopped so it does not echo.");
                  }}
                  onTranscript={(text, hint) => {
                    if (text) setInputText(text.slice(0, chatMessageMax));
                    setSpeechHint(hint || null);
                  }}
                  onSpokenQuestion={(question) => {
                    setInputText("");
                    void sendChatMessage(question, undefined, { speak: true });
                  }}
                />
                <AppPressable
                  testID="ai-chat-send"
                  onPress={() => void sendChatMessage(inputText)}
                  disabled={loading || (!inputText.trim() && pendingAttachments.length === 0)}
                  hitSlop={8}
                  accessibilityLabel="Send"
                  style={({ pressed }) => [
                    styles.railButton,
                    ownerOpsChat ? styles.railButtonOwner : null,
                    {
                      backgroundColor:
                        loading || (!inputText.trim() && pendingAttachments.length === 0)
                          ? "#6D28D9"
                          : "#4F46E5",
                      borderColor: "transparent",
                      opacity: pressed ? 0.85 : 1,
                    },
                  ]}
                >
                  {loading ? (
                    <ActivityIndicator color="#fff" size="small" />
                  ) : (
                    <Text pointerEvents="none" style={styles.sendLabel}>
                      Send
                    </Text>
                  )}
                </AppPressable>
                {supportsImageGen && !hasOfficeTools ? (
                  <Pressable
                    onPress={() => {
                      setShowImageGen((v) => !v);
                      setShowExtras(true);
                    }}
                    disabled={loading}
                    hitSlop={8}
                    accessibilityLabel="Paint"
                    style={({ pressed }) => [
                      styles.railButton,
                      ownerOpsChat ? styles.railButtonOwner : null,
                      {
                        borderColor: colors.border,
                        backgroundColor: showImageGen ? colors.primary : colors.surface,
                        opacity: pressed ? 0.85 : 1,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 16 }}>🎨</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : (
              <>
            <ChatAttachButtons
              disabled={loading}
              count={pendingAttachments.length}
              buttonStyle={styles.attachButton}
              onPicked={addPendingAttachments}
              onError={(message) => setSendStatus(message)}
            />
            <AppPressable
              testID="ai-text-button"
              accessibilityLabel="Text"
              onPress={() => setTextFocusNonce((n) => n + 1)}
              hitSlop={8}
              style={({ pressed }) => [
                styles.attachButton,
                {
                  borderColor: colors.border,
                  backgroundColor: colors.surface,
                  opacity: pressed ? 0.85 : 1,
                  minWidth: 64,
                  paddingHorizontal: 8,
                },
              ]}
            >
              <Text pointerEvents="none" style={{ color: LETTERING_ON_WHITE, fontSize: 12, fontWeight: "800" }}>
                Text
              </Text>
            </AppPressable>
            <VoicePromptMicButton
              creatorId={creatorId}
              labeled
              onBeforeListen={() => {
                stopPlayback();
                stopExclusiveAudio();
                setVoiceStatus("Mic on — AI voice stopped so it does not echo.");
              }}
              onTranscript={(text, hint) => {
                if (text) setInputText(text.slice(0, chatMessageMax));
                setSpeechHint(hint || null);
              }}
              onSpokenQuestion={(question) => {
                setInputText("");
                void sendChatMessage(question, undefined, { speak: true });
              }}
            />
            {supportsImageGen && !hasOfficeTools ? (
              <Pressable
                onPress={() => {
                  setShowImageGen((v) => !v);
                  setShowExtras(true);
                }}
                disabled={loading}
                hitSlop={8}
                style={({ pressed }) => [
                  styles.attachButton,
                  {
                    borderColor: colors.border,
                    backgroundColor: showImageGen ? colors.primary : colors.surface,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
              >
                <Text style={{ fontSize: 16 }}>🎨</Text>
              </Pressable>
            ) : null}
              </>
            )}
            <View style={toolRail === "left" && !readingLayout ? styles.writingColumn : styles.inlineWriting}>
            <ChatComposerInput
              frameHeight={scrollAsPage || readingLayout ? CHAT_READING_COMPOSER_HEIGHT : ownerOpsChat ? 240 : undefined}
              rows={scrollAsPage || readingLayout ? 3 : ownerOpsChat ? 10 : undefined}
              webClassName={scrollAsPage ? "ur-chat-composer-page" : ownerOpsChat ? "ur-chat-composer-owner" : undefined}
              style={[
                styles.input,
                ownerOpsChat ? styles.inputOwner : null,
                {
                  color: LETTERING_ON_WHITE,
                  backgroundColor: "#FFFFFF",
                  borderColor: "#E0E7FF",
                  fontSize: readingSize.fontSize,
                },
              ]}
              placeholder="Type, or tap 🎤 and speak any language…"
              placeholderTextColor={LETTERING_ON_WHITE}
              value={inputText}
              onChangeText={setInputText}
              focusNonce={textFocusNonce}
              maxLength={chatMessageMax}
              onFocus={() => setComposerFocused(true)}
              onBlur={() => setComposerFocused(false)}
              onSubmitEditing={() => {
                if ((inputText.trim() || pendingAttachments.length > 0) && !loading) {
                  void sendChatMessage(inputText);
                }
              }}
            />
            </View>
          </ChatComposerActionRow>
          {speechHint ? (
            <Text style={{ color: LETTERING_ON_WHITE, fontSize: 11, paddingTop: ownerOpsChat ? 2 : 6 }}>{speechHint}</Text>
          ) : readingLayout ? null : (
            <Text style={{ color: LETTERING_ON_WHITE, fontSize: 11, paddingTop: ownerOpsChat ? 2 : 6 }}>
              Talk (mic) uses your text pass — 1 message to print, 1 to send. Hear uses Talk Time, not the $24.99 pass.
            </Text>
          )}

          <ChatRecoveryBar
            creatorId={creatorId}
            creatorName={creatorName}
            historyOnPage={scrollAsPage}
            onHistoryOpen={setHistoryOnPage}
            status={loading ? (sendStatus ?? "Working on your question…") : sendStatus}
            loading={loading}
            messages={messages}
            onRetry={() => void sendChatMessage(inputText)}
            onStatus={setSendStatus}
            onCleared={() => {
              const welcome =
                welcomeMessage ??
                `Hi! I'm ${creatorName}. I understand any language — ask me anything in my area of expertise.`;
              setMessages([makeMessage("ai", welcome)]);
              setPinReading(false);
              void refetchChatThread();
            }}
          />

          <View style={{ paddingHorizontal: 4, paddingBottom: ownerOpsChat ? 2 : 6, gap: ownerOpsChat ? 4 : 6 }}>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <AppPressable
                testID="ai-talk-stop"
                onPress={() => {
                  stopPlayback();
                  stopExclusiveAudio();
                  setVoiceStatus("Stopped.");
                }}
                style={[styles.hiveToggle, ownerOpsChat ? styles.hiveToggleOwner : null, { flex: 1, marginHorizontal: 0, marginBottom: 0, borderColor: "#E0E7FF", backgroundColor: "#FFFFFF" }]}
              >
                <Text pointerEvents="none" style={{ color: LETTERING_ON_WHITE, fontSize: 12, fontWeight: "700" }}>
                  ⏹ Stop
                </Text>
              </AppPressable>
              <AppPressable
                testID="ai-talk-hear"
                onPress={() => {
                  if (!hasTalkTime && !isAssociateAi && !ownerTalkIncluded) {
                    setShowTalkTopUp(true);
                    setShowExtras(true);
                  }
                  void speakLastReply();
                }}
                disabled={voiceMutation.isPending || buyAffiliateVoice.isPending}
                style={[styles.hiveToggle, ownerOpsChat ? styles.hiveToggleOwner : null, { flex: 2, marginHorizontal: 0, marginBottom: 0, borderColor: "#4F46E5", backgroundColor: "#FFFFFF" }]}
              >
                <Text pointerEvents="none" style={{ color: LETTERING_ON_WHITE, fontSize: 13, fontWeight: "700" }}>
                  {voiceMutation.isPending || buyAffiliateVoice.isPending
                    ? `🎙️ ${creatorName} is speaking…`
                    : isAssociateAi
                      ? hasPaidVoice
                        ? `🎙️ Hear ${creatorName}`
                        : `🎙️ Voice pack $${premium.data?.affiliateVoicePriceUsd ?? "2.99"}`
                      : hasTalkTime || ownerTalkIncluded
                        ? `🎙️ Hear ${creatorName}`
                        : "🎙️ Hear this AI — buy Talk Time"}
                </Text>
                {voiceStatus ? (
                  <Text pointerEvents="none" style={{ color: colors.muted, fontSize: 11, marginTop: 4 }}>
                    {voiceStatus}
                  </Text>
                ) : null}
              </AppPressable>
            </View>
          </View>

          {awaitingPitchConsent ? (
            <View style={{ flexDirection: "row", gap: 10, paddingHorizontal: 4, paddingBottom: 6 }}>
              <Pressable
                onPress={() => {
                  setAwaitingPitchConsent(false);
                  void sendChatMessage("yes");
                }}
                style={[styles.pitchBtn, { backgroundColor: colors.primary }]}
              >
                <Text style={{ color: "#fff", fontWeight: "700" }}>Yes — show offer</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setAwaitingPitchConsent(false);
                  void sendChatMessage("no");
                }}
                style={[styles.pitchBtn, { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }]}
              >
                <Text style={{ color: colors.foreground, fontWeight: "700" }}>No thanks</Text>
              </Pressable>
            </View>
          ) : null}

          {embedded && apiReachable === false ? (
            <Text style={{ color: colors.error, fontSize: 11, paddingHorizontal: 4, paddingBottom: 6 }}>
              The website is offline, so chat cannot send.
            </Text>
          ) : null}

          {showVoiceHiveControls && !hasOfficeTools ? (
            <Pressable
              onPress={() => setShowExtras((v) => !v)}
              style={[styles.extrasToggle, { borderColor: colors.border, backgroundColor: colors.surface }]}
              hitSlop={4}
            >
              <Text style={{ color: colors.muted, fontSize: 11, fontWeight: "600" }}>
                {showExtras ? "Hide voice, hive & extras" : "Voice, hive & extras"}
              </Text>
            </Pressable>
          ) : null}

          {showVoiceHiveControls && !hasOfficeTools && showExtras ? (
            <>
              {showVoiceHiveControls && !isAssociateAi && talkLowBalance ? (
                <AiTalkLowBalanceNotice
                  millisecondsRemaining={talkMsLeft}
                  onReUp={() => {
                    setShowTalkTopUp(true);
                    setShowExtras(true);
                  }}
                />
              ) : null}
              {showTalkTopUp ? (
                <AiTalkTimePanel creatorName={creatorName} showPurchase />
              ) : null}
              {!isAssociateAi ? (
                <Pressable
                  onPress={() => setHiveMode((v) => !v)}
                  style={[
                    styles.hiveToggle,
                    { borderColor: colors.border, backgroundColor: hiveMode ? colors.primary : colors.surface },
                  ]}
                >
                  <Text style={{ color: hiveMode ? "#fff" : colors.foreground, fontSize: 12, fontWeight: "600" }}>
                    {hiveMode ? "🐝 Hive mode ON" : "🐝 Hive mode — consult peer specialists"}
                  </Text>
                </Pressable>
              ) : null}

              {!isAssociateAi ? (
                <Pressable
                  onPress={() => void (videoActive ? stopVideoTalk() : startVideoTalk())}
                  disabled={assertVideo.isPending || buyVideo.isPending}
                  style={[
                    styles.hiveToggle,
                    {
                      borderColor: colors.border,
                      backgroundColor: videoActive ? colors.primary : colors.surface,
                      marginTop: 0,
                    },
                  ]}
                >
                  <Text style={{ color: videoActive ? "#fff" : colors.foreground, fontSize: 12, fontWeight: "600" }}>
                    {videoActive ? "📹 Video talk ON" : ownerTalkIncluded ? "📹 Video talk — included (owner)" : "📹 Video talk"}
                  </Text>
                </Pressable>
              ) : null}

              {handoffs.data?.suggestions.length ? (
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 8, marginVertical: 4 }}>
                    {handoffs.data.suggestions.map((h) => (
                      <Pressable
                        key={h.targetCreatorId}
                        onPress={() => {
                          if (h.route.startsWith("/3d")) {
                            router.push("/3d-workspace" as never);
                          } else if (h.route.startsWith("/music-studio")) {
                            router.push("/music-studio" as never);
                          } else {
                            router.push({
                              pathname: "/(tabs)/ais",
                              params: { ai: h.targetCreatorId, prompt: h.prefillPrompt },
                            } as never);
                          }
                        }}
                        style={{
                          borderRadius: 16,
                          borderWidth: 1,
                          borderColor: colors.border,
                          paddingHorizontal: 12,
                          paddingVertical: 6,
                          backgroundColor: colors.surface,
                        }}
                      >
                        <Text style={{ color: colors.primary, fontSize: 11, fontWeight: "700" }}>
                          → {h.targetName}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
              ) : null}

              {supportsImageGen && showImageGen ? (
                <View style={{ paddingHorizontal: 4, paddingBottom: 6, gap: 6 }}>
                  <ChatComposerInput
                    style={[
                      styles.input,
                      {
                        color: colors.foreground,
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                      },
                    ]}
                    placeholder="Describe the image to generate…"
                    placeholderTextColor={colors.muted}
                    value={imageGenPrompt}
                    onChangeText={setImageGenPrompt}
                    maxLength={2000}
                  />
                  <Pressable
                    onPress={() => void generateImageFromPrompt()}
                    disabled={loading || imageGenMutation.isPending}
                    style={[styles.hiveToggle, { borderColor: colors.border, backgroundColor: colors.primary, marginTop: 0 }]}
                  >
                    <Text style={{ color: "#fff", fontSize: 12, fontWeight: "600" }}>
                      {imageGenMutation.isPending ? "Generating…" : "🎨 Generate image (Imagen)"}
                    </Text>
                  </Pressable>
                  {isPlatformOwner ? null : (
                  <UsageUpgradePanel
                    productId="images-imagen"
                    creatorId={creatorId}
                    title="Image credits & upgrades"
                  />
                  )}
                </View>
              ) : null}

              {pendingAttachments.length > 0 && !isPlatformOwner ? (
                <UsageUpgradePanel
                  productId="images-vision"
                  creatorId={creatorId}
                  title="Photo/PDF analysis credits"
                  compact={false}
                />
              ) : null}
            </>
          ) : null}
        </ComposerDock>
        </>
        ) : null}
      </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, minHeight: 0, overflow: "hidden" },
  rootEmbedded: { width: "100%" },
  rootPage: { flex: 0, overflow: "visible", width: "100%" },
  column: { flex: 1, minHeight: 0, overflow: "hidden" },
  columnPage: { flex: 0, overflow: "visible", width: "100%" },
  chatBody: { flex: 1, minHeight: 0, overflow: "hidden" },
  chatBodyPage: { flex: 0, overflow: "visible", width: "100%" },
  header: { paddingHorizontal: 16, paddingVertical: 12 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  headerAvatar: { fontSize: 22 },
  headerTitle: { flex: 1, fontSize: 18, fontWeight: "700", color: "#fff" },
  hiveInfo: {
    marginHorizontal: 12,
    marginBottom: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  closeButton: { padding: 4 },
  closePlaceholder: { width: 28 },
  messages: { flex: 1, minHeight: 0 },
  messagesPage: { flexGrow: 0, flexShrink: 0, minHeight: 180, maxHeight: 280 },
  messagesReading: { flex: 1, minHeight: 0 },
  messagesPageArea: { flex: 1, minHeight: 0, maxHeight: undefined },
  pageHistory: { alignSelf: "stretch", width: "100%", paddingBottom: 8 },
  messagesContent: { padding: 12, paddingBottom: 16, gap: 10 },
  messagesContentReading: { flexGrow: 1 },
  bubbleReading: { maxWidth: "100%", alignSelf: "stretch" },
  bubbleReadingLead: { flexGrow: 1, minHeight: 220 },
  typingRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 },
  bubble: { maxWidth: "88%", borderRadius: 16, padding: 12 },
  userBubble: { alignSelf: "flex-end" },
  aiBubble: { alignSelf: "flex-start", borderWidth: 1 },
  bubbleText: { fontSize: 15, lineHeight: 22 },
  hiveToggle: {
    marginHorizontal: 12,
    marginBottom: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
  },
  extrasToggle: {
    marginHorizontal: 12,
    marginBottom: 6,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
  },
  pitchBtn: {
    flex: 1,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
  },
  sendStatus: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 12,
    marginBottom: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    paddingTop: 4,
  },
  attachButton: {
    width: 52,
    height: 52,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  toolRail: {
    width: 88,
    flexShrink: 0,
    gap: 8,
  },
  railButton: {
    width: "100%",
    height: 52,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  railButtonOwner: {
    height: 44,
  },
  writingColumn: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 180,
    gap: 8,
  },
  inlineWriting: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
  },
  apiBanner: {
    marginHorizontal: 12,
    marginBottom: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  disclosureBanner: {
    marginHorizontal: 12,
    marginBottom: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    flexShrink: 0,
  },
  input: { ...CHAT_COMPOSER_INPUT },
  inputOwner: {
    minHeight: 240,
    height: 240,
    maxHeight: 480,
  },
  sendButton: { ...CHAT_COMPOSER_SEND },
  sendWide: { ...CHAT_COMPOSER_SEND, alignSelf: "stretch", width: "100%" },
  sendOwner: {
    minHeight: 44,
    paddingVertical: 10,
  },
  hiveToggleOwner: {
    paddingVertical: 4,
    marginBottom: 0,
  },
  sendLabel: { color: "#fff", fontWeight: "700", fontSize: 16 },
});
