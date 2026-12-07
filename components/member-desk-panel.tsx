import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { trpc } from "@/lib/trpc";
import { useColors } from "@/hooks/use-colors";
import { hubGroupIdForCategory } from "@/lib/ai-hub-navigation";

export function MemberDeskPanel() {
  const colors = useColors();
  const router = useRouter();
  const utils = trpc.useUtils();
  const study = trpc.aiLearning.listStudy.useQuery();
  const memory = trpc.aiLearning.listMemory.useQuery();
  const reminders = trpc.aiLearning.listReminders.useQuery();
  const forget = trpc.aiLearning.forgetMemory.useMutation({
    onSuccess: () => void utils.aiLearning.listMemory.invalidate(),
  });
  const correct = trpc.aiLearning.correctMemory.useMutation({
    onSuccess: () => {
      setEdit(null);
      void utils.aiLearning.listMemory.invalidate();
    },
  });
  const addReminder = trpc.aiLearning.addReminder.useMutation({
    onSuccess: () => {
      setNote("");
      void utils.aiLearning.listReminders.invalidate();
    },
  });
  const removeReminder = trpc.aiLearning.deleteReminder.useMutation({
    onSuccess: () => void utils.aiLearning.listReminders.invalidate(),
  });
  const [note, setNote] = useState("");
  const [dueOn, setDueOn] = useState("");
  const [edit, setEdit] = useState<{ creatorId: string; tag: string; label: string } | null>(null);

  return (
    <View style={{ gap: 12 }}>
      <Text style={{ color: colors.foreground, fontSize: 18, fontWeight: "700" }}>Study record</Text>
      <Text style={{ color: colors.muted, fontSize: 13 }}>
        Topics you finished. This is study progress, not a license.
      </Text>
      {(study.data ?? []).length === 0 ? (
        <Text style={{ color: colors.muted }}>No lessons finished yet.</Text>
      ) : (
        study.data?.map((row) => (
          <Pressable
            key={row.creatorId}
            onPress={() =>
              router.push({
                pathname: "/ais",
                params: {
                  ai: row.creatorId,
                  group: hubGroupIdForCategory(row.category),
                  surface: "learn",
                },
              })
            }
          >
            <Text style={{ color: colors.foreground, fontWeight: "600" }}>
              {row.creatorName} · {row.lessonsCompleted} lessons · {row.level}
            </Text>
          </Pressable>
        ))
      )}

      <Text style={{ color: colors.foreground, fontSize: 18, fontWeight: "700" }}>What the AIs remember</Text>
      {(memory.data ?? []).length === 0 ? (
        <Text style={{ color: colors.muted }}>Nothing stored yet.</Text>
      ) : (
        memory.data?.map((row) => (
          <View key={`${row.creatorId}:${row.tag}`} style={{ gap: 4 }}>
            {edit?.tag === row.tag && edit.creatorId === row.creatorId ? (
              <TextInput
                value={edit.label}
                onChangeText={(label) => setEdit({ ...edit, label })}
                maxLength={160}
                style={{ color: colors.foreground, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: 8 }}
              />
            ) : (
              <Text style={{ color: colors.foreground }}>{row.label}</Text>
            )}
            <Pressable
              onPress={() => {
                if (edit?.tag === row.tag && edit.creatorId === row.creatorId) {
                  if (edit.label.trim()) {
                    correct.mutate({ creatorId: row.creatorId, tag: row.tag, label: edit.label.trim() });
                  }
                  return;
                }
                setEdit({ creatorId: row.creatorId, tag: row.tag, label: row.label });
              }}
            >
              <Text style={{ color: colors.primary, fontSize: 13 }}>
                {edit?.tag === row.tag && edit.creatorId === row.creatorId ? "Save correction" : "Correct this memory"}
              </Text>
            </Pressable>
            <Pressable onPress={() => forget.mutate({ creatorId: row.creatorId, tag: row.tag })}>
              <Text style={{ color: colors.primary, fontSize: 13 }}>Delete this memory</Text>
            </Pressable>
          </View>
        ))
      )}

      <Text style={{ color: colors.foreground, fontSize: 18, fontWeight: "700" }}>Reminders</Text>
      <TextInput
        value={note}
        onChangeText={setNote}
        placeholder="What should we bring back?"
        placeholderTextColor={colors.muted}
        maxLength={400}
        style={{ color: colors.foreground, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: 10 }}
      />
      <TextInput
        value={dueOn}
        onChangeText={setDueOn}
        placeholder="Date, 2026-12-07"
        placeholderTextColor={colors.muted}
        maxLength={10}
        style={{ color: colors.foreground, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: 10 }}
      />
      <Pressable
        onPress={() => {
          if (!note.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(dueOn)) return;
          addReminder.mutate({ note: note.trim(), dueOn });
        }}
      >
        <Text style={{ color: colors.primary, fontWeight: "700" }}>Save reminder</Text>
      </Pressable>
      {reminders.data?.map((item) => (
        <View key={item.id} style={{ gap: 4 }}>
          <Text style={{ color: colors.foreground }}>
            {item.dueOn} · {item.note}
          </Text>
          <Pressable onPress={() => removeReminder.mutate({ id: item.id })}>
            <Text style={{ color: colors.primary, fontSize: 13 }}>Remove</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}
