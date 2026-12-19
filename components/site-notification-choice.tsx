import { useEffect, useState } from "react";
import { Platform, Text, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { AppPressable } from "@/components/app-pressable";
import { useAuth } from "@/lib/auth-context";
import { subscribeCallRing } from "@/lib/call-ring-client";
import { trpc } from "@/lib/trpc";

const LOCAL_KEY = "ur.website.notifications.choice.v1";

async function readLocalChoice(): Promise<"yes" | "no" | null> {
  if (Platform.OS === "web" && typeof localStorage !== "undefined") {
    const value = localStorage.getItem(LOCAL_KEY);
    return value === "yes" || value === "no" ? value : null;
  }
  try {
    const value = await AsyncStorage.getItem(LOCAL_KEY);
    return value === "yes" || value === "no" ? value : null;
  } catch {
    return null;
  }
}

async function writeLocalChoice(choice: "yes" | "no"): Promise<void> {
  if (Platform.OS === "web" && typeof localStorage !== "undefined") {
    localStorage.setItem(LOCAL_KEY, choice);
  }
  try {
    await AsyncStorage.setItem(LOCAL_KEY, choice);
  } catch {
    /* server copy still keeps the answer */
  }
}

/** Asks once. Yes or no stays saved on the server and on this device after reload. */
export function SiteNotificationChoice() {
  const { isAuthenticated } = useAuth();
  const saved = trpc.siteConnect.notificationChoice.useQuery(undefined, { enabled: isAuthenticated });
  const save = trpc.siteConnect.saveNotificationChoice.useMutation();
  const publicKey = trpc.social.callRingPublicKey.useQuery(undefined, {
    enabled: isAuthenticated,
    staleTime: 60_000,
  }).data?.publicKey;
  const registerRing = trpc.social.registerCallRing.useMutation();
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    if (!isAuthenticated) {
      setHidden(true);
      return;
    }
    let cancelled = false;
    void (async () => {
      const serverChoice = saved.data?.choice;
      const local = await readLocalChoice();
      if (cancelled) return;
      const choice = serverChoice && serverChoice !== "unset" ? serverChoice : local;
      if (choice === "yes" || choice === "no") {
        await writeLocalChoice(choice);
        if (cancelled) return;
        setHidden(true);
        if (choice === "yes" && Platform.OS === "web" && publicKey) {
          void subscribeCallRing({
            publicKey,
            register: (subscription) => registerRing.mutateAsync(subscription),
          });
        }
        if (choice && serverChoice === "unset") {
          void save.mutateAsync({ choice });
        }
        return;
      }
      if (saved.isFetched) setHidden(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, saved.data?.choice, saved.isFetched, publicKey]);

  async function answer(choice: "yes" | "no"): Promise<void> {
    await writeLocalChoice(choice);
    await save.mutateAsync({ choice });
    setHidden(true);
    if (choice !== "yes" || Platform.OS !== "web") return;
    if (typeof Notification === "undefined") return;
    const permission = await Notification.requestPermission();
    if (permission !== "granted" || !publicKey) return;
    await subscribeCallRing({
      publicKey,
      register: (subscription) => registerRing.mutateAsync(subscription),
    });
  }

  if (!isAuthenticated || hidden) return null;

  return (
    <View
      style={{
        position: "absolute",
        left: 12,
        right: 12,
        bottom: 16,
        backgroundColor: "#111827",
        borderRadius: 16,
        padding: 14,
        gap: 8,
        zIndex: 40,
        borderWidth: 1,
        borderColor: "#4F46E5",
      }}
    >
      <Text style={{ color: "#FFD700", fontWeight: "800" }}>Allow notifications from this website?</Text>
      <Text style={{ color: "#e2e8f0", fontSize: 13, lineHeight: 18 }}>
        Yes or no is saved on your account. A reload will not ask again.
      </Text>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <AppPressable
          onPress={() => void answer("yes")}
          style={{ flex: 1, backgroundColor: "#4F46E5", borderRadius: 12, padding: 12, alignItems: "center" }}
        >
          <Text style={{ color: "#fff", fontWeight: "800" }}>Yes</Text>
        </AppPressable>
        <AppPressable
          onPress={() => void answer("no")}
          style={{ flex: 1, backgroundColor: "#374151", borderRadius: 12, padding: 12, alignItems: "center" }}
        >
          <Text style={{ color: "#fff", fontWeight: "800" }}>No</Text>
        </AppPressable>
      </View>
    </View>
  );
}
