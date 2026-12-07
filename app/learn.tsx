import { Pressable, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useAuth } from "@/lib/auth-context";
import { useColors } from "@/hooks/use-colors";
import { PageBackButton } from "@/components/page-back-button";
import { schoolSubjects } from "@/lib/school-catalog";

export default function LearnScreen() {
  const colors = useColors();
  const router = useRouter();
  const { isAuthenticated } = useAuth();
  const subjects = schoolSubjects();

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ padding: 20, gap: 16 }}>
      <PageBackButton />
      <Text style={{ color: colors.foreground, fontSize: 28, fontWeight: "800" }}>Learn</Text>
      <Text style={{ color: colors.muted, fontSize: 15, lineHeight: 22 }}>
        Pick a subject. Each teacher has lessons and practice. Finished topics stay on your Profile. This is education, not a license.
      </Text>
      {subjects.map((subject) => (
        <View key={subject.id} style={{ gap: 8 }}>
          <Text style={{ color: colors.foreground, fontSize: 18, fontWeight: "700" }}>
            {subject.emoji} {subject.label}
          </Text>
          <Text style={{ color: colors.muted }}>{subject.blurb}</Text>
          {subject.teachers.slice(0, 6).map((teacher) => (
            <Pressable
              key={teacher.id}
              onPress={() => {
                if (!isAuthenticated) {
                  router.push("/welcome");
                  return;
                }
                router.push({
                  pathname: "/ais",
                  params: { group: teacher.groupId, ai: teacher.id, surface: "learn" },
                });
              }}
            >
              <Text style={{ color: colors.primary, fontSize: 15 }}>
                {teacher.avatar} {teacher.name}
              </Text>
            </Pressable>
          ))}
        </View>
      ))}
    </ScrollView>
  );
}
