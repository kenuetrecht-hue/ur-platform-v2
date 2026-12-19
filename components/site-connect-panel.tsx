import { useState } from "react";
import { Linking, Platform, Text, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { AppPressable } from "@/components/app-pressable";
import { useColors } from "@/hooks/use-colors";
import { trpc } from "@/lib/trpc";

async function openConnectUrl(url: string): Promise<void> {
  if (!url.startsWith("https://github.com/login/oauth/authorize")) return;
  if (Platform.OS === "web" && typeof window !== "undefined") {
    window.location.href = url;
    return;
  }
  const canOpen = await Linking.canOpenURL(url);
  if (canOpen) await WebBrowser.openBrowserAsync(url);
  else await Linking.openURL(url);
}

/** Shown wherever a website needs GitHub or a host. Starts that service's own sign-in. */
export function SiteConnectPanel({
  autoHint,
  returnTo = "/games",
}: {
  autoHint?: string;
  returnTo?: "/games" | "/ais";
}) {
  const colors = useColors();
  const utils = trpc.useUtils();
  const status = trpc.siteConnect.status.useQuery();
  const startGithub = trpc.siteConnect.startGithub.useMutation();
  const startHost = trpc.siteConnect.startHost.useMutation();
  const disconnect = trpc.siteConnect.disconnectGithub.useMutation({
    onSuccess: () => void utils.siteConnect.status.invalidate(),
  });
  const [note, setNote] = useState<string | null>(null);
  const data = status.data;

  async function connectGithub(): Promise<void> {
    const result = await startGithub.mutateAsync({ returnTo });
    setNote(result.message);
    if (result.url) await openConnectUrl(result.url);
  }

  async function connectHost(): Promise<void> {
    const result = await startHost.mutateAsync({ returnTo });
    setNote(result.message);
    void utils.siteConnect.status.invalidate();
    if (result.url) await openConnectUrl(result.url);
  }

  return (
    <View style={{ gap: 8, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 12 }}>
      <Text style={{ color: colors.foreground, fontWeight: "800" }}>Connect GitHub and a host</Text>
      <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 18 }}>
        {autoHint ??
          "Your UR sign-in stays as it is. GitHub and the host ask you to sign in on their own screens. Google, Apple, or Samsung cannot sign you into GitHub."}
      </Text>
      {data ? (
        <>
          <Text style={{ color: colors.foreground, fontSize: 13 }}>{data.githubMessage}</Text>
          <Text style={{ color: colors.foreground, fontSize: 13 }}>{data.hostMessage}</Text>
          {!data.githubConfigured ? (
            <Text style={{ color: colors.muted, fontSize: 12 }}>
              Connection is not set up yet.
              {data.missingEnvNames.length ? ` Needed names: ${data.missingEnvNames.join(", ")}.` : ""}
            </Text>
          ) : null}
        </>
      ) : null}
      {note ? <Text style={{ color: colors.muted, fontSize: 12 }}>{note}</Text> : null}
      <AppPressable
        onPress={() => void connectGithub()}
        style={{ backgroundColor: colors.primary, borderRadius: 12, padding: 12, alignItems: "center" }}
      >
        <Text style={{ color: "#fff", fontWeight: "800" }}>
          {data?.githubConnected ? "Reconnect GitHub" : "Connect GitHub"}
        </Text>
      </AppPressable>
      <AppPressable
        onPress={() => void connectHost()}
        style={{ backgroundColor: colors.primary, borderRadius: 12, padding: 12, alignItems: "center" }}
      >
        <Text style={{ color: "#fff", fontWeight: "800" }}>
          {data?.hostConnected ? "GitHub Pages connected" : "Connect GitHub Pages"}
        </Text>
      </AppPressable>
      {data?.githubConnected ? (
        <AppPressable onPress={() => disconnect.mutate()}>
          <Text style={{ color: colors.muted, fontWeight: "700" }}>Disconnect GitHub</Text>
        </AppPressable>
      ) : null}
    </View>
  );
}
