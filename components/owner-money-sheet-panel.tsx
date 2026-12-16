import { useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useColors } from "@/hooks/use-colors";
import { formatSheetMoney, type OwnerMoneyBillRow, type OwnerMoneyPaymentRow } from "@/lib/owner-money-sheet";
import { trpc } from "@/lib/trpc";

function downloadCsv(csv: string): void {
  if (Platform.OS !== "web" || typeof document === "undefined") return;
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "ur-money-sheet.csv";
  link.click();
  URL.revokeObjectURL(url);
}

function Cell({ text, width, bold, color }: { text: string; width: number; bold?: boolean; color: string }) {
  return (
    <Text style={{ width, color, fontSize: 12, fontWeight: bold ? "700" : "400", paddingRight: 8 }} numberOfLines={3}>
      {text}
    </Text>
  );
}

function PaymentTable({ rows, header, line }: { rows: OwnerMoneyPaymentRow[]; header: string; line: string }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator>
      <View>
        <View style={styles.row}>
          {["When", "Kind", "Who", "How long", "Money in", "Money out", "Creator", "Card fee", "Tax", "Website share", "Left for website", "Detail"].map(
            (label) => (
              <Cell key={label} text={label} width={label === "Detail" ? 220 : 110} bold color={header} />
            ),
          )}
        </View>
        {rows.map((row) => (
          <View key={row.id} style={[styles.row, styles.dataRow, { borderColor: line }]}>
            <Cell text={row.when} width={110} color={header} />
            <Cell text={row.kind} width={110} color={header} />
            <Cell text={row.who} width={110} color={header} />
            <Cell text={row.length} width={110} color={header} />
            <Cell text={formatSheetMoney(row.inCents)} width={110} color={header} />
            <Cell text={formatSheetMoney(row.outCents)} width={110} color={header} />
            <Cell text={formatSheetMoney(row.creatorCents)} width={110} color={header} />
            <Cell text={formatSheetMoney(row.cardFeeCents)} width={110} color={header} />
            <Cell text={formatSheetMoney(row.taxCents)} width={110} color={header} />
            <Cell text={formatSheetMoney(row.websiteCents)} width={110} color={header} />
            <Cell text={formatSheetMoney(row.leftCents)} width={110} bold color={header} />
            <Cell text={row.detail || "—"} width={220} color={header} />
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

function BillTable({ rows, header, line }: { rows: OwnerMoneyBillRow[]; header: string; line: string }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator>
      <View>
        <View style={styles.row}>
          {["Who charges", "Area", "How often", "What for", "Amount seen", "Detail"].map((label) => (
            <Cell key={label} text={label} width={label === "Detail" || label === "What for" ? 220 : 140} bold color={header} />
          ))}
        </View>
        {rows.map((row) => (
          <View key={row.id} style={[styles.row, styles.dataRow, { borderColor: line }]}>
            <Cell text={row.who} width={140} bold color={header} />
            <Cell text={row.area} width={140} color={header} />
            <Cell text={row.howOften} width={140} color={header} />
            <Cell text={row.whatFor} width={220} color={header} />
            <Cell text={row.amountCents == null ? "—" : formatSheetMoney(row.amountCents)} width={140} bold color={header} />
            <Cell text={row.detail} width={220} color={header} />
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

export function OwnerMoneySheetPanel() {
  const colors = useColors();
  const sheet = trpc.platformOps.getMoneySheet.useQuery();
  const [downloaded, setDownloaded] = useState(false);
  const data = sheet.data;

  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <Text style={{ color: colors.foreground, fontWeight: "800", fontSize: 16 }}>Money sheet</Text>
      <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 18 }}>
        Where each payment comes from, who keeps a piece, and what is left for the website.
        {data?.pulledAt ? ` Read ${new Date(data.pulledAt).toLocaleString()}.` : ""}
      </Text>
      {sheet.isLoading ? <ActivityIndicator color={colors.primary} /> : null}
      {sheet.error ? (
        <Text style={{ color: colors.error, fontSize: 12 }}>The money sheet could not be opened. Try again.</Text>
      ) : null}
      {data?.notice ? <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 18 }}>{data.notice}</Text> : null}
      {data ? (
        <>
          <Text style={{ color: colors.foreground, fontSize: 13, lineHeight: 20 }}>
            Customers paid {formatSheetMoney(data.summary.customersPaidCents)}. Creators keep{" "}
            {formatSheetMoney(data.summary.creatorsKeepCents)}. Card fees {formatSheetMoney(data.summary.cardFeesCents)}.
            Tax set aside {formatSheetMoney(data.summary.taxHeldCents)}. Stripe bills{" "}
            {formatSheetMoney(data.summary.stripeBillsCents)}. Refunds {formatSheetMoney(data.summary.refundsCents)}.
            Sent to your bank {formatSheetMoney(data.summary.sentToBankCents)}.
          </Text>
          <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: "800" }}>
            Left for the website {formatSheetMoney(data.summary.leftForWebsiteCents)}. Profit so far{" "}
            {formatSheetMoney(data.summary.profitCents)}.
          </Text>
          <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 18 }}>{data.summary.profitNote}</Text>
          {Platform.OS === "web" ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Download the money sheet"
              onPress={() => {
                downloadCsv(data.csv);
                setDownloaded(true);
              }}
              style={[styles.btn, { backgroundColor: colors.primary }]}
            >
              <Text style={{ color: "#fff", fontWeight: "700", fontSize: 13 }}>
                {downloaded ? "Sheet downloaded" : "Download the sheet"}
              </Text>
            </Pressable>
          ) : null}
          <Text style={[styles.section, { color: colors.foreground }]}>Each payment</Text>
          {data.payments.length === 0 ? (
            <Text style={{ color: colors.muted, fontSize: 12 }}>No payments are in the records yet.</Text>
          ) : (
            <PaymentTable rows={data.payments} header={colors.foreground} line={colors.border} />
          )}
          <Text style={[styles.section, { color: colors.foreground }]}>Who charges the website</Text>
          <BillTable rows={data.bills} header={colors.foreground} line={colors.border} />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: 16, marginTop: 12, borderRadius: 14, borderWidth: 1, padding: 14, gap: 8 },
  section: { fontWeight: "800", fontSize: 14, marginTop: 6 },
  btn: { borderRadius: 10, padding: 10, alignItems: "center", alignSelf: "flex-start" },
  row: { flexDirection: "row", alignItems: "flex-start" },
  dataRow: { borderTopWidth: 1, paddingVertical: 6 },
});
