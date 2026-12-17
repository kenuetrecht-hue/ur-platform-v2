import React, { useState, useRef, useCallback } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { useColors } from "@/hooks/use-colors";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/lib/auth-context";
import { usePlatformOwner } from "@/lib/use-platform-owner";
import { AI_CHAT_OWNER_HISTORY_TURNS, AI_CHAT_OWNER_MESSAGE_MAX } from "@/lib/ai-chat-limits";
import { useOverlapInsets } from "@/hooks/use-overlap-insets";
import { LAYOUT_OVERLAP } from "@/lib/layout-overlap";
import { useAiChatSync, type SyncedChatMessage } from "@/hooks/use-ai-chat-sync";
import { useConversationEndNotice } from "@/hooks/use-conversation-end-notice";
import { useAiChatOutbox } from "@/hooks/use-ai-chat-outbox";
import { VoicePromptMicButton } from "@/components/voice-prompt-mic-button";
import { AppPressable } from "@/components/app-pressable";
import { ChatSideComposer, chatRailButtonStyle } from "@/components/chat-side-composer";
import { MarkdownMessage, SpokenReplyText } from "@/components/markdown-message";
import { AiChatMessageMedia } from "@/components/ai-chat-message-media";
import { ChatAttachButtons, ChatPendingAttachments } from "@/components/chat-attachment-bar";
import {
  chatAttachmentCaption,
  chatAttachmentPayload,
  type PickedChatAttachment,
} from "@/lib/chat-attachment-picker";
import type { ChatMessageAttachmentPreview } from "@/lib/chat-attachment-types";
import { CHAT_PHOTO_LOOK_MESSAGE, CHAT_PHOTO_SIGN_IN_MESSAGE } from "@/lib/chat-photo-send";
import { refreshChatAccessToken } from "@/lib/refresh-chat-session";
import { plainAiSendFailure } from "@/lib/chat-send-notice";
import { ChatRecoveryBar } from "@/components/chat-recovery-bar";
import { ChatTextSizeBar, useChatReadingSize } from "@/components/chat-text-size-bar";
import { CHAT_READING_COMPOSER_HEIGHT } from "@/lib/chat-reading-size";
import { markdownToSpeech } from "@/lib/safe-markdown";
import { mergeUnsavedChatTail } from "@/lib/merge-unsaved-chat-tail";
import { ComposerDock } from "@/components/composer-dock";
import { ChatComposerInput } from "@/components/chat-composer-input";
import { CHAT_COMPOSER_INPUT, CHAT_COMPOSER_SEND } from "@/lib/chat-composer-layout";
import { playExclusiveAudio, stopExclusiveAudio } from "@/lib/exclusive-audio-player";
import { speakText } from "@/lib/azure-tts-service";
import { newestConversationFirst } from "@/lib/chat-newest-first";
import { useScrollChatToNewest } from "@/hooks/use-scroll-chat-to-newest";

type LanguageMode = "chat" | "translate" | "learn" | "drill";

interface ChatMessage {
  id?: string;
  role: "user" | "ai";
  text: string;
  pending?: boolean;
  attachments?: ChatMessageAttachmentPreview[];
}

interface LanguageAIInterfaceProps {
  onClose?: () => void;
  pageScroll?: boolean;
  /** The conversation is the page. Scroll the whole page, not a short box. */
  scrollAsPage?: boolean;
  /** When false, the mic and Send sit on this screen instead of above the tab bar. */
  reserveTabBar?: boolean;
}

const POPULAR_LANGUAGES = [
  "Spanish",
  "French",
  "German",
  "Japanese",
  "Mandarin Chinese",
  "Arabic",
  "Portuguese",
  "Korean",
  "Hindi",
  "Italian",
];

const LEARN_LEVELS = ["beginner", "intermediate", "advanced"] as const;

export function LanguageAIInterface({ onClose, pageScroll = false, scrollAsPage = false, reserveTabBar = true }: LanguageAIInterfaceProps) {
  const colors = useColors();
  const overlap = useOverlapInsets({
    reserveTabBar,
    headerChromeHeight: reserveTabBar ? LAYOUT_OVERLAP.AIS_TAB_CHROME_HEIGHT + 100 : 0,
  });
  const { isAuthenticated } = useAuth();
  const { isPlatformOwner } = usePlatformOwner();
  const languageMessageMax = isPlatformOwner ? AI_CHAT_OWNER_MESSAGE_MAX : 4000;
  const languageHistoryTurns = isPlatformOwner ? AI_CHAT_OWNER_HISTORY_TURNS : 12;
  const subAccess = trpc.aiSubscription.getAccess.useQuery(
    { creatorId: "linguamate" },
    { enabled: isAuthenticated },
  );
  const canChat = !isAuthenticated ? false : Boolean(subAccess.data?.hasAccess);
  const [mode, setMode] = useState<LanguageMode>("chat");
  const [targetLanguage, setTargetLanguage] = useState("Spanish");
  const [learnLevel, setLearnLevel] =
    useState<(typeof LEARN_LEVELS)[number]>("beginner");
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "ai",
      text: "¡Hola! I'm LinguaMate — your Universal Language Translator & Teacher. I understand 100+ languages. Switch modes above to translate, learn, or chat freely in any language.",
    },
  ]);
  const [inputText, setInputText] = useState("");
  const [pendingAttachments, setPendingAttachments] = useState<PickedChatAttachment[]>([]);
  const [attachNote, setAttachNote] = useState<string | null>(null);
  const [textFocusNonce, setTextFocusNonce] = useState(0);
  const [speechHint, setSpeechHint] = useState<string | null>(null);
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [sendStatus, setSendStatus] = useState<string | null>(null);
  const [composerFocused, setComposerFocused] = useState(false);
  const [pinReading, setPinReading] = useState(false);
  const [historyOnPage, setHistoryOnPage] = useState(false);
  const readingSize = useChatReadingSize();
  const readingLayout =
    (pinReading || loading || messages.some((message) => message.role === "user")) && !composerFocused;
  const loadingRef = useRef(false);
  const hadExchangeRef = useRef(false);
  useConversationEndNotice("linguamate", hadExchangeRef);
  const { ref: scrollViewRef, scrollToNewest: scrollToBottom } = useScrollChatToNewest(
    messages.length + (loading ? 1 : 0),
  );

  const applySyncedMessages = useCallback(
    (synced: SyncedChatMessage[]) => {
      if (loadingRef.current || synced.length === 0) return;
      setMessages((prev) =>
        mergeUnsavedChatTail(
          prev.map((message, index) => ({
            ...message,
            id: message.id ?? `local-${index}`,
          })),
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
    creatorId: "linguamate",
    enabled: isAuthenticated && canChat && mode === "chat",
    onSync: applySyncedMessages,
  });

  const { enqueue: enqueueOutbox } = useAiChatOutbox({
    creatorId: "linguamate",
    enabled: isAuthenticated && canChat && mode === "chat",
    onFlushed: () => void refetchChatThread(),
  });

  const chatMutation = trpc.aiLanguage.chat.useMutation();
  const translateMutation = trpc.aiLanguage.translate.useMutation();
  const teachMutation = trpc.aiLanguage.teach.useMutation();
  const voiceMutation = trpc.aiCreators.synthesizeVoice.useMutation();

  const buildHistory = useCallback(
    () =>
      messages
        .filter((m) => m.role === "user" || m.role === "ai")
        .slice(-languageHistoryTurns)
        .map((m) => ({
          role: m.role === "ai" ? ("assistant" as const) : ("user" as const),
          content: m.text,
        })),
    [messages, languageHistoryTurns],
  );

  const sendMessage = useCallback(
    async (rawText: string, options?: { speak?: boolean; withAttachments?: boolean }) => {
      const attachmentsToSend = options?.withAttachments === false ? [] : pendingAttachments;
      const userMessage = rawText.trim().slice(0, languageMessageMax);
      if ((!userMessage && attachmentsToSend.length === 0) || loading || !canChat) return;
      setPinReading(true);
      setComposerFocused(false);
      const displayText = chatAttachmentCaption(attachmentsToSend, userMessage);
      const messageForApi = userMessage || CHAT_PHOTO_LOOK_MESSAGE;

      loadingRef.current = true;
      setLoading(true);
      const clearedInput = rawText === inputText;
      if (clearedInput) setInputText("");

      if (mode === "chat" && isAuthenticated && !chatSyncConnected) {
        if (attachmentsToSend.length > 0) {
          if (clearedInput) setInputText(rawText.slice(0, languageMessageMax));
          setAttachNote("The photo stays in the chat box. Send it when you're back online.");
          loadingRef.current = false;
          setLoading(false);
          return;
        }
        const item = await enqueueOutbox({
          creatorId: "linguamate",
          message: userMessage,
          channel: "language",
          targetLanguage,
        });
        setMessages((prev) => [
          ...prev,
          { role: "user", text: userMessage, id: item.id, pending: true },
        ]);
        loadingRef.current = false;
        setLoading(false);
        scrollToBottom();
        return;
      }

      const signedIn = await refreshChatAccessToken();
      if (!signedIn) {
        if (clearedInput) setInputText(rawText.slice(0, languageMessageMax));
        setSendStatus(
          attachmentsToSend.length > 0
            ? CHAT_PHOTO_SIGN_IN_MESSAGE
            : "Your sign-in expired. Sign in again, then press Send. Your question stays in the box.",
        );
        loadingRef.current = false;
        setLoading(false);
        return;
      }
      if (attachmentsToSend.length > 0) {
        setPendingAttachments([]);
        setAttachNote(null);
      }
      setSendStatus(null);
      hadExchangeRef.current = true;
      setMessages((prev) => [
        ...prev,
        {
          role: "user",
          text: displayText,
          attachments: attachmentsToSend.map((file) => ({
            mimeType: file.mimeType,
            previewUri: file.previewUri,
            fileName: file.fileName,
          })),
        },
      ]);

      try {
        let reply = "";
        const attachmentPayload = attachmentsToSend.length
          ? chatAttachmentPayload(attachmentsToSend)
          : undefined;

        if (mode === "translate") {
          const result = await translateMutation.mutateAsync({
            text: messageForApi,
            targetLanguage,
            attachments: attachmentPayload,
          });
          reply = result.translation;
        } else if (mode === "learn") {
          const result = await teachMutation.mutateAsync({
            targetLanguage,
            level: learnLevel,
            mode: "lesson",
            userMessage: messageForApi,
            history: buildHistory(),
            attachments: attachmentPayload,
          });
          reply = result.lesson;
        } else {
          const result = await chatMutation.mutateAsync({
            message: messageForApi,
            history: buildHistory(),
            targetLanguage: targetLanguage || undefined,
            attachments: attachmentPayload,
          });
          reply = result.reply;
          void refetchChatThread();
        }

        setMessages((prev) => [...prev, { role: "ai", text: reply }]);
        if (options?.speak && reply.trim()) {
          const spoken = markdownToSpeech(reply).slice(0, 1200);
          setVoiceStatus("Speaking the answer…");
          try {
            await speakText(spoken);
            setVoiceStatus("Playback finished.");
          } catch {
            setVoiceStatus("Answer is on screen. Tap Hear to play it.");
          }
        }
      } catch (error) {
        if (attachmentsToSend.length > 0) setPendingAttachments(attachmentsToSend);
        if (clearedInput) setInputText(rawText.slice(0, languageMessageMax));
        setSendStatus(plainAiSendFailure(error));
      } finally {
        loadingRef.current = false;
        setLoading(false);
        scrollToBottom();
      }
    },
    [
      buildHistory,
      chatMutation,
      chatSyncConnected,
      enqueueOutbox,
      inputText,
      isAuthenticated,
      learnLevel,
      loading,
      mode,
      refetchChatThread,
      scrollToBottom,
      targetLanguage,
      teachMutation,
      translateMutation,
      canChat,
      pendingAttachments,
      speakText,
      languageMessageMax,
    ],
  );

  const startLesson = (language: string) => {
    setTargetLanguage(language);
    setMode("learn");
    void sendMessage(`Start a ${learnLevel} lesson in ${language} with essential travel phrases.`, {
      withAttachments: false,
    });
  };

  const [drillExpected, setDrillExpected] = useState("Buenos días, ¿cómo está usted?");
  const [drillHeard, setDrillHeard] = useState("");
  const scoreSpoken = trpc.specialistTools.scoreSpokenDrill.useMutation();

  const modePlaceholder: Record<LanguageMode, string> = {
    chat: "Ask in any language — I'll understand and respond...",
    translate: "Type text to translate (any language)...",
    learn: "Ask for a lesson, practice, or conversation drill...",
    drill: "Type or dictate what you said...",
  };

  return (
    <KeyboardAvoidingView
      style={[styles.root, pageScroll && styles.rootPage]}
      behavior={overlap.keyboardBehavior}
      keyboardVerticalOffset={overlap.keyboardVerticalOffset}
    >
      <View style={[styles.header, { backgroundColor: "#0d9488" }]}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.headerTitle}>🌍 LinguaMate</Text>
            <Text style={styles.headerSubtitle}>
              Translator & Teacher · 100+ languages
            </Text>
          </View>
          {onClose ? (
            <TouchableOpacity onPress={onClose} style={styles.closeButton}>
              <Text style={styles.headerTitle}>✕</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        <View style={styles.modeRow}>
          {(["chat", "translate", "learn", "drill"] as LanguageMode[]).map((m) => (
            <TouchableOpacity
              key={m}
              onPress={() => setMode(m)}
              style={[
                styles.modeChip,
                mode === m && styles.modeChipActive,
              ]}
            >
              <Text
                style={[
                  styles.modeChipText,
                  mode === m && styles.modeChipTextActive,
                ]}
              >
                {m === "chat" ? "Chat" : m === "translate" ? "Translate" : m === "learn" ? "Learn" : "Drill"}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <View style={[styles.languageBar, { borderBottomColor: colors.border }]}>
        <Text style={[styles.languageLabel, { color: colors.muted }]}>
          {mode === "translate" ? "Translate to" : "Focus language"}
        </Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.languageChips}>
            {POPULAR_LANGUAGES.map((lang) => (
              <TouchableOpacity
                key={lang}
                onPress={() => setTargetLanguage(lang)}
                style={[
                  styles.langChip,
                  {
                    backgroundColor:
                      targetLanguage === lang ? "#0d9488" : colors.surface,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Text
                  style={{
                    color: targetLanguage === lang ? "#fff" : colors.foreground,
                    fontSize: 12,
                    fontWeight: "600",
                  }}
                >
                  {lang}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </ScrollView>

        {mode === "learn" ? (
          <View style={styles.levelRow}>
            {LEARN_LEVELS.map((level) => (
              <TouchableOpacity
                key={level}
                onPress={() => setLearnLevel(level)}
                style={[
                  styles.levelChip,
                  {
                    backgroundColor:
                      learnLevel === level ? colors.primary : colors.surface,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Text
                  style={{
                    color: learnLevel === level ? "#fff" : colors.foreground,
                    fontSize: 11,
                    fontWeight: "600",
                    textTransform: "capitalize",
                  }}
                >
                  {level}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}
      </View>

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
          styles.messagesScroll,
          scrollAsPage && { flex: 1, minHeight: 0 },
          !scrollAsPage && pageScroll && !readingLayout && styles.messagesScrollPage,
          readingLayout && { flex: 1, minHeight: 0 },
        ]}
        contentContainerStyle={[
          styles.messagesContent,
          readingLayout && { flexGrow: 1 },
          { paddingBottom: 16 + overlap.scrollPaddingBottom },
        ]}
        keyboardShouldPersistTaps="handled"
        nestedScrollEnabled
        showsVerticalScrollIndicator
      >
        {scrollAsPage && historyOnPage ? (
          <View testID="ai-chat-history-list">
            {messages.map((message, index) => (
              <Text
                key={`page-history-${message.id ?? index}`}
                style={{ color: colors.foreground, fontSize: readingSize.fontSize, lineHeight: Math.round(readingSize.fontSize * 1.45), paddingVertical: 6 }}
              >
                {message.role === "user" ? "You" : "LinguaMate"}: {message.text}
              </Text>
            ))}
          </View>
        ) : null}
        {loading ? (
          <View style={styles.messageRowAi}>
            <View
              style={[
                styles.messageBubble,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  borderWidth: 1,
                },
              ]}
            >
              <ActivityIndicator color="#0d9488" />
              <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "700", marginTop: 8 }}>
                Working on your question…
              </Text>
            </View>
          </View>
        ) : null}
        {newestConversationFirst(messages).map((msg, idx) => (
          <View
            key={idx}
            style={[
              styles.messageRow,
              msg.role === "user" ? styles.messageRowUser : styles.messageRowAi,
            ]}
          >
            <View
              style={[
                styles.messageBubble,
                msg.role === "user"
                  ? { backgroundColor: "#0d9488" }
                  : {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                      borderWidth: 1,
                    },
                (readingLayout || scrollAsPage) && { maxWidth: "100%", alignSelf: "stretch" },
                (readingLayout || scrollAsPage) && idx === 0 && { flexGrow: 1 },
              ]}
            >
              {msg.role === "ai" ? (
                <SpokenReplyText text={msg.text} color={colors.foreground} fontSize={readingSize.fontSize} />
              ) : (
                <MarkdownMessage text={msg.text} color="#fff" fontSize={readingSize.fontSize} />
              )}
              <AiChatMessageMedia attachments={msg.attachments} text={msg.text} />
            </View>
          </View>
        ))}
      </ScrollView>

      {messages.length <= 2 && mode === "learn" ? (
        <View style={[styles.quickActions, { borderTopColor: colors.border }]}>
          <Text style={[styles.quickActionsLabel, { color: colors.muted }]}>
            START A LESSON
          </Text>
          <View style={styles.quickActionsRow}>
            {["Spanish", "French", "Japanese", "Arabic"].map((lang) => (
              <TouchableOpacity
                key={lang}
                onPress={() => startLesson(lang)}
                disabled={loading}
                style={[
                  styles.quickActionChip,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    opacity: loading ? 0.6 : 1,
                  },
                ]}
              >
                <Text style={[styles.quickActionText, { color: colors.foreground }]}>
                  {lang}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      ) : null}

      <ChatRecoveryBar
        creatorId="linguamate"
        creatorName="LinguaMate"
        historyOnPage={scrollAsPage}
        onHistoryOpen={setHistoryOnPage}
        status={loading ? (sendStatus ?? "Working on your question…") : sendStatus}
        loading={loading}
        messages={messages.map((message, index) => ({
          id: message.id ?? `lingua-${index}`,
          role: message.role,
          text: message.text,
        }))}
        onRetry={() => void sendMessage(inputText)}
        onStatus={setSendStatus}
        onCleared={() => {
          setPinReading(false);
          setMessages([
            {
              role: "ai",
              text: "¡Hola! I'm LinguaMate — your Universal Language Translator & Teacher. I understand 100+ languages. Switch modes above to translate, learn, or chat freely in any language.",
            },
          ]);
          void refetchChatThread();
        }}
      />
      {mode === "drill" ? (
        <ComposerDock paddingBottom={overlap.dockPaddingBottom} style={{ gap: 8 }}>
          <Text style={[styles.inputHint, { color: colors.muted }]}>
            Practice score from the words you type or dictate — not a medical speech diagnosis.
          </Text>
          <ChatComposerInput
            style={[
              styles.textInput,
              {
                backgroundColor: colors.background,
                borderColor: colors.border,
                color: colors.foreground,
              },
            ]}
            placeholder="Target phrase"
            placeholderTextColor={colors.muted}
            value={drillExpected}
            onChangeText={setDrillExpected}
            maxLength={400}
            editable={canChat}
          />
          <ChatSideComposer
            send={
          <TouchableOpacity
            onPress={() =>
              scoreSpoken.mutate({
                expected: drillExpected.trim(),
                transcript: drillHeard.trim(),
              })
            }
            disabled={!canChat || scoreSpoken.isPending || !drillExpected.trim() || !drillHeard.trim()}
            style={[
              styles.sendButton,
              {
                backgroundColor: "#0d9488",
                opacity:
                  !canChat || scoreSpoken.isPending || !drillExpected.trim() || !drillHeard.trim() ? 0.5 : 1,
                alignSelf: "stretch",
                width: "100%",
              },
            ]}
          >
            <Text style={styles.sendButtonText}>Score</Text>
          </TouchableOpacity>
            }
          >
          <ChatComposerInput
            style={[
              styles.textInput,
              {
                backgroundColor: colors.background,
                borderColor: colors.border,
                color: colors.foreground,
              },
            ]}
            placeholder={modePlaceholder.drill}
            placeholderTextColor={colors.muted}
            value={drillHeard}
            onChangeText={setDrillHeard}
            maxLength={400}
            editable={canChat}
          />
          </ChatSideComposer>
          {scoreSpoken.data ? (
            <Text style={[styles.inputHint, { color: colors.foreground }]}>
              {scoreSpoken.data.score}/100 · missed {scoreSpoken.data.missed.join(", ") || "none"} ·{" "}
              {scoreSpoken.data.note}
            </Text>
          ) : null}
        </ComposerDock>
      ) : (
      <ComposerDock paddingBottom={overlap.dockPaddingBottom}>
        <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 17, marginBottom: 6 }}>
          Text or tap Talk (🎤). Mic uses your text pass. After a reply, tap Hear — that uses Talk Time.
        </Text>
        <AppPressable
          testID="ai-talk-hear"
          onPress={async () => {
            const lastAi = [...messages].reverse().find((m) => m.role === "ai");
            if (!lastAi) return;
            stopExclusiveAudio();
            setVoiceStatus("Speaking…");
            try {
              const res = await voiceMutation.mutateAsync({
                creatorId: "linguamate",
                text: markdownToSpeech(lastAi.text).slice(0, 1200),
              });
              if (res.success && res.audioUrl) {
                try {
                  await playExclusiveAudio(res.audioUrl);
                } catch {
                  await speakText(lastAi.text);
                }
              } else {
                await speakText(lastAi.text);
                setVoiceStatus(res.error ?? "Playback finished (device voice).");
                return;
              }
              setVoiceStatus("Playback finished.");
            } catch (error) {
              if (error instanceof Error && /abort/i.test(error.message)) {
                setVoiceStatus("Stopped.");
                return;
              }
              setVoiceStatus(error instanceof Error ? error.message : "Voice failed");
            }
          }}
          disabled={voiceMutation.isPending || loading || !canChat}
          style={{
            borderWidth: 1,
            borderColor: colors.primary,
            borderRadius: 10,
            paddingVertical: 10,
            paddingHorizontal: 12,
            marginBottom: 8,
            backgroundColor: colors.background,
          }}
        >
          <Text pointerEvents="none" style={{ color: colors.foreground, fontWeight: "700", fontSize: 13 }}>
            {voiceMutation.isPending ? "🎙️ LinguaMate is speaking…" : "🎙️ Hear LinguaMate"}
          </Text>
        </AppPressable>
        {voiceStatus ? (
          <Text style={{ color: colors.muted, fontSize: 11, marginBottom: 6 }}>{voiceStatus}</Text>
        ) : null}
        {speechHint ? (
          <Text style={{ color: colors.muted, fontSize: 11, marginBottom: 6 }}>{speechHint}</Text>
        ) : null}
        {attachNote ? (
          <Text style={{ color: colors.muted, fontSize: 11, marginBottom: 6 }}>{attachNote}</Text>
        ) : null}
        <ChatPendingAttachments
          pending={pendingAttachments}
          onRemove={(index) => setPendingAttachments((prev) => prev.filter((_, idx) => idx !== index))}
        />
        <ChatSideComposer
          tools={
            <>
          <ChatAttachButtons
            disabled={loading || !canChat}
            count={pendingAttachments.length}
            buttonStyle={chatRailButtonStyle}
            onPicked={(picked) => {
              setPendingAttachments((prev) => [...prev, ...picked].slice(0, 2));
              setAttachNote("It's in the chat box. Add a note if you want, then tap Send.");
            }}
            onError={setAttachNote}
          />
          <AppPressable
            testID="ai-text-button"
            accessibilityLabel="Text"
            onPress={() => setTextFocusNonce((n) => n + 1)}
            disabled={!canChat}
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
            creatorId="linguamate"
            labeled
            fullWidth
            disabled={loading || !canChat}
            onBeforeListen={() => {
              stopExclusiveAudio();
              setVoiceStatus("Mic on — AI voice stopped so it does not echo.");
            }}
            onTranscript={(text, hint) => {
              if (text) setInputText(text.slice(0, languageMessageMax));
              setSpeechHint(hint || null);
            }}
            onSpokenQuestion={(question) => {
              setInputText("");
              void sendMessage(question, { speak: true });
            }}
          />
            </>
          }
          send={
          <AppPressable
            testID="ai-chat-send"
            onPress={() => void sendMessage(inputText)}
            disabled={loading || (!inputText.trim() && pendingAttachments.length === 0) || !canChat}
            style={[
              styles.sendButton,
              {
                backgroundColor: "#0d9488",
                opacity: loading || (!inputText.trim() && pendingAttachments.length === 0) || !canChat ? 0.5 : 1,
                alignSelf: "stretch",
                width: "100%",
              },
            ]}
          >
            <Text pointerEvents="none" style={styles.sendButtonText}>
              Send
            </Text>
          </AppPressable>
          }
        >
          <ChatComposerInput
            frameHeight={scrollAsPage ? undefined : readingLayout ? CHAT_READING_COMPOSER_HEIGHT : undefined}
            rows={scrollAsPage ? undefined : readingLayout ? 3 : undefined}
            webClassName={scrollAsPage ? "ur-chat-composer-page" : undefined}
            style={[
              styles.textInput,
              {
                backgroundColor: colors.background,
                borderColor: colors.border,
                color: colors.foreground,
                fontSize: readingSize.fontSize,
              },
            ]}
            placeholder={modePlaceholder[mode]}
            placeholderTextColor={colors.muted}
            value={inputText}
            onChangeText={setInputText}
            focusNonce={textFocusNonce}
            onFocus={() => setComposerFocused(true)}
            onBlur={() => setComposerFocused(false)}
            maxLength={languageMessageMax}
            editable={!loading && canChat}
            onSubmitEditing={() => void sendMessage(inputText)}
          />
        </ChatSideComposer>
        <Text style={[styles.inputHint, { color: colors.muted }]}>
          {canChat
            ? "Gemini 1.5 Flash · speaks & understands 100+ languages"
            : "Subscribe to LinguaMate above to start translating and learning."}
        </Text>
      </ComposerDock>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    minHeight: 0,
    width: "100%",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.08)",
  },
  rootPage: {
    flex: 0,
    overflow: "visible",
  },
  header: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 10,
    flexShrink: 0,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#fff",
  },
  headerSubtitle: {
    fontSize: 12,
    color: "rgba(255,255,255,0.9)",
    marginTop: 2,
  },
  closeButton: {
    padding: 4,
  },
  modeRow: {
    flexDirection: "row",
    gap: 8,
  },
  modeChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.15)",
  },
  modeChipActive: {
    backgroundColor: "#fff",
  },
  modeChipText: {
    fontSize: 12,
    fontWeight: "700",
    color: "rgba(255,255,255,0.9)",
  },
  modeChipTextActive: {
    color: "#0d9488",
  },
  languageBar: {
    flexShrink: 0,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    gap: 6,
  },
  languageLabel: {
    fontSize: 10,
    fontWeight: "600",
    letterSpacing: 0.5,
  },
  languageChips: {
    flexDirection: "row",
    gap: 6,
    paddingVertical: 2,
  },
  langChip: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  levelRow: {
    flexDirection: "row",
    gap: 6,
    marginTop: 4,
  },
  levelChip: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  messagesScroll: {
    flex: 1,
    minHeight: 0,
  },
  messagesScrollPage: {
    flexGrow: 0,
    flexShrink: 0,
    minHeight: 180,
    maxHeight: 280,
  },
  messagesContent: {
    padding: 16,
    gap: 12,
    flexGrow: 1,
  },
  messageRow: {
    width: "100%",
  },
  messageRowUser: {
    alignItems: "flex-end",
  },
  messageRowAi: {
    alignItems: "flex-start",
  },
  messageBubble: {
    maxWidth: "90%",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  messageText: {
    fontSize: 15,
    lineHeight: 22,
    flexShrink: 1,
  },
  quickActions: {
    flexShrink: 0,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderTopWidth: 1,
    gap: 8,
  },
  quickActionsLabel: {
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: 0.5,
  },
  quickActionsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  quickActionChip: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  quickActionText: {
    fontSize: 12,
    fontWeight: "600",
  },
  inputArea: {
    flexShrink: 0,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
    borderTopWidth: 1,
    gap: 8,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
  },
  textInput: {
    ...CHAT_COMPOSER_INPUT,
  },
  sendButton: {
    ...CHAT_COMPOSER_SEND,
    minWidth: 52,
  },
  sendButtonText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "800",
  },
  inputHint: {
    fontSize: 11,
    lineHeight: 16,
  },
});
