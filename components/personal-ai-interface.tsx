import React, { useState, useRef, useCallback } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
  Pressable,
  Platform,
} from "react-native";
import { useColors } from "@/hooks/use-colors";
import { trpc } from "@/lib/trpc";
import { speakText } from "@/lib/azure-tts-service";
import { useAiChatSync, type SyncedChatMessage } from "@/hooks/use-ai-chat-sync";
import { useConversationEndNotice } from "@/hooks/use-conversation-end-notice";
import { spokenIdentityLine } from "@/lib/platform-disclosure-copy";
import { useAiChatOutbox } from "@/hooks/use-ai-chat-outbox";
import { useAuth } from "@/lib/auth-context";
import { VoicePromptMicButton } from "@/components/voice-prompt-mic-button";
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
import { newestConversationFirst } from "@/lib/chat-newest-first";
import { useScrollChatToNewest } from "@/hooks/use-scroll-chat-to-newest";
import { playExclusiveAudio, stopExclusiveAudio, unlockWebAudio } from "@/lib/exclusive-audio-player";

interface ChatMessage {
  id?: string;
  role: "user" | "ai";
  text: string;
  pending?: boolean;
  attachments?: ChatMessageAttachmentPreview[];
}

interface PersonalAIInterfaceProps {
  creatorId: string;
  onClose?: () => void;
  compact?: boolean;
  quickActions?: string[];
  welcomeMessage?: string;
}

export function PersonalAIInterface({
  creatorId = "contentmate",
  onClose,
  compact = false,
  quickActions,
  welcomeMessage,
}: PersonalAIInterfaceProps) {
  const colors = useColors();
  const { isAuthenticated } = useAuth();
  const defaultWelcome =
    welcomeMessage ??
    `${spokenIdentityLine("ContentMate")} How can I help you today?`;
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "ai",
      text: defaultWelcome,
    },
  ]);
  const [inputText, setInputText] = useState("");
  const [pendingAttachments, setPendingAttachments] = useState<PickedChatAttachment[]>([]);
  const [attachNote, setAttachNote] = useState<string | null>(null);
  const [textFocusNonce, setTextFocusNonce] = useState(0);
  const [loading, setLoading] = useState(false);
  const [sendStatus, setSendStatus] = useState<string | null>(null);
  const [composerFocused, setComposerFocused] = useState(false);
  const [pinReading, setPinReading] = useState(false);
  const readingSize = useChatReadingSize();
  const readingLayout =
    (pinReading || loading || messages.some((message) => message.role === "user")) && !composerFocused;
  const loadingRef = useRef(false);
  const hadExchangeRef = useRef(false);
  useConversationEndNotice(creatorId, hadExchangeRef);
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
    creatorId,
    enabled: isAuthenticated,
    onSync: applySyncedMessages,
  });

  const { enqueue: enqueueOutbox } = useAiChatOutbox({
    creatorId,
    enabled: isAuthenticated,
    onFlushed: () => void refetchChatThread(),
  });

  const chatMutation = trpc.aiCreators.sendMessage.useMutation();
  const voiceMutation = trpc.aiCreators.synthesizeVoice.useMutation();
  const premium = trpc.partnerDashboard.premiumMediaStatus.useQuery();
  const buyVoice = trpc.partnerDashboard.purchaseCreatorVoice.useMutation({
    onSuccess: () => void premium.refetch(),
  });
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);
  const [speechHint, setSpeechHint] = useState<string | null>(null);
  const deskName = creatorId === "platform-business-steward-ai" ? "Business Steward" : "ContentMate";

  const sendChatMessage = useCallback(
    async (rawText: string, options?: { speak?: boolean; withAttachments?: boolean }) => {
      const attachmentsToSend = options?.withAttachments === false ? [] : pendingAttachments;
      const userMessage = rawText.trim().slice(0, 2000);
      if ((!userMessage && attachmentsToSend.length === 0) || loading) return;
      setPinReading(true);
      setComposerFocused(false);
      const displayText = chatAttachmentCaption(attachmentsToSend, userMessage);
      const messageForApi = userMessage || CHAT_PHOTO_LOOK_MESSAGE;

      loadingRef.current = true;
      setLoading(true);
      unlockWebAudio();
      const clearedInput = rawText === inputText;
      if (clearedInput) {
        setInputText("");
      }

      if (isAuthenticated && !chatSyncConnected) {
        if (attachmentsToSend.length > 0) {
          if (clearedInput) setInputText(rawText.slice(0, 2000));
          setAttachNote("The photo stays in the chat box. Send it when you're back online.");
          loadingRef.current = false;
          setLoading(false);
          return;
        }
        const item = await enqueueOutbox({
          creatorId,
          message: userMessage,
          channel: "creators",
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
        if (clearedInput) setInputText(rawText.slice(0, 2000));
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
        const history = messages
          .filter((m) => m.role === "user" || m.role === "ai")
          .slice(-10)
          .map((m) => ({
            role: m.role === "ai" ? ("assistant" as const) : ("user" as const),
            content: m.text,
          }));

        const result = await chatMutation.mutateAsync({
          creatorId,
          message: messageForApi,
          history,
          attachments: attachmentsToSend.length ? chatAttachmentPayload(attachmentsToSend) : undefined,
        });

        setMessages((prev) => [...prev, { role: "ai", text: result.reply }]);
        void refetchChatThread();
        const spoken = markdownToSpeech(result.reply).slice(0, 1200);
        const canStudioVoice = Boolean(premium.data?.creatorVoice || buyVoice.isSuccess);
        if (spoken && (options?.speak || canStudioVoice)) {
          setVoiceStatus("Reply ready — speaking it now.");
          try {
            if (canStudioVoice && Platform.OS === "web") {
              const res = await voiceMutation.mutateAsync({
                creatorId,
                text: spoken,
              });
              if (res.success && res.audioUrl) {
                try {
                  await playExclusiveAudio(res.audioUrl);
                } catch {
                  await speakText(spoken);
                }
              } else {
                await speakText(spoken);
              }
            } else {
              await speakText(spoken);
            }
            setVoiceStatus("Playback finished.");
          } catch (error) {
            if (!(error instanceof Error && /abort/i.test(error.message))) {
              setVoiceStatus(error instanceof Error ? error.message : "Voice failed");
            }
          }
        } else {
          setVoiceStatus("Reply ready — tap Hear to play it.");
        }
      } catch (error) {
        if (attachmentsToSend.length > 0) setPendingAttachments(attachmentsToSend);
        if (clearedInput) setInputText(rawText.slice(0, 2000));
        setSendStatus(plainAiSendFailure(error));
      } finally {
        loadingRef.current = false;
        setLoading(false);
        scrollToBottom();
      }
    },
    [buyVoice.isSuccess, chatMutation, chatSyncConnected, creatorId, enqueueOutbox, inputText, isAuthenticated, loading, messages, pendingAttachments, premium.data?.creatorVoice, refetchChatThread, scrollToBottom, voiceMutation],
  );

  const handleSendMessage = () => {
    void sendChatMessage(inputText);
  };

  const handleQuickAction = (action: string) => {
    void sendChatMessage(action, { withAttachments: false });
  };

  const handleVoiceReply = async () => {
    const lastAi = [...messages].reverse().find((m) => m.role === "ai");
    if (!lastAi) return;
    if (!premium.data?.creatorVoice && !buyVoice.isSuccess) {
      buyVoice.mutate(undefined, {
        onSuccess: () => void handleVoiceReply(),
      });
      return;
    }
    stopExclusiveAudio();
    setVoiceStatus("Speaking…");
    try {
      if (Platform.OS === "web") {
        const res = await voiceMutation.mutateAsync({
          creatorId,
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
      } else {
        await speakText(lastAi.text);
      }
      setVoiceStatus("Playback finished.");
    } catch (e) {
      if (e instanceof Error && /abort/i.test(e.message)) {
        setVoiceStatus("Stopped.");
        return;
      }
      setVoiceStatus(e instanceof Error ? e.message : "Voice failed");
    }
  };

  const hasVoice =
    Boolean(premium.data?.creatorVoice) ||
    buyVoice.isSuccess;

  return (
    <View style={[styles.root, compact && styles.rootCompact]}>
      <View style={[styles.header, { backgroundColor: colors.primary }]}>
        <View style={styles.headerRow}>
          <Text style={styles.headerTitle}>ContentMate</Text>
          {onClose ? (
            <TouchableOpacity onPress={onClose} style={styles.closeButton}>
              <Text style={styles.headerTitle}>✕</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        <Text style={styles.headerSubtitle}>Your multilingual AI content assistant</Text>
      </View>

      <ChatTextSizeBar
        onSmaller={readingSize.smaller}
        onBigger={readingSize.bigger}
        canSmaller={readingSize.canSmaller}
        canBigger={readingSize.canBigger}
      />
      <ScrollView
        ref={scrollViewRef}
        {...(Platform.OS === "web" ? { className: "ur-page-scroll ur-chat-page" } : null)}
        style={[styles.messagesScroll, { flex: 1, minHeight: 0 }]}
        contentContainerStyle={[styles.messagesContent, readingLayout && { flexGrow: 1 }]}
        keyboardShouldPersistTaps="handled"
        nestedScrollEnabled
        showsVerticalScrollIndicator
      >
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
              <ActivityIndicator color={colors.primary} />
              <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "700", marginTop: 8 }}>
                Working on your question…
              </Text>
            </View>
          </View>
        ) : null}
        {newestConversationFirst(messages).map((msg, idx) => (
          <View
            key={msg.id ?? idx}
            style={[
              styles.messageRow,
              msg.role === "user" ? styles.messageRowUser : styles.messageRowAi,
            ]}
          >
            <View
              style={[
                styles.messageBubble,
                msg.role === "user"
                  ? { backgroundColor: colors.primary }
                  : {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                      borderWidth: 1,
                    },
                readingLayout && { maxWidth: "100%", alignSelf: "stretch" },
                readingLayout && idx === 0 && { flexGrow: 1, minHeight: 220 },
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

      {messages.length === 1 ? (
        <View style={[styles.quickActions, { borderTopColor: colors.border }]}>
          <Text style={[styles.quickActionsLabel, { color: colors.muted }]}>
            QUICK ACTIONS
          </Text>
          <View style={styles.quickActionsRow}>
            {(quickActions ?? [
              "Help me brainstorm video ideas",
              "Suggest a content calendar",
              "How do I grow my audience?",
            ]).map((action) => (
              <TouchableOpacity
                key={action}
                onPress={() => handleQuickAction(action)}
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
                  {action}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      ) : null}

      <ChatRecoveryBar
        creatorId={creatorId}
        creatorName={deskName}
        status={loading ? (sendStatus ?? "Working on your question…") : sendStatus}
        loading={loading}
        messages={messages.map((message, index) => ({
          id: message.id ?? `personal-${index}`,
          role: message.role,
          text: message.text,
        }))}
        onRetry={() => void sendChatMessage(inputText)}
        onStatus={setSendStatus}
        onCleared={() => {
          setPinReading(false);
          setMessages([{ role: "ai", text: defaultWelcome }]);
          void refetchChatThread();
        }}
      />
      <ComposerDock>
        <Text style={[styles.inputHint, { color: colors.muted }]}>
          Text or tap Talk (🎤). Mic uses your text pass. After a reply, tap Hear — that uses Talk Time.
        </Text>
        {speechHint ? (
          <Text style={[styles.inputHint, { color: colors.muted }]}>{speechHint}</Text>
        ) : null}
        {attachNote ? (
          <Text style={[styles.inputHint, { color: colors.muted }]}>{attachNote}</Text>
        ) : null}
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
            onPicked={(picked) => {
              setPendingAttachments((prev) => [...prev, ...picked].slice(0, 2));
              setAttachNote("It's in the chat box. Add a note if you want, then tap Send.");
            }}
            onError={setAttachNote}
          />
          <TouchableOpacity
            testID="ai-text-button"
            accessibilityLabel="Text"
            onPress={() => setTextFocusNonce((n) => n + 1)}
            style={{
              ...chatRailButtonStyle,
              borderColor: colors.border,
              backgroundColor: colors.surface,
            }}
          >
            <Text style={{ color: colors.foreground, fontWeight: "800", fontSize: 13 }}>Text</Text>
          </TouchableOpacity>
          <VoicePromptMicButton
            creatorId={creatorId}
            labeled
            fullWidth
            disabled={loading}
            onBeforeListen={() => {
              stopExclusiveAudio();
              setVoiceStatus("Mic on — AI voice stopped so it does not echo.");
            }}
            onTranscript={(text, hint) => {
              if (text) setInputText(text.slice(0, 2000));
              setSpeechHint(hint || null);
            }}
            onSpokenQuestion={(question) => {
              setInputText("");
              void sendChatMessage(question, { speak: true });
            }}
          />
            </>
          }
          send={
          <TouchableOpacity
            onPress={handleSendMessage}
            disabled={loading || (!inputText.trim() && pendingAttachments.length === 0)}
            style={[
              styles.sendButton,
              {
                backgroundColor: colors.primary,
                opacity: loading || (!inputText.trim() && pendingAttachments.length === 0) ? 0.5 : 1,
                alignSelf: "stretch",
                width: "100%",
              },
            ]}
          >
            <Text style={styles.sendButtonText}>Send</Text>
          </TouchableOpacity>
          }
        >
          <ChatComposerInput
            frameHeight={readingLayout ? CHAT_READING_COMPOSER_HEIGHT : undefined}
            rows={readingLayout ? 3 : undefined}
            style={[
              styles.textInput,
              {
                backgroundColor: colors.background,
                borderColor: colors.border,
                color: colors.foreground,
                fontSize: readingSize.fontSize,
              },
            ]}
            placeholder="Tell me what you need..."
            placeholderTextColor={colors.muted}
            value={inputText}
            onChangeText={setInputText}
            focusNonce={textFocusNonce}
            onFocus={() => setComposerFocused(true)}
            onBlur={() => setComposerFocused(false)}
            maxLength={2000}
            editable={!loading}
            onSubmitEditing={handleSendMessage}
          />
        </ChatSideComposer>
        {readingLayout ? null : (
          <Text style={[styles.inputHint, { color: colors.muted }]}>
            Gemini 1.5 Flash · understands 100+ languages
          </Text>
        )}
        <Pressable
          onPress={() => void handleVoiceReply()}
          disabled={voiceMutation.isPending || buyVoice.isPending}
          style={[styles.voiceBtn, { borderColor: colors.primary }]}
        >
          <Text style={{ color: colors.primary, fontWeight: "700", fontSize: 12 }}>
            {buyVoice.isPending || voiceMutation.isPending
              ? "…"
              : hasVoice
                ? `🎙️ Hear ${deskName}`
                : `🎙️ Pay $${premium.data?.creatorVoicePriceUsd ?? "2.99"} — hear ${deskName}`}
          </Text>
        </Pressable>
        {voiceStatus ? (
          <Text style={{ color: colors.muted, fontSize: 11 }}>{voiceStatus}</Text>
        ) : null}
      </ComposerDock>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    minHeight: 0,
    width: "100%",
    overflow: "hidden",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.08)",
  },
  rootCompact: {
    flex: 1,
    minHeight: 400,
  },
  header: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 4,
    flexShrink: 0,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#fff",
  },
  headerSubtitle: {
    fontSize: 13,
    color: "rgba(255,255,255,0.9)",
  },
  closeButton: {
    padding: 4,
  },
  messagesScroll: {
    flex: 1,
    minHeight: 0,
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
    maxWidth: "85%",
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
    fontWeight: "700",
  },
  inputHint: {
    fontSize: 11,
    lineHeight: 16,
  },
  voiceBtn: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    alignItems: "center",
  },
});
