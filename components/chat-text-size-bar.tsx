import { useState } from "react";
import { Text, View } from "react-native";
import { AppPressable } from "@/components/app-pressable";
import {
  CHAT_READING_SIZE_START,
  CHAT_READING_SIZES,
  chatReadingFontSize,
  stepChatReadingSize,
} from "@/lib/chat-reading-size";
import { LETTERING_ON_WHITE } from "@/lib/gold-lettering";

let storedIndex = CHAT_READING_SIZE_START;

/** Same text size on every AI until the app is closed. */
export function useChatReadingSize() {
  const [index, setIndex] = useState(storedIndex);
  const choose = (next: number) => {
    storedIndex = next;
    setIndex(next);
  };
  return {
    fontSize: chatReadingFontSize(index),
    smaller: () => choose(stepChatReadingSize(index, -1)),
    bigger: () => choose(stepChatReadingSize(index, 1)),
    canSmaller: index > 0,
    canBigger: index < CHAT_READING_SIZES.length - 1,
  };
}

type ChatTextSizeBarProps = {
  onSmaller: () => void;
  onBigger: () => void;
  canSmaller: boolean;
  canBigger: boolean;
};

/** Magnifying glass for the words on screen. */
export function ChatTextSizeBar({ onSmaller, onBigger, canSmaller, canBigger }: ChatTextSizeBarProps) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingBottom: 4 }}>
      <Text style={{ flex: 1, color: LETTERING_ON_WHITE, fontSize: 12, fontWeight: "800" }}>
        Text size
      </Text>
      <AppPressable
        testID="ai-text-smaller"
        accessibilityLabel="Smaller text"
        disabled={!canSmaller}
        onPress={onSmaller}
        style={{
          borderWidth: 1,
          borderColor: "#E0E7FF",
          backgroundColor: "#FFFFFF",
          borderRadius: 10,
          paddingHorizontal: 12,
          paddingVertical: 8,
          opacity: canSmaller ? 1 : 0.4,
        }}
      >
        <Text pointerEvents="none" style={{ color: LETTERING_ON_WHITE, fontSize: 14, fontWeight: "800" }}>
          🔍−
        </Text>
      </AppPressable>
      <AppPressable
        testID="ai-text-bigger"
        accessibilityLabel="Bigger text"
        disabled={!canBigger}
        onPress={onBigger}
        style={{
          borderWidth: 1,
          borderColor: "#E0E7FF",
          backgroundColor: "#FFFFFF",
          borderRadius: 10,
          paddingHorizontal: 12,
          paddingVertical: 8,
          opacity: canBigger ? 1 : 0.4,
        }}
      >
        <Text pointerEvents="none" style={{ color: LETTERING_ON_WHITE, fontSize: 14, fontWeight: "800" }}>
          🔍+
        </Text>
      </AppPressable>
    </View>
  );
}
