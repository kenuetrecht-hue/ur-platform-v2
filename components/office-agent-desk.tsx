import { useState } from "react";
import { ActivityIndicator, Platform, ScrollView, Share, Text, TextInput, View } from "react-native";
import { useColors } from "@/hooks/use-colors";
import { trpc } from "@/lib/trpc";
import { openExternalCheckoutUrl } from "@/lib/web-checkout";
import { AppPressable } from "@/components/app-pressable";
import { VoicePromptField } from "@/components/voice-prompt-field";
import { MarkdownMessage } from "@/components/markdown-message";
import { BUSINESS_STEWARD_AI_ID } from "@/lib/owner-platform-ops-catalog";

export type OfficeDeskSection = "email" | "call" | "bill";

type Props = {
  creatorId: string;
  section: OfficeDeskSection;
};

/** Paid desk on ContentMate and Business Steward. Bills stay unsent until a payout exists. */
export function OfficeAgentDesk({ creatorId, section }: Props) {
  const colors = useColors();
  const status = trpc.aiCreators.officeAgentStatus.useQuery({ creatorId });
  const utils = trpc.useUtils();
  const [notice, setNotice] = useState<string | null>(null);
  const [toEmail, setToEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [withEmail, setWithEmail] = useState("");
  const [whenLabel, setWhenLabel] = useState("");
  const [reason, setReason] = useState("");
  const [payee, setPayee] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState("");

  const refresh = () => void status.refetch();

  const buy = trpc.aiCreators.purchaseOfficeAgent.useMutation({
    onSuccess: (data) => {
      if (data.checkoutUrl) {
        void openExternalCheckoutUrl(data.checkoutUrl);
        return;
      }
      setNotice("This desk is already included for you.");
      void utils.aiCreators.officeAgentStatus.invalidate({ creatorId });
    },
    onError: (error) => setNotice(error.message),
  });
  const sendEmail = trpc.aiCreators.officeAgentSendEmail.useMutation({
    onSuccess: () => {
      setNotice("Email sent to that UR member.");
      setBody("");
    },
    onError: (error) => setNotice(error.message),
  });
  const scheduleCall = trpc.aiCreators.officeAgentScheduleCall.useMutation({
    onSuccess: (call) => {
      setNotice(call.note);
      refresh();
    },
    onError: (error) => setNotice(error.message),
  });
  const fileBill = trpc.aiCreators.officeAgentFileBill.useMutation({
    onSuccess: () => {
      setNotice("Bill is on the desk. Approving it does not send the money.");
      setPayee("");
      setAmount("");
      refresh();
    },
    onError: (error) => setNotice(error.message),
  });
  const approveBill = trpc.aiCreators.officeAgentApproveBill.useMutation({
    onSuccess: () => {
      setNotice("You approved this bill. The money has not been sent.");
      refresh();
    },
    onError: (error) => setNotice(error.message),
  });

  if (!status.data || status.data.offered === false) return null;
  const desk = status.data;

  return (
    <View style={{ flex: 1, minHeight: 0, padding: 12, gap: 8 }}>
      {notice ? <Text style={{ color: colors.foreground, fontSize: 13 }}>{notice}</Text> : null}
      {!desk.unlocked ? (
        <AppPressable
          onPress={() => buy.mutate({ creatorId })}
          disabled={buy.isPending}
          style={{ backgroundColor: colors.primary, borderRadius: 8, padding: 10 }}
        >
          {buy.isPending ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={{ color: "#fff", fontWeight: "800", textAlign: "center" }}>
              Unlock for {desk.priceLabel}
            </Text>
          )}
        </AppPressable>
      ) : (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 8, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
          {section === "email" ? (
            <>
          <Text style={{ color: colors.foreground, fontWeight: "700", fontSize: 13 }}>Email a UR member</Text>
          <TextInput
            value={toEmail}
            onChangeText={setToEmail}
            placeholder="Their email"
            autoCapitalize="none"
            maxLength={200}
            style={fieldStyle(colors)}
          />
          <TextInput value={subject} onChangeText={setSubject} placeholder="Subject" maxLength={120} style={fieldStyle(colors)} />
          <TextInput
            value={body}
            onChangeText={setBody}
            placeholder="Message"
            maxLength={2000}
            multiline
            style={fieldStyle(colors)}
          />
          <AppPressable
            onPress={() => sendEmail.mutate({ creatorId, toEmail, subject, body })}
            disabled={sendEmail.isPending}
            style={{ backgroundColor: colors.primary, borderRadius: 8, padding: 8 }}
          >
            <Text style={{ color: "#fff", fontWeight: "700", textAlign: "center" }}>Send email</Text>
          </AppPressable>
            </>
          ) : null}

          {section === "call" ? (
            <>
          <Text style={{ color: colors.foreground, fontWeight: "700", fontSize: 13 }}>Set a call</Text>
          <TextInput
            value={withEmail}
            onChangeText={setWithEmail}
            placeholder="Who to call (email)"
            autoCapitalize="none"
            maxLength={200}
            style={fieldStyle(colors)}
          />
          <TextInput value={whenLabel} onChangeText={setWhenLabel} placeholder="When" maxLength={80} style={fieldStyle(colors)} />
          <TextInput value={reason} onChangeText={setReason} placeholder="What the call is for" maxLength={400} style={fieldStyle(colors)} />
          <AppPressable
            onPress={() => scheduleCall.mutate({ creatorId, withEmail, reason, whenLabel })}
            disabled={scheduleCall.isPending}
            style={{ backgroundColor: colors.primary, borderRadius: 8, padding: 8 }}
          >
            <Text style={{ color: "#fff", fontWeight: "700", textAlign: "center" }}>Save call</Text>
          </AppPressable>
          {desk.calls.map((call) => (
            <Text key={call.id} style={{ color: colors.muted, fontSize: 12 }}>
              Call {call.withWhom} · {call.whenLabel} · {call.note}
            </Text>
          ))}
            </>
          ) : null}

          {section === "bill" ? (
            <>
          <Text style={{ color: colors.foreground, fontWeight: "700", fontSize: 13 }}>Prepare a bill</Text>
          <TextInput value={payee} onChangeText={setPayee} placeholder="Who gets paid" maxLength={120} style={fieldStyle(colors)} />
          <TextInput
            value={amount}
            onChangeText={setAmount}
            placeholder="Amount in dollars"
            keyboardType="decimal-pad"
            maxLength={10}
            style={fieldStyle(colors)}
          />
          <TextInput value={dueDate} onChangeText={setDueDate} placeholder="Due date" maxLength={40} style={fieldStyle(colors)} />
          <AppPressable
            onPress={() => {
              const dollars = Number(amount);
              if (!Number.isFinite(dollars)) {
                setNotice("Enter a dollar amount.");
                return;
              }
              fileBill.mutate({
                creatorId,
                payee,
                amountCents: Math.round(dollars * 100),
                dueDate,
              });
            }}
            disabled={fileBill.isPending}
            style={{ backgroundColor: colors.primary, borderRadius: 8, padding: 8 }}
          >
            <Text style={{ color: "#fff", fontWeight: "700", textAlign: "center" }}>Add bill</Text>
          </AppPressable>
          <Text style={{ color: colors.muted, fontSize: 12 }}>Approving a bill does not send the money.</Text>

          {desk.bills.map((bill) => (
            <View key={bill.id} style={{ gap: 4 }}>
              <Text style={{ color: colors.foreground, fontSize: 12 }}>
                {bill.payee} · ${(bill.amountCents / 100).toFixed(2)} · {bill.status === "approved" ? "Approved, not paid" : "Needs your OK"}
              </Text>
              {bill.status === "needs_approval" ? (
                <AppPressable onPress={() => approveBill.mutate({ creatorId, billId: bill.id })}>
                  <Text style={{ color: colors.primary, fontWeight: "700", fontSize: 12 }}>Approve bill</Text>
                </AppPressable>
              ) : null}
            </View>
          ))}
            </>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}

/** Owner asks Business Steward to hand work to another AI. */
export function StewardAssignPanel() {
  const colors = useColors();
  const utils = trpc.useUtils();
  const [brief, setBrief] = useState("");
  const [hint, setHint] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [freshJobs, setFreshJobs] = useState<
    Array<{
      id: string;
      specialistName: string;
      kindLabel: string;
      title: string;
      body: string;
      status: string;
    }>
  >([]);
  const jobs = trpc.platformOps.listStewardCommissions.useQuery(undefined, { refetchInterval: 12_000 });
  const sendAssign = trpc.platformOps.assignStewardWork.useMutation({
    onSuccess: (result) => {
      const ready = result.jobs.some((job) => job.status === "ready" && job.body.trim().length > 0);
      setFreshJobs(result.jobs);
      if (ready) {
        setBrief("");
        setHint(`${result.jobs[0]?.specialistName ?? "The specialist"} finished the draft below.`);
      } else {
        setHint("That specialist could not finish. Your assignment is still in the box. Press Send assignment again.");
      }
      void utils.platformOps.listStewardCommissions.invalidate();
    },
    onError: (error) => {
      const raw = error.message || "";
      setHint(
        /timeout|aborted|too long|524|network|failed to fetch/i.test(raw)
          ? "That took too long. Your assignment is still in the box. Press Send assignment again."
          : raw || "Could not send that assignment.",
      );
    },
  });

  const copyDraft = async (job: { id: string; title: string; body: string }) => {
    const text = [job.title.trim(), job.body.trim()].filter(Boolean).join("\n\n");
    if (!text) return;
    try {
      if (Platform.OS === "web" && typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(text);
      } else {
        await Share.share({ message: text });
      }
      setCopiedId(job.id);
    } catch {
      setHint("Could not copy that. Select the words and copy them by hand.");
    }
  };

  const seen = new Set(freshJobs.map((job) => job.id));
  const older = (jobs.data ?? []).filter((job) => !seen.has(job.id));

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 14, gap: 12, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
      <Text style={{ color: colors.foreground, fontWeight: "800", fontSize: 16 }}>Assign work</Text>
      <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 18 }}>
        Example: “Have Songwriter write a UR anthem,” or “Have Author Muse write an educational ebook.”
      </Text>
      <VoicePromptField
        creatorId={BUSINESS_STEWARD_AI_ID}
        value={brief}
        onChangeText={setBrief}
        disabled={sendAssign.isPending}
        sending={sendAssign.isPending}
        sendLabel="Send assignment"
        placeholder="Type or speak the assignment…"
        onSend={() => {
          const text = brief.trim();
          if (!text || sendAssign.isPending) return;
          setHint("Writing that now. It can take a minute.");
          sendAssign.mutate({ brief: text });
        }}
      />
      {sendAssign.isPending ? <ActivityIndicator color={colors.primary} /> : null}
      {hint ? <Text style={{ color: colors.foreground, fontSize: 14, lineHeight: 20 }}>{hint}</Text> : null}
      {[...freshJobs, ...older].slice(0, 6).map((job) => (
        <View key={job.id} style={{ gap: 4, paddingTop: 8 }}>
          <Text style={{ color: colors.foreground, fontWeight: "700", fontSize: 13 }}>
            {job.specialistName} · {job.kindLabel}
          </Text>
          <Text style={{ color: colors.muted, fontSize: 12 }}>{job.title}</Text>
          <AppPressable
            accessibilityLabel="Copy"
            onPress={() => void copyDraft(job)}
            style={{
              alignSelf: "flex-start",
              borderRadius: 8,
              paddingHorizontal: 12,
              paddingVertical: 8,
              backgroundColor: colors.primary,
            }}
          >
            <Text style={{ color: "#fff", fontWeight: "800", fontSize: 13 }}>
              {copiedId === job.id ? "Copied" : "Copy"}
            </Text>
          </AppPressable>
          <MarkdownMessage text={job.body} color={colors.foreground} fontSize={14} />
        </View>
      ))}
    </ScrollView>
  );
}

function fieldStyle(colors: { foreground: string; border: string; background: string }) {
  return {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: colors.foreground,
    backgroundColor: colors.background,
  };
}
