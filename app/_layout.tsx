import "@/global.css";
import "@/lib/gold-lettering";
import { Stack } from "expo-router";
import Head from "expo-router/head";
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { Platform, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import "react-native-reanimated";
import "@/lib/_core/nativewind-pressable";
import { ThemeProvider } from "@/lib/theme-provider";
import {
  SafeAreaProvider,
  initialWindowMetrics,
} from "react-native-safe-area-context";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { trpc, createTRPCClient } from "@/lib/trpc";
import { AuthProvider } from "@/lib/auth-context";
import { AuthRouteGuard } from "@/components/auth-route-guard";
import { LandingDemoConversionTracker } from "@/components/landing-demo-conversion-tracker";
import { VisitorTrailTracker } from "@/components/visitor-trail-tracker";
import { PlatformDisclosureFrame } from "@/components/platform-disclosure-frame";
import { OwnerEmergencyAlarm } from "@/components/owner-emergency-alarm";
import { IncomingVideoCallDock } from "@/components/incoming-video-call-dock";
import { AppCallAlerts } from "@/components/app-call-alerts";
import { useRegisterPwaServiceWorker } from "@/hooks/use-register-pwa-service-worker";
import { SiteNotificationChoice } from "@/components/site-notification-choice";

import "react-native-safe-area-context/src/SafeAreaContext";

export const unstable_settings = {
  initialRouteName: "index",
};

export default function RootLayout() {
  useRegisterPwaServiceWorker();
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            refetchOnWindowFocus: false,
            retry: 1,
            staleTime: 20_000,
            gcTime: 5 * 60_000,
          },
        },
      }),
  );
  const [trpcClient] = useState(() => createTRPCClient());

  const RootShell = Platform.OS === "web" ? View : GestureHandlerRootView;

  return (
    <ThemeProvider>
      <Head>
        <title>UR | One website, one app, one login</title>
        <meta
          name="description"
          content="UR is one website and one app for adults 18+. Login once. Every specialist is here. Install it from your browser. No app store needed."
        />
        <meta property="og:title" content="UR | One website, one app, one login" />
        <meta
          property="og:description"
          content="One website and one app for adults 18+. Login once. Every specialist is here. Installs from your browser."
        />
        <meta property="og:type" content="website" />
        <meta property="og:url" content="https://urplatform.llc/" />
        <meta name="theme-color" content="#07080d" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="UR" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <link rel="manifest" href="/manifest.webmanifest" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
      </Head>
      <SafeAreaProvider initialMetrics={initialWindowMetrics}>
        <RootShell style={{ flex: 1 }}>
          <trpc.Provider client={trpcClient} queryClient={queryClient}>
            <QueryClientProvider client={queryClient}>
              <AuthProvider>
                <LandingDemoConversionTracker />
                <VisitorTrailTracker />
                <AuthRouteGuard>
                  <PlatformDisclosureFrame>
                    <OwnerEmergencyAlarm />
                    <Stack
                      screenOptions={{
                        headerShown: false,
                        contentStyle: { backgroundColor: "transparent" },
                      }}
                    />
                  </PlatformDisclosureFrame>
                  <IncomingVideoCallDock />
                  <AppCallAlerts />
                  <SiteNotificationChoice />
                </AuthRouteGuard>
              </AuthProvider>
              <StatusBar style="auto" />
            </QueryClientProvider>
          </trpc.Provider>
        </RootShell>
      </SafeAreaProvider>
    </ThemeProvider>
  );
}
