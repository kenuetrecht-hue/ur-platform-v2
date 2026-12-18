import { useState } from "react";
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { usePathname } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { trpc } from "@/lib/trpc";
import { LETTERING_ON_WHITE } from "@/lib/gold-lettering";

const REASONS = [
  { id: "nudity", label: "Nudity" },
  { id: "child", label: "A child is involved" },
  { id: "other", label: "Something else" },
] as const;

/**
 * Sits in the top row of every screen, in the page flow, so it does not cover the words below.
 * A visitor can report a person without sending a picture.
 */
export function ReportUserButton() {
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [who, setWho] = useState("");
  const [reason, setReason] = useState<(typeof REASONS)[number]["id"]>("nudity");
  const [note, setNote] = useState("");
  const [result, setResult] = useState<string | null>(null);
  const report = trpc.memberSafety.reportUser.useMutation();

  const submit = async () => {
    setResult(null);
    try {
      const saved = await report.mutateAsync({
        who: who.trim(),
        reason,
        note: note.trim(),
        page: pathname,
      });
      setResult(saved.message);
      setWho("");
      setNote("");
    } catch {
      setResult("We could not save that report. Try again in a minute.");
    }
  };

  return (
    <>
      <View style={[styles.bar, { paddingTop: insets.top + 6 }]}>
        <Pressable
          testID="report-a-user"
          accessibilityLabel="Report a user"
          onPress={() => {
            setResult(null);
            setOpen(true);
          }}
          style={styles.button}
        >
          <Text style={styles.buttonText}>Report a user</Text>
        </Pressable>
      </View>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <View style={styles.card}>
            <Text style={styles.title}>Report a user</Text>
            <Text style={styles.help}>
              Nudity is not allowed. A bathing suit or lingerie that covers is allowed. If a child is involved, do not send the picture.
            </Text>
            <TextInput
              value={who}
              onChangeText={setWho}
              placeholder="Their email or name"
              placeholderTextColor="#64748b"
              maxLength={200}
              autoCapitalize="none"
              style={styles.input}
            />
            <View style={styles.reasons}>
              {REASONS.map((item) => (
                <Pressable
                  key={item.id}
                  onPress={() => setReason(item.id)}
                  style={[styles.reason, reason === item.id ? styles.reasonOn : null]}
                >
                  <Text style={styles.reasonText}>{item.label}</Text>
                </Pressable>
              ))}
            </View>
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder="What happened, in a few words"
              placeholderTextColor="#64748b"
              maxLength={500}
              multiline
              style={[styles.input, styles.note]}
            />
            {result ? <Text style={styles.result}>{result}</Text> : null}
            <View style={styles.actions}>
              <Pressable onPress={() => setOpen(false)} style={styles.secondary}>
                <Text style={styles.secondaryText}>Close</Text>
              </Pressable>
              <Pressable
                testID="report-a-user-send"
                disabled={who.trim().length < 2 || report.isPending}
                onPress={() => void submit()}
                style={styles.primary}
              >
                <Text style={styles.primaryText}>{report.isPending ? "Sending" : "Send report"}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingBottom: 6,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E0E7FF",
  },
  button: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E0E7FF",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  buttonText: { color: LETTERING_ON_WHITE, fontSize: 12, fontWeight: "800" },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(7,8,13,0.72)",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  card: {
    width: "100%",
    maxWidth: 420,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 16,
    gap: 10,
  },
  title: { color: LETTERING_ON_WHITE, fontSize: 18, fontWeight: "800" },
  help: { color: LETTERING_ON_WHITE, fontSize: 14, lineHeight: 20 },
  input: {
    borderWidth: 1,
    borderColor: "#E0E7FF",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: LETTERING_ON_WHITE,
    fontSize: 15,
  },
  note: { minHeight: 72, textAlignVertical: "top" },
  reasons: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  reason: {
    borderWidth: 1,
    borderColor: "#E0E7FF",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  reasonOn: { backgroundColor: "#EEF2FF" },
  reasonText: { color: LETTERING_ON_WHITE, fontSize: 13, fontWeight: "700" },
  result: { color: LETTERING_ON_WHITE, fontSize: 14, lineHeight: 20 },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: 8 },
  secondary: { paddingHorizontal: 12, paddingVertical: 8 },
  secondaryText: { color: LETTERING_ON_WHITE, fontWeight: "700" },
  primary: {
    backgroundColor: "#4F46E5",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  primaryText: { color: "#FFFFFF", fontWeight: "800" },
});
