/**
 * Google, Apple, and Samsung sign-in.
 * Supabase holds the provider secrets. This file only starts the browser handoff.
 * Samsung is a custom OpenID provider named `samsung` in the Supabase dashboard.
 * Its discovery document is https://account.samsung.com/.well-known/openid-configuration
 */

/** Off until the Google Play and Apple developer accounts are paid. */
export const STORE_SIGN_IN_ENABLED = false;

export const SOCIAL_SIGN_IN_CHOICES = [
  { id: "google", label: "Continue with Google" },
  { id: "apple", label: "Continue with Apple" },
  { id: "samsung", label: "Continue with Samsung" },
] as const;

export type SocialSignInId = (typeof SOCIAL_SIGN_IN_CHOICES)[number]["id"];

export function supabaseProviderForSocialSignIn(
  id: SocialSignInId,
): "google" | "apple" | "custom:samsung" {
  if (id === "samsung") return "custom:samsung";
  return id;
}

/** Where Google, Apple, or Samsung should send the person back. */
export function socialSignInRedirectUrl(params: {
  platform: "web" | "native";
  origin?: string;
  nativeRedirect: string;
}): string {
  if (params.platform === "web") {
    const origin = (params.origin || "https://urplatform.llc").replace(/\/+$/, "");
    return `${origin}/login`;
  }
  return params.nativeRedirect;
}

export function friendlySocialSignInError(message: string): string {
  if (/provider is not enabled|unsupported provider|validation_failed|oauth/i.test(message)) {
    return "That sign-in button is ready. It turns on after the store accounts are paid. Use email until then.";
  }
  return message || "That sign-in did not finish. Use email, or try the button again.";
}

export function authorizationCodeFromRedirect(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.searchParams.get("code")?.trim() ?? "";
  } catch {
    const match = url.match(/[?&]code=([^&#]+)/);
    return match?.[1] ? decodeURIComponent(match[1]) : "";
  }
}
