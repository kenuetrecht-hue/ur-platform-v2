import React, { useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { AppPressable } from "@/components/app-pressable";
import { useColors } from "@/hooks/use-colors";
import { chatSendNoticeKind } from "@/lib/chat-send-notice";
import { LETTERING_ON_WHITE } from "@/lib/gold-lettering";
import { trpc } from "@/lib/trpc";

type HistoryLine = {
  id: string;
  role: string;
  text: string;
};

type ChatRecoveryBarProps = {
  creatorId: string;
  creatorName: string;
  status: string | null;
  loading: boolean;
  messages: HistoryLine[];
  onRetry: () => void;
  onCleared: () => void;
  onStatus: (message: string) => void;
  /** When the chat is its own page, past lines render in that page instead of a short box. */
  historyOnPage?: boolean;
  onHistoryOpen?: (open: boolean) => void;
};

/** One-tap sign-in, retry, past chats, and clear — kept short for a phone. */
export function ChatRecoveryBar({
  creatorId,
  creatorName,
  status,
  loading,
  messages,
  onRetry,
  onCleared,
  onStatus,
  historyOnPage = false,
  onHistoryOpen,
}: ChatRecoveryBarProps) {
  const colors = useColors();
  const router = useRouter();
  const clearThread = trpc.aiCreators.clearThread.useMutation();
  const [showHistory, setShowHistory] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const notice = chatSendNoticeKind(status);
  const saved = messages.filter((message) => message.role === "user" || message.role === "ai");

  return (
    <View style={{ paddingHorizontal: 12, paddingTop: 6 }}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <AppPressable
          testID="ai-chat-history"
          accessibilityLabel="Past chats"
          onPress={() => {
            setShowHistory((open) => {
              const next = !open;
              onHistoryOpen?.(next);
              return next;
            });
            setConfirmClear(false);
          }}
          style={chipStyle}
        >
          <Text pointerEvents="none" style={chipText}>
            {showHistory ? "Hide past chats" : "Past chats"}
          </Text>
        </AppPressable>
        <AppPressable
          testID="ai-chat-clear"
          accessibilityLabel="Clear chat"
          disabled={clearThread.isPending}
          onPress={() => {
            if (!confirmClear) {
              setConfirmClear(true);
              onStatus("Tap Clear again to erase this chat.");
              return;
            }
            void clearThread
              .mutateAsync({ creatorId })
              .then(() => {
                setShowHistory(false);
                onHistoryOpen?.(false);
                setConfirmClear(false);
                onCleared();
                onStatus("This chat is cleared. Ask a new question when you are ready.");
              })
              .catch(() => {
                setConfirmClear(false);
                onStatus("This chat could not be cleared. Tap Clear again.");
              });
          }}
          style={chipStyle}
        >
          <Text pointerEvents="none" style={chipText}>
            {confirmClear ? "Clear again" : "Clear chat"}
          </Text>
        </AppPressable>
      </View>
      {showHistory && !historyOnPage ? (
        <ScrollView style={{ maxHeight: 160 }} nestedScrollEnabled testID="ai-chat-history-list">
          {saved.length === 0 ? (
            <Text style={chipText}>No saved messages yet.</Text>
          ) : (
            saved.map((message) => (
              <Text key={`history-${message.id}`} numberOfLines={2} style={chipText}>
                {message.role === "user" ? "You" : creatorName}: {message.text}
              </Text>
            ))
          )}
        </ScrollView>
      ) : null}
      {loading || status ? (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            marginTop: 6,
            paddingHorizontal: 10,
            paddingVertical: 8,
            borderRadius: 8,
            borderWidth: 1,
            backgroundColor: loading ? `${colors.primary}18` : `${colors.error}18`,
            borderColor: loading ? colors.primary : colors.error,
          }}
        >
          {loading ? <ActivityIndicator size="small" color={colors.primary} /> : null}
          <Text
            style={{
              flex: 1,
              color: loading ? colors.primary : colors.error,
              fontSize: 13,
              lineHeight: 18,
              fontWeight: loading ? "700" : "500",
            }}
          >
            {status ?? "Working on your question…"}
          </Text>
          {!loading && notice === "signin" ? (
            <AppPressable
              testID="ai-sign-in-again"
              accessibilityLabel="Sign in again"
              onPress={() => router.push("/login")}
              style={actionStyle(colors.primary)}
            >
              <Text pointerEvents="none" style={actionText}>
                Sign in again
              </Text>
            </AppPressable>
          ) : null}
          {!loading && (notice === "timeout" || notice === "retry") ? (
            <AppPressable
              testID="ai-chat-retry"
              accessibilityLabel="Try again"
              onPress={onRetry}
              style={actionStyle(colors.primary)}
            >
              <Text pointerEvents="none" style={actionText}>
                Try again
              </Text>
            </AppPressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const chipStyle = {
  flex: 1,
  borderWidth: 1,
  borderColor: "#E0E7FF",
  backgroundColor: "#FFFFFF",
  borderRadius: 10,
  paddingVertical: 8,
  paddingHorizontal: 8,
  alignItems: "center" as const,
};

const chipText = {
  color: LETTERING_ON_WHITE,
  fontSize: 12,
  fontWeight: "800" as const,
  lineHeight: 16,
  paddingVertical: 2,
};

function actionStyle(backgroundColor: string) {
  return {
    backgroundColor,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  };
}

const actionText = {
  color: "#fff",
  fontSize: 12,
  fontWeight: "800" as const,
};
