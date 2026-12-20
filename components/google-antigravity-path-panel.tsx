import { Linking, Platform, Text, View, StyleSheet } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { useColors } from "@/hooks/use-colors";
import { brandWhiteChip } from "@/lib/brand-theme";
import { AppPressable } from "@/components/app-pressable";
import {
  GOOGLE_ANTIGRAVITY_BRING_BACK_NOTE,
  GOOGLE_ANTIGRAVITY_PATH_TITLE,
  GOOGLE_ANTIGRAVITY_ROBOTICS_NOTE,
  GOOGLE_ANTIGRAVITY_SANDBOX_NOTE,
  GOOGLE_ANTIGRAVITY_URL,
} from "@/lib/google-antigravity-path";

async function openAntigravityPage(): Promise<void> {
  const url = GOOGLE_ANTIGRAVITY_URL;
  if (!url.startsWith("https://antigravity.google/")) return;
  if (Platform.OS === "web" && typeof window !== "undefined") {
    window.open(url, "_blank", "noopener,noreferrer");
    return;
  }
  const canOpen = await Linking.canOpenURL(url);
  if (canOpen) await WebBrowser.openBrowserAsync(url);
  else await Linking.openURL(url);
}

export function GoogleAntigravityPathPanel({
  variant,
}: {
  variant: "sandbox" | "robotics";
}) {
  const colors = useColors();
  const note = variant === "robotics" ? GOOGLE_ANTIGRAVITY_ROBOTICS_NOTE : GOOGLE_ANTIGRAVITY_SANDBOX_NOTE;

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text style={[styles.title, { color: colors.foreground }]}>{GOOGLE_ANTIGRAVITY_PATH_TITLE}</Text>
      <Text style={{ color: colors.muted, fontSize: 12, marginTop: 6, lineHeight: 18 }}>{note}</Text>
      {variant === "sandbox" ? (
        <Text style={{ color: colors.muted, fontSize: 12, marginTop: 6, lineHeight: 18 }}>
          {GOOGLE_ANTIGRAVITY_BRING_BACK_NOTE}
        </Text>
      ) : null}
      <AppPressable
        onPress={() => void openAntigravityPage()}
        style={[styles.btn, brandWhiteChip(colors), { borderWidth: 1, marginTop: 10 }]}
      >
        <Text style={{ color: colors.primary, fontWeight: "700", textAlign: "center" }}>
          Open Google Antigravity
        </Text>
      </AppPressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 12, borderWidth: 1, padding: 12 },
  title: { fontSize: 14, fontWeight: "800" },
  btn: { borderRadius: 10, paddingVertical: 10, paddingHorizontal: 12 },
});
