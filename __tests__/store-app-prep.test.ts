import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { STORE_SIGN_IN_ENABLED } from "../lib/social-sign-in";
import {
  APPLE_DEVELOPER_FEE,
  GOOGLE_PLAY_DEVELOPER_FEE,
  STORE_APP_NAME,
  STORE_BUNDLE_ID,
  STORE_CONTACTS_PERMISSION,
  STORE_DEEP_LINK_SCHEME,
  STORE_PRIVACY_POLICY_URL,
} from "../lib/store-app-identity";
import {
  collectNativeContactEmails,
  emailsFromNativeContacts,
  MAX_NATIVE_CONTACT_EMAILS,
  NATIVE_PHONE_CONTACTS_BUTTON,
} from "../lib/native-phone-contacts";
import { PLATFORM_PRIVACY_SECTIONS } from "../lib/platform-privacy-policy";

describe("store app preparation", () => {
  it("uses the UR Platform store name and bundle id", () => {
    expect(STORE_APP_NAME).toBe("UR Platform");
    expect(STORE_BUNDLE_ID).toBe("llc.urplatform.app");
    expect(STORE_DEEP_LINK_SCHEME).toBe("manus20260430224643");
    const config = readFileSync("app.config.ts", "utf8");
    expect(config).toContain("STORE_APP_NAME");
    expect(config).toContain("STORE_BUNDLE_ID");
    expect(config).toContain("NSContactsUsageDescription");
    expect(config).toContain("READ_CONTACTS");
    expect(config).toContain("WRITE_CONTACTS");
    expect(config).toContain("STORE_PRIVACY_POLICY_URL");
    expect(STORE_PRIVACY_POLICY_URL).toBe("https://urplatform.llc/privacy");
    expect(config).not.toContain("space.manus.ur.creator.platform");
  });

  it("keeps store Google Apple Samsung sign-in off", () => {
    expect(STORE_SIGN_IN_ENABLED).toBe(false);
    expect(readFileSync("lib/social-sign-in.ts", "utf8")).toContain(
      "export const STORE_SIGN_IN_ENABLED = false",
    );
    expect(readFileSync("app.config.ts", "utf8")).toContain("usesAppleSignIn: false");
  });

  it("lists the store fees already written for the owner", () => {
    expect(APPLE_DEVELOPER_FEE).toBe("$99 per year");
    expect(GOOGLE_PLAY_DEVELOPER_FEE).toBe("$25 one time");
    const notes = readFileSync("store/after-you-pay.md", "utf8");
    expect(notes).toContain("$99");
    expect(notes).toContain("$25");
    expect(notes).toMatch(/do not submit/i);
  });

  it("extracts only emails from native contacts and caps the match list", () => {
    const emails = emailsFromNativeContacts([
      { emails: [{ email: "Pat@UR.test" }, { email: "bad" }] },
      { emails: [{ email: "pat@ur.test" }] },
      { emails: [{ email: "member@ur.test" }] },
    ]);
    expect(emails).toEqual(["pat@ur.test", "member@ur.test"]);
    const many = Array.from({ length: 250 }, (_, index) => ({
      emails: [{ email: `person${index}@ur.test` }],
    }));
    expect(emailsFromNativeContacts(many)).toHaveLength(MAX_NATIVE_CONTACT_EMAILS);
  });

  it("does not load contacts when permission is denied", async () => {
    let loaded = false;
    const result = await collectNativeContactEmails({
      requestPermission: async () => "denied",
      loadContacts: async () => {
        loaded = true;
        return [{ emails: [{ email: "hidden@ur.test" }] }];
      },
    });
    expect(result.permission).toBe("denied");
    expect(result.emails).toEqual([]);
    expect(loaded).toBe(false);
  });

  it("loads emails only after permission is granted", async () => {
    const result = await collectNativeContactEmails({
      requestPermission: async () => "granted",
      loadContacts: async () => [{ emails: [{ email: "Member@ur.test" }] }],
    });
    expect(result.permission).toBe("granted");
    expect(result.emails).toEqual(["member@ur.test"]);
  });

  it("puts the native contacts button on the friends panel", () => {
    const panel = readFileSync("components/contact-invite-panel.tsx", "utf8");
    expect(panel).toContain("NATIVE_PHONE_CONTACTS_BUTTON");
    expect(panel).toContain("collectNativeContactEmails");
    expect(panel).toContain("Import Google contacts");
    expect(panel).toContain("Invite selected people");
    expect(NATIVE_PHONE_CONTACTS_BUTTON).toBe("Find people from phone contacts");
    expect(STORE_CONTACTS_PERMISSION).toMatch(/only when you tap/i);
  });

  it("tells the privacy page that contacts are chosen, not uploaded in silence", () => {
    const contacts = PLATFORM_PRIVACY_SECTIONS.find((section) => section.id === "contacts");
    expect(contacts?.bullets.join(" ")).toMatch(/email/i);
    expect(contacts?.bullets.join(" ")).toMatch(/accept/i);
    expect(readFileSync("legal/PRIVACY_POLICY.md", "utf8")).toMatch(/phone contacts/i);
  });
});
