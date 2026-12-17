import { useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { getSupabaseClientAsync } from "@/lib/supabase";
import {
  SOCIAL_SIGN_IN_CHOICES,
  authorizationCodeFromRedirect,
  friendlySocialSignInError,
  STORE_SIGN_IN_ENABLED,
  socialSignInRedirectUrl,
  supabaseProviderForSocialSignIn,
  type SocialSignInId,
} from "@/lib/social-sign-in";
import { LANDING_THEME as T } from "@/lib/landing-theme";

WebBrowser.maybeCompleteAuthSession();

type Props = {
  disabled?: boolean;
  turnstileRequired?: boolean;
  turnstileToken?: string;
  requireAgreement?: boolean;
  agreed?: boolean;
  onSignedIn: () => Promise<void> | void;
  onError: (message: string | null) => void;
};

export function SocialSignInButtons({
  disabled,
  turnstileRequired,
  turnstileToken,
  requireAgreement,
  agreed,
  onSignedIn,
  onError,
}: Props) {
  const [busyId, setBusyId] = useState<SocialSignInId | null>(null);

  if (!STORE_SIGN_IN_ENABLED) return null;

  const start = async (id: SocialSignInId) => {
    if (requireAgreement && !agreed) {
      onError("Check the agreement box, then choose Google, Apple, or Samsung.");
      return;
    }
    if (turnstileRequired && !turnstileToken?.trim()) {
      onError("Complete the security check, then choose an account.");
      return;
    }
    setBusyId(id);
    onError(null);
    try {
      const redirectTo = socialSignInRedirectUrl({
        platform: Platform.OS === "web" ? "web" : "native",
        origin: Platform.OS === "web" && typeof window !== "undefined" ? window.location.origin : undefined,
        nativeRedirect: Linking.createURL("/login"),
      });
      const supabase = await getSupabaseClientAsync();
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: supabaseProviderForSocialSignIn(id),
        options: {
          redirectTo,
          skipBrowserRedirect: true,
        },
      });
      if (error) throw new Error(error.message);
      if (!data.url) throw new Error("That sign-in did not open.");
      if (Platform.OS === "web") {
        window.location.assign(data.url);
        return;
      }
      const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
      if (result.type !== "success" || !result.url) {
        throw new Error("The account window closed before sign-in finished.");
      }
      const code = authorizationCodeFromRedirect(result.url);
      if (!code) throw new Error("The account window did not return a sign-in code.");
      const exchanged = await supabase.auth.exchangeCodeForSession(code);
      if (exchanged.error || !exchanged.data.session) {
        throw new Error(exchanged.error?.message || "Sign-in did not finish.");
      }
      await onSignedIn();
    } catch (err) {
      const message = err instanceof Error ? err.message : "That sign-in did not finish.";
      onError(friendlySocialSignInError(message));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <View style={{ gap: 8, width: "100%" }} testID="social-sign-in">
      {SOCIAL_SIGN_IN_CHOICES.map((choice) => (
        <Pressable
          key={choice.id}
          accessibilityRole="button"
          disabled={disabled || busyId !== null}
          onPress={() => void start(choice.id)}
          testID={`social-sign-in-${choice.id}`}
          style={{
            borderWidth: 1,
            borderColor: "rgba(255,255,255,0.28)",
            borderRadius: 12,
            paddingVertical: 12,
            paddingHorizontal: 14,
            alignItems: "center",
            opacity: disabled || busyId !== null ? 0.6 : 1,
          }}
        >
          <Text style={{ color: T.text, fontWeight: "800", fontSize: 15 }}>
            {busyId === choice.id ? "Opening…" : choice.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
