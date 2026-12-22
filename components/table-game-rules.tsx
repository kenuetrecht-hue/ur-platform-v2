import { View, Text, StyleSheet } from "react-native";
import { useColors } from "@/hooks/use-colors";
import { UR_TABLE_LOOK } from "@/lib/table-games/ur-look";
import type { GameRules } from "@/lib/table-games/rules";

function Block({ title, lines }: { title: string; lines: string[] }) {
  const colors = useColors();
  return (
    <View style={{ gap: 4 }}>
      <Text style={[styles.h, { color: colors.primary }]}>{title}</Text>
      {lines.map((line) => (
        <Text key={line} style={[styles.body, { color: colors.muted }]}>
          {line}
        </Text>
      ))}
    </View>
  );
}

export function TableGameRules({ rules }: { rules: GameRules }) {
  const colors = useColors();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.gold }]}>
      <Text style={[styles.title, { color: colors.gold }]}>{rules.title} rules</Text>
      <Block title="Setup" lines={rules.setup} />
      <Block title="Turn order" lines={rules.turnOrder} />
      <Block title="Legal moves" lines={rules.legalMoves} />
      <Block title="Scoring" lines={rules.scoring} />
      <Block title="How a hand or game ends" lines={rules.ending} />
      <Text style={[styles.body, { color: UR_TABLE_LOOK.indigo }]}>UR table · gold and indigo</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 10 },
  title: { fontSize: 16, fontWeight: "800" },
  h: { fontSize: 14, fontWeight: "800" },
  body: { fontSize: 13, lineHeight: 19 },
});
