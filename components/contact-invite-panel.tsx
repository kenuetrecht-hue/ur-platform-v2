import { useEffect, useMemo, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useColors } from "@/hooks/use-colors";
import { trpc } from "@/lib/trpc";
import {
  emailsFromPickedContacts,
  PHONE_CONTACTS_UNAVAILABLE_NOTE,
  phoneContactsPickerAvailable,
  type PhoneContactsNavigator,
} from "@/lib/phone-contacts";
import {
  collectNativeContactEmails,
  NATIVE_PHONE_CONTACTS_BUTTON,
  NATIVE_PHONE_CONTACTS_DENIED,
  NATIVE_PHONE_CONTACTS_EMPTY,
  NATIVE_PHONE_CONTACTS_NOTE,
} from "@/lib/native-phone-contacts";
import {
  loadNativeContactsFromDevice,
  requestNativeContactsPermission,
} from "@/lib/native-phone-contacts-device";

type Props = {
  onInvited: () => void;
};

function webNavigator(): PhoneContactsNavigator | null {
  if (Platform.OS !== "web" || typeof navigator === "undefined") return null;
  return navigator as PhoneContactsNavigator;
}

export function ContactInvitePanel({ onInvited }: Props) {
  const colors = useColors();
  const utils = trpc.useUtils();
  const params = useLocalSearchParams<{ contacts?: string }>();
  const status = trpc.contacts.status.useQuery();
  const matchesQuery = trpc.contacts.matches.useQuery();
  const startGoogle = trpc.contacts.startGoogle.useMutation();
  const matchPicked = trpc.contacts.matchPicked.useMutation({
    onSuccess: () => void utils.contacts.matches.invalidate(),
  });
  const inviteSelected = trpc.contacts.inviteSelected.useMutation({
    onSuccess: () => {
      void utils.contacts.matches.invalidate();
      void utils.social.dashboard.invalidate();
      onInvited();
    },
  });
  const clearMatches = trpc.contacts.clearMatches.useMutation({
    onSuccess: () => void utils.contacts.matches.invalidate(),
  });
  const [note, setNote] = useState<string | null>(null);
  const [chosen, setChosen] = useState<Record<string, boolean>>({});
  const pickerReady = phoneContactsPickerAvailable(webNavigator());

  useEffect(() => {
    const flag = typeof params.contacts === "string" ? params.contacts : "";
    if (flag === "ready") {
      setNote("Google contacts were checked. Choose who to invite. They still have to accept.");
      void utils.contacts.matches.invalidate();
    } else if (flag === "failed" || flag === "missing") {
      setNote("Google contacts did not finish. Try Import Google contacts again.");
    }
  }, [params.contacts, utils.contacts.matches]);

  const matches = matchesQuery.data?.matches ?? [];
  const unmatchedCount = matchesQuery.data?.unmatchedCount ?? 0;
  const inviteable = useMemo(
    () => matches.filter((row) => !row.alreadyFriend && !row.requestPending),
    [matches],
  );
  const selectedIds = inviteable.filter((row) => chosen[row.userId]).map((row) => row.userId);

  async function importGoogle(): Promise<void> {
    const result = await startGoogle.mutateAsync();
    setNote(
      result.configured
        ? result.message
        : `${result.message}${result.missingEnvNames.length ? ` Needed names: ${result.missingEnvNames.join(", ")}.` : ""}`,
    );
    if (result.url && Platform.OS === "web" && typeof window !== "undefined") {
      if (!result.url.startsWith("https://accounts.google.com/o/oauth2/")) return;
      window.location.assign(result.url);
    }
  }

  async function pickPhoneContacts(): Promise<void> {
    const nav = webNavigator();
    if (!phoneContactsPickerAvailable(nav) || !nav?.contacts?.select) {
      setNote(PHONE_CONTACTS_UNAVAILABLE_NOTE);
      return;
    }
    try {
      const picked = await nav.contacts.select(["name", "email"], { multiple: true });
      const emails = emailsFromPickedContacts(picked ?? []);
      if (emails.length === 0) {
        setNote("Those contacts had no email to match. Type an email, or pick contacts that include email.");
        return;
      }
      const result = await matchPicked.mutateAsync({ emails });
      setNote(
        result.matchCount
          ? "Choose who to invite. They still have to accept the friend request."
          : "None of those picked contacts have a UR account yet. Type an email if you know it.",
      );
    } catch {
      setNote("Phone contacts were not shared. You can import Google contacts or type an email.");
    }
  }

  async function findNativePhoneContacts(): Promise<void> {
    try {
      const collected = await collectNativeContactEmails({
        requestPermission: requestNativeContactsPermission,
        loadContacts: loadNativeContactsFromDevice,
      });
      if (collected.permission !== "granted") {
        setNote(NATIVE_PHONE_CONTACTS_DENIED);
        return;
      }
      if (collected.emails.length === 0) {
        setNote(NATIVE_PHONE_CONTACTS_EMPTY);
        return;
      }
      const result = await matchPicked.mutateAsync({ emails: collected.emails });
      const truncatedNote = collected.truncated
        ? " Only the first 200 contact emails were checked."
        : "";
      setNote(
        result.matchCount
          ? `Choose who to invite. They still have to accept the friend request.${truncatedNote}`
          : `None of those contacts have a UR account yet. Type an email if you know it.${truncatedNote}`,
      );
    } catch {
      setNote("Phone contacts were not shared. You can import Google contacts or type an email.");
    }
  }

  return (
    <View style={{ gap: 10 }}>
      <Text style={{ color: colors.gold, fontSize: 12, lineHeight: 18 }}>
        Find people who already have a UR account, then choose who to invite as friends. After they
        accept, you can invite those friends to table games. Nobody is added unless they accept.
      </Text>
      <Pressable
        disabled={startGoogle.isPending}
        onPress={() => void importGoogle()}
        style={{ backgroundColor: colors.primary, borderRadius: 10, padding: 14, alignItems: "center" }}
      >
        <Text style={{ color: "#fff", fontWeight: "700" }}>Import Google contacts</Text>
      </Pressable>
      {status.data && !status.data.configured ? (
        <Text style={{ color: colors.gold, fontSize: 12, lineHeight: 18 }}>
          {status.data.message}
          {status.data.missingEnvNames.length
            ? ` Needed names: ${status.data.missingEnvNames.join(", ")}.`
            : ""}
        </Text>
      ) : (
        <Text style={{ color: colors.gold, fontSize: 12, lineHeight: 18 }}>
          {status.data?.message ??
            "Sign in with your own Google account and allow contacts. UR login stays as it is."}
        </Text>
      )}

      {Platform.OS === "web" && pickerReady ? (
        <Pressable
          disabled={matchPicked.isPending}
          onPress={() => void pickPhoneContacts()}
          style={{ backgroundColor: colors.primary, borderRadius: 10, padding: 14, alignItems: "center" }}
        >
          <Text style={{ color: "#fff", fontWeight: "700" }}>Pick from phone contacts</Text>
        </Pressable>
      ) : Platform.OS === "web" ? (
        <Text style={{ color: colors.gold, fontSize: 12, lineHeight: 18 }}>
          {PHONE_CONTACTS_UNAVAILABLE_NOTE}
        </Text>
      ) : (
        <>
          <Text style={{ color: colors.gold, fontSize: 12, lineHeight: 18 }}>
            {NATIVE_PHONE_CONTACTS_NOTE}
          </Text>
          <Pressable
            disabled={matchPicked.isPending}
            onPress={() => void findNativePhoneContacts()}
            style={{ backgroundColor: colors.primary, borderRadius: 10, padding: 14, alignItems: "center" }}
          >
            <Text style={{ color: "#fff", fontWeight: "700" }}>{NATIVE_PHONE_CONTACTS_BUTTON}</Text>
          </Pressable>
        </>
      )}

      {note ? (
        <Text style={{ color: colors.gold, fontSize: 12, lineHeight: 18 }}>{note}</Text>
      ) : null}
      {startGoogle.error ? (
        <Text style={{ color: "#c0392b", fontSize: 13 }}>{startGoogle.error.message}</Text>
      ) : null}
      {matchPicked.error ? (
        <Text style={{ color: "#c0392b", fontSize: 13 }}>{matchPicked.error.message}</Text>
      ) : null}
      {inviteSelected.error ? (
        <Text style={{ color: "#c0392b", fontSize: 13 }}>{inviteSelected.error.message}</Text>
      ) : null}

      {matches.length > 0 ? (
        <View style={{ gap: 8 }}>
          <Text style={{ color: colors.gold, fontWeight: "800" }}>People on UR from those contacts</Text>
          {matches.map((row) => {
            const canChoose = !row.alreadyFriend && !row.requestPending;
            return (
              <Pressable
                key={row.userId}
                disabled={!canChoose}
                onPress={() =>
                  setChosen((prev) => ({ ...prev, [row.userId]: !prev[row.userId] }))
                }
                style={{
                  borderWidth: 1,
                  borderColor: colors.border,
                  borderRadius: 10,
                  padding: 12,
                  opacity: canChoose ? 1 : 0.7,
                }}
              >
                <Text style={{ color: colors.gold, fontWeight: "700" }}>
                  {canChoose ? (chosen[row.userId] ? "☑ " : "☐ ") : ""}
                  {row.displayName}
                </Text>
                <Text style={{ color: colors.gold, fontSize: 12 }}>{row.email}</Text>
                {row.alreadyFriend ? (
                  <Text style={{ color: colors.gold, fontSize: 12 }}>Already friends. You can invite them to a table game.</Text>
                ) : null}
                {row.requestPending ? (
                  <Text style={{ color: colors.gold, fontSize: 12 }}>Friend request sent. They still have to accept.</Text>
                ) : null}
              </Pressable>
            );
          })}
          {unmatchedCount > 0 ? (
            <Text style={{ color: colors.gold, fontSize: 12 }}>
              {unmatchedCount} contact{unmatchedCount === 1 ? "" : "s"} did not match a UR account. Those
              emails are not listed here.
            </Text>
          ) : null}
          <Pressable
            disabled={selectedIds.length === 0 || inviteSelected.isPending}
            onPress={() => inviteSelected.mutate({ memberUserIds: selectedIds })}
            style={{
              backgroundColor: colors.primary,
              borderRadius: 10,
              padding: 14,
              alignItems: "center",
              opacity: selectedIds.length === 0 ? 0.5 : 1,
            }}
          >
            <Text style={{ color: "#fff", fontWeight: "700" }}>Invite selected people</Text>
          </Pressable>
          <Pressable onPress={() => clearMatches.mutate()}>
            <Text style={{ color: colors.gold, fontSize: 12 }}>Clear this match list</Text>
          </Pressable>
        </View>
      ) : matchesQuery.data ? (
        <Text style={{ color: colors.gold, fontSize: 12 }}>
          No UR members matched yet. Type an email below if you know it.
        </Text>
      ) : null}
    </View>
  );
}
