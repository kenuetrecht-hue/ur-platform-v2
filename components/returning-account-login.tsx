import { useState } from "react";
import { Platform, Pressable, Text, TextInput, View } from "react-native";
import { Link, useLocalSearchParams, useRouter } from "expo-router";
import { useAuth } from "@/lib/auth-context";
import { trpc } from "@/lib/trpc";
import { TurnstileWidget } from "@/components/turnstile-widget";
import { PrimaryActionButton } from "@/components/primary-action-button";
import { explainAuthFailure } from "@/lib/auth-network-error";
import { claimStoredAgeKycPass } from "@/lib/claim-stored-age-kyc-pass";
import { AFTER_ID_PASS_HREF, JOIN_ACCOUNT_HREF } from "@/lib/after-sign-in";
import { EXISTING_ACCOUNT_LOGIN_HINT } from "@/lib/existing-join-login";
import { loadJoinAccountDraft } from "@/lib/join-account-draft";
import { readWebTextInputValue } from "@/lib/read-web-input-value";
import { sendPasswordResetEmail } from "@/lib/send-password-reset";
import { sendPhoneSignInCode } from "@/lib/phone-sign-in-code";
import { getSupabaseClientAsync } from "@/lib/supabase";
import { getStayLoggedIn, setStayLoggedIn } from "@/lib/stay-logged-in";
import { rememberSignedInApiDevice } from "@/lib/known-api-device";
import { useColors } from "@/hooks/use-colors";
import { LANDING_THEME as T } from "@/lib/landing-theme";
import { SocialSignInButtons } from "@/components/social-sign-in-buttons";
import { STORE_SIGN_IN_ENABLED } from "@/lib/social-sign-in";

type Variant = "homepage" | "page";

export function ReturningAccountLogin({ variant = "page" }: { variant?: Variant }) {
  const router = useRouter();
  const colors = useColors();
  const { login, loginWithSmsCode } = useAuth();
  const verifyTurnstile = trpc.auth.verifyTurnstile.useMutation();
  const claimPass = trpc.ageKyc.claimPass.useMutation();
  const turnstileConfig = trpc.auth.turnstileConfig.useQuery(undefined, { staleTime: 60_000 });
  const params = useLocalSearchParams<{ existing?: string }>();
  const saved = loadJoinAccountDraft();
  const alreadyJoined = params.existing === "1";
  const [email, setEmail] = useState(saved.email);
  const [password, setPassword] = useState(saved.password);
  const [showPassword, setShowPassword] = useState(false);
  const [stayLoggedIn, setStayLoggedInBox] = useState(() => getStayLoggedIn());
  const [turnstileToken, setTurnstileToken] = useState("");
  const [error, setError] = useState<string | null>(alreadyJoined ? EXISTING_ACCOUNT_LOGIN_HINT : null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [phoneOpen, setPhoneOpen] = useState(false);
  const [phone, setPhone] = useState("");
  const [smsCode, setSmsCode] = useState("");
  const [smsSent, setSmsSent] = useState(false);
  const [smsBusy, setSmsBusy] = useState(false);
  const [recoverOpen, setRecoverOpen] = useState(false);
  const [recoverChoice, setRecoverChoice] = useState<"password" | "username" | null>(null);

  const homepage = variant === "homepage";
  const staged = variant === "page" || homepage;
  const inputStyle = {
    backgroundColor: staged ? "rgba(255,255,255,0.08)" : colors.surface,
    borderColor: staged ? "rgba(255,255,255,0.28)" : colors.border,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    fontSize: 16,
    color: staged ? T.text : colors.foreground,
    width: "100%" as const,
    ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null),
  };
  const labelColor = staged ? T.text : colors.foreground;
  const mutedColor = staged ? T.muted : colors.muted;
  const linkColor = staged ? T.electric : colors.primary;

  const onSubmit = async () => {
    const emptyRef = { current: null };
    const emailValue = (email.trim() || readWebTextInputValue(emptyRef, "login-email")).trim();
    const passwordValue = (
      password.trim() || readWebTextInputValue(emptyRef, "login-password")
    ).trim();
    if (!emailValue || !passwordValue) {
      setError("Type your email and password, then tap Login.");
      return;
    }
    setStayLoggedIn(stayLoggedIn);
    setBusy(true);
    setError(null);
    try {
      if (turnstileConfig.data?.required && !turnstileToken.trim()) {
        throw new Error("Complete the security check, then tap Login.");
      }
      if (turnstileToken.trim()) {
        try {
          await verifyTurnstile.mutateAsync({ token: turnstileToken, action: "login" });
        } catch {
          /* Sign-in can still work if the check already ran. */
        }
      }
      await login(emailValue, passwordValue, turnstileToken || undefined);
      rememberSignedInApiDevice();
      try {
        await claimStoredAgeKycPass((input) => claimPass.mutateAsync(input));
      } catch {
        /* Returning members already passed ID on the account. */
      }
      router.replace(AFTER_ID_PASS_HREF);
    } catch (err) {
      setError(explainAuthFailure(err));
    } finally {
      setBusy(false);
    }
  };

  const sendNewPassword = async () => {
    const emptyRef = { current: null };
    const emailValue = (email.trim() || readWebTextInputValue(emptyRef, "login-email")).trim();
    if (!emailValue) {
      setNotice(null);
      setError("Type your email, then tap Send a new password.");
      return;
    }
    setResetBusy(true);
    setError(null);
    setNotice(null);
    try {
      await sendPasswordResetEmail(emailValue);
      setNotice(
        "If this email is on UR, check your inbox and spam. Open the link, type a new password twice, then Login.",
      );
    } catch (err) {
      setError(explainAuthFailure(err));
    } finally {
      setResetBusy(false);
    }
  };

  const finishSmsSignIn = async () => {
    if (turnstileConfig.data?.required && !turnstileToken.trim()) {
      setError("Complete the security check, then tap Text the code.");
      return;
    }
    setSmsBusy(true);
    setError(null);
    try {
      if (!smsSent) {
        const supabase = await getSupabaseClientAsync();
        await sendPhoneSignInCode(supabase, phone);
        setSmsSent(true);
        setError("Check your texts. Type the 6-digit code, then tap Sign in with this code.");
        return;
      }
      await loginWithSmsCode(phone, smsCode);
      rememberSignedInApiDevice();
      try {
        await claimStoredAgeKycPass((input) => claimPass.mutateAsync(input));
      } catch {
        /* Returning members already passed ID on the account. */
      }
      router.replace(AFTER_ID_PASS_HREF);
    } catch (err) {
      setError(explainAuthFailure(err));
    } finally {
      setSmsBusy(false);
    }
  };

  return (
    <View
      testID={homepage ? "homepage-sign-in" : "returning-account-login"}
      style={{
        width: "100%",
        gap: 10,
        ...(homepage
          ? {
              marginTop: 16,
              marginBottom: 8,
              padding: 16,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: "rgba(255,255,255,0.22)",
              backgroundColor: "rgba(7,8,13,0.55)",
            }
          : { gap: 12 }),
      }}
    >
      {homepage ? (
        <Text style={{ color: labelColor, fontWeight: "800", fontSize: 18 }}>Login</Text>
      ) : null}

      <Text style={{ color: labelColor, fontWeight: "600" }}>Email</Text>
      <TextInput
        value={email}
        onChangeText={setEmail}
        placeholder="you@example.com"
        placeholderTextColor={mutedColor}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="username"
        textContentType="username"
        autoCorrect={false}
        editable={!busy}
        nativeID="login-email"
        testID="login-email"
        maxLength={254}
        style={inputStyle}
      />

      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Text style={{ color: labelColor, fontWeight: "600" }}>Password</Text>
        <Pressable
          onPress={() => setShowPassword((value) => !value)}
          hitSlop={10}
          testID="show-password"
          accessibilityRole="button"
          style={{ paddingVertical: 6, paddingHorizontal: 8 }}
        >
          <Text style={{ color: linkColor, fontWeight: "800", fontSize: 14 }}>
            {showPassword ? "Hide password" : "Show password"}
          </Text>
        </Pressable>
      </View>
      <TextInput
        value={password}
        onChangeText={setPassword}
        placeholder="Your password"
        placeholderTextColor={mutedColor}
        secureTextEntry={!showPassword}
        autoComplete="current-password"
        textContentType="password"
        editable={!busy}
        nativeID="login-password"
        testID="login-password"
        maxLength={128}
        style={inputStyle}
      />

      <TurnstileWidget action="login" onToken={setTurnstileToken} />
      {STORE_SIGN_IN_ENABLED ? (
        <Text style={{ color: mutedColor, fontSize: 13, textAlign: "center" }}>
          Or use an account you already have
        </Text>
      ) : null}
      <SocialSignInButtons
        disabled={busy}
        turnstileRequired={turnstileConfig.data?.required}
        turnstileToken={turnstileToken}
        onError={setError}
        onSignedIn={async () => {
          rememberSignedInApiDevice();
          try {
            await claimStoredAgeKycPass((input) => claimPass.mutateAsync(input));
          } catch {
            /* Returning members already passed ID on the account. */
          }
          router.replace(AFTER_ID_PASS_HREF);
        }}
      />

      {notice ? (
        <Text
          testID="password-reset-sent"
          style={{ color: staged ? T.text : colors.foreground, fontSize: 14, lineHeight: 20 }}
        >
          {notice}
        </Text>
      ) : null}
      {error ? (
        <Text style={{ color: staged ? "#ffb4b4" : "#c0392b", fontSize: 14, lineHeight: 20 }}>
          {error}
        </Text>
      ) : null}

      <PrimaryActionButton
        label="Login"
        loadingLabel="Logging you in…"
        loading={busy}
        onPress={() => void onSubmit()}
        backgroundColor={staged ? T.brandPurple : colors.primary}
        testID={homepage ? "homepage-sign-in-submit" : "returning-login-submit"}
      />

      {homepage ? (
        <View style={{ gap: 8 }} testID="homepage-lost-password">
          <Pressable
            onPress={() => {
              setRecoverOpen((open) => !open);
              setRecoverChoice(null);
              setNotice(null);
              setError(null);
            }}
            testID="open-lost-password"
            accessibilityRole="button"
          >
            <Text style={{ color: linkColor, fontWeight: "800", fontSize: 15 }}>
              Lost your password? Press here.
            </Text>
          </Pressable>
          {recoverOpen ? (
            <View style={{ gap: 8 }} testID="forgot-which">
              <Text style={{ color: labelColor, fontWeight: "800", fontSize: 15 }}>
                What did you forget?
              </Text>
              <Pressable
                onPress={() => setRecoverChoice("password")}
                testID="forgot-password-choice"
                accessibilityRole="button"
                style={{
                  borderWidth: 1,
                  borderColor: recoverChoice === "password" ? linkColor : "rgba(255,255,255,0.28)",
                  borderRadius: 12,
                  paddingVertical: 10,
                  paddingHorizontal: 12,
                }}
              >
                <Text style={{ color: labelColor, fontWeight: "700" }}>I forgot my password</Text>
              </Pressable>
              <Pressable
                onPress={() => setRecoverChoice("username")}
                testID="forgot-username-choice"
                accessibilityRole="button"
                style={{
                  borderWidth: 1,
                  borderColor: recoverChoice === "username" ? linkColor : "rgba(255,255,255,0.28)",
                  borderRadius: 12,
                  paddingVertical: 10,
                  paddingHorizontal: 12,
                }}
              >
                <Text style={{ color: labelColor, fontWeight: "700" }}>I forgot my username</Text>
              </Pressable>
              {recoverChoice === "username" ? (
                <Text testID="username-is-email" style={{ color: labelColor, fontSize: 14, lineHeight: 20 }}>
                  Your username is the email you signed up with. There is no other username. The only
                  thing to reset is the password.
                </Text>
              ) : null}
              {recoverChoice ? (
                <PrimaryActionButton
                  label="Send a new password to this email"
                  loadingLabel="Sending…"
                  loading={resetBusy}
                  onPress={() => void sendNewPassword()}
                  backgroundColor={T.brandBlue}
                  testID="homepage-send-new-password"
                />
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}

      <Pressable
        onPress={() => {
          setStayLoggedInBox((value) => {
            const next = !value;
            setStayLoggedIn(next);
            return next;
          });
        }}
        style={{ flexDirection: "row", alignItems: "center", gap: 10 }}
        testID="stay-logged-in"
      >
        <View
          style={{
            width: 20,
            height: 20,
            borderRadius: 6,
            borderWidth: 2,
            borderColor: stayLoggedIn ? linkColor : staged ? "rgba(255,255,255,0.4)" : colors.border,
            backgroundColor: stayLoggedIn ? linkColor : "transparent",
          }}
        />
        <Text style={{ color: labelColor, fontSize: 14, flex: 1 }}>
          Stay logged in on this phone or computer
        </Text>
      </Pressable>

      <Text testID="email-is-username" style={{ color: labelColor, fontSize: 14, lineHeight: 20 }}>
        Email is your username.
      </Text>

      {homepage ? null : (
        <PrimaryActionButton
          label="Forgot password? Send a new password to this email"
          loadingLabel="Sending…"
          loading={resetBusy}
          onPress={() => void sendNewPassword()}
          backgroundColor={staged ? T.brandBlue : colors.muted}
          testID="send-new-password"
        />
      )}
      <Pressable onPress={() => setPhoneOpen((open) => !open)} testID="show-phone-code">
        <Text style={{ color: linkColor, fontWeight: "800", fontSize: 14 }}>
          {phoneOpen ? "Hide phone code" : "Text a code to my phone"}
        </Text>
      </Pressable>
      {phoneOpen ? (
        <View style={{ gap: 10 }}>
          <Text style={{ color: labelColor, fontWeight: "600" }}>Mobile number</Text>
          <TextInput
            value={phone}
            onChangeText={setPhone}
            placeholder="317-555-0100"
            placeholderTextColor={mutedColor}
            keyboardType="phone-pad"
            autoComplete="tel"
            textContentType="telephoneNumber"
            style={inputStyle}
            testID="login-phone"
          />
          {smsSent ? (
            <>
              <Text style={{ color: labelColor, fontWeight: "600" }}>Code from the text</Text>
              <TextInput
                value={smsCode}
                onChangeText={setSmsCode}
                placeholder="6-digit code"
                placeholderTextColor={mutedColor}
                keyboardType="number-pad"
                maxLength={6}
                style={inputStyle}
                testID="login-sms-code"
              />
            </>
          ) : null}
          <PrimaryActionButton
            label={smsSent ? "Sign in with this code" : "Text the code"}
            loadingLabel={smsSent ? "Checking…" : "Texting…"}
            loading={smsBusy}
            onPress={() => void finishSmsSignIn()}
            backgroundColor={staged ? T.brandBlue : colors.muted}
            testID="send-phone-code"
          />
        </View>
      ) : null}

      {homepage ? (
        <Link href={JOIN_ACCOUNT_HREF} style={{ color: linkColor, fontWeight: "700", fontSize: 14 }}>
          New to UR? Sign up
        </Link>
      ) : null}
    </View>
  );
}
