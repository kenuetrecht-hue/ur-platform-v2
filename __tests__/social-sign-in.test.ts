import { describe, expect, it } from "vitest";
import {
  authorizationCodeFromRedirect,
  friendlySocialSignInError,
  STORE_SIGN_IN_ENABLED,
  socialSignInRedirectUrl,
  supabaseProviderForSocialSignIn,
} from "../lib/social-sign-in";

describe("social sign-in", () => {
  it("maps Google and Apple to Supabase and Samsung to a custom provider", () => {
    expect(supabaseProviderForSocialSignIn("google")).toBe("google");
    expect(supabaseProviderForSocialSignIn("apple")).toBe("apple");
    expect(supabaseProviderForSocialSignIn("samsung")).toBe("custom:samsung");
  });

  it("sends the website back to the live login page", () => {
    expect(
      socialSignInRedirectUrl({
        platform: "web",
        origin: "https://urplatform.llc/",
        nativeRedirect: "manus://login",
      }),
    ).toBe("https://urplatform.llc/login");
  });

  it("sends the phone app back through its own link", () => {
    expect(
      socialSignInRedirectUrl({
        platform: "native",
        origin: "https://urplatform.llc",
        nativeRedirect: "manus20260430224643://login",
      }),
    ).toBe("manus20260430224643://login");
  });

  it("reads the code from the return link and explains a provider that is not paid yet", () => {
    expect(authorizationCodeFromRedirect("https://urplatform.llc/login?code=abc%20123")).toBe("abc 123");
    expect(friendlySocialSignInError("Provider is not enabled")).toMatch(/store accounts are paid/);
    expect(STORE_SIGN_IN_ENABLED).toBe(false);
  });
});
