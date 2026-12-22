import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import {
  _resetContactsImportForTests,
  getContactMatchSession,
  getGoogleContactsPublicStatus,
  inviteMatchedMembers,
  matchContactEmails,
  startGoogleContactsConnect,
} from "../server/_core/contacts-import-service";
import {
  _resetSocialStateForTests,
  acceptFriendRequest,
  listFriends,
  listPendingFriendRequests,
  registerSocialUser,
} from "../server/_core/social-service";
import { STORE_SIGN_IN_ENABLED } from "../lib/social-sign-in";
import {
  emailsFromPickedContacts,
  PHONE_CONTACTS_UNAVAILABLE_NOTE,
  phoneContactsPickerAvailable,
} from "../lib/phone-contacts";

const hostId = "contacts-host";
const memberId = "contacts-member";
const otherId = "contacts-other";

describe("website contacts import", () => {
  const previousId = process.env.GOOGLE_CONTACTS_CLIENT_ID;
  const previousSecret = process.env.GOOGLE_CONTACTS_CLIENT_SECRET;

  beforeEach(() => {
    _resetContactsImportForTests();
    _resetSocialStateForTests();
    delete process.env.GOOGLE_CONTACTS_CLIENT_ID;
    delete process.env.GOOGLE_CONTACTS_CLIENT_SECRET;
    registerSocialUser({ userId: hostId, email: "host@ur.test", displayName: "Host" });
    registerSocialUser({ userId: memberId, email: "member@ur.test", displayName: "Member" });
    registerSocialUser({ userId: otherId, email: "other@ur.test", displayName: "Other" });
  });

  afterEach(() => {
    if (previousId === undefined) delete process.env.GOOGLE_CONTACTS_CLIENT_ID;
    else process.env.GOOGLE_CONTACTS_CLIENT_ID = previousId;
    if (previousSecret === undefined) delete process.env.GOOGLE_CONTACTS_CLIENT_SECRET;
    else process.env.GOOGLE_CONTACTS_CLIENT_SECRET = previousSecret;
    _resetContactsImportForTests();
    _resetSocialStateForTests();
  });

  it("matches contacts who already have a UR account by email", async () => {
    const result = await matchContactEmails({
      userId: hostId,
      fromEmail: "host@ur.test",
      emails: ["Member@ur.test", "stranger@outside.test", "host@ur.test"],
      source: "google",
    });
    expect(result.matchCount).toBe(1);
    expect(result.matches[0]?.userId).toBe(memberId);
    expect(result.matches[0]?.email).toBe("member@ur.test");
    expect(result.unmatchedCount).toBe(1);
    expect(JSON.stringify(result)).not.toContain("stranger@outside.test");
    expect(getContactMatchSession(hostId)?.matches).toHaveLength(1);
  });

  it("lets the person choose who to invite and still requires the other person to accept", async () => {
    await matchContactEmails({
      userId: hostId,
      fromEmail: "host@ur.test",
      emails: ["member@ur.test", "other@ur.test"],
      source: "phone",
    });
    const invited = inviteMatchedMembers({
      userId: hostId,
      fromEmail: "host@ur.test",
      fromName: "Host",
      memberUserIds: [memberId],
    });
    expect(invited.invited).toEqual([{ userId: memberId, status: "pending" }]);
    expect(listFriends(hostId)).toHaveLength(0);
    expect(listPendingFriendRequests(memberId)).toHaveLength(1);
    expect(listPendingFriendRequests(otherId)).toHaveLength(0);

    const pending = listPendingFriendRequests(memberId)[0];
    expect(pending).toBeTruthy();
    acceptFriendRequest({ userId: memberId, friendshipId: pending!.id });
    expect(listFriends(hostId).map((row) => row.peerUserId)).toEqual([memberId]);
  });

  it("does not invite strangers or people who are not UR members", async () => {
    const matched = await matchContactEmails({
      userId: hostId,
      fromEmail: "host@ur.test",
      emails: ["nobody@outside.test", "also-nobody@outside.test"],
      source: "google",
    });
    expect(matched.matches).toEqual([]);
    expect(matched.unmatchedCount).toBe(2);
    expect(JSON.stringify(matched)).not.toMatch(/nobody@outside\.test|also-nobody@outside\.test/);

    await matchContactEmails({
      userId: hostId,
      fromEmail: "host@ur.test",
      emails: ["member@ur.test"],
      source: "phone",
    });
    const invited = inviteMatchedMembers({
      userId: hostId,
      fromEmail: "host@ur.test",
      fromName: "Host",
      memberUserIds: ["not-a-match", memberId],
    });
    expect(invited.invited.map((row) => row.userId)).toEqual([memberId]);
    expect(invited.skipped.some((row) => row.userId === "not-a-match")).toBe(true);
    expect(listFriends(hostId)).toHaveLength(0);
  });

  it("says Google contacts is not set up yet and lists env var names only", () => {
    const status = getGoogleContactsPublicStatus();
    expect(status.configured).toBe(false);
    expect(status.message).toMatch(/not set up yet/i);
    expect(status.missingEnvNames).toEqual(
      expect.arrayContaining(["GOOGLE_CONTACTS_CLIENT_ID", "GOOGLE_CONTACTS_CLIENT_SECRET"]),
    );
    const started = startGoogleContactsConnect(hostId, "host@ur.test");
    expect(started.configured).toBe(false);
    expect(started.url).toBeNull();
    expect(JSON.stringify(status)).not.toMatch(/ya29\.|access_token|client_secret=/i);
    expect(JSON.stringify(started)).not.toContain("GOOGLE_CONTACTS_CLIENT_SECRET=");
  });

  it("starts Google's own contacts sign-in without putting the secret in the URL", () => {
    process.env.GOOGLE_CONTACTS_CLIENT_ID = "contacts-test-client-id";
    process.env.GOOGLE_CONTACTS_CLIENT_SECRET = "contacts-test-client-secret";
    const started = startGoogleContactsConnect(hostId, "host@ur.test");
    expect(started.configured).toBe(true);
    expect(started.url).toMatch(/^https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth/);
    expect(started.url).toContain("client_id=contacts-test-client-id");
    expect(started.url).toContain(encodeURIComponent("https://www.googleapis.com/auth/contacts.readonly"));
    expect(started.url).not.toContain("contacts-test-client-secret");
    expect(started.url).not.toMatch(/profile|email\+openid|STORE_SIGN_IN/);
  });

  it("keeps store Google Apple Samsung sign-in off", () => {
    expect(STORE_SIGN_IN_ENABLED).toBe(false);
    const signIn = readFileSync("lib/social-sign-in.ts", "utf8");
    expect(signIn).toContain("export const STORE_SIGN_IN_ENABLED = false");
  });

  it("does not pretend a desktop browser can sync the phone address book", () => {
    expect(phoneContactsPickerAvailable(undefined)).toBe(false);
    expect(phoneContactsPickerAvailable({})).toBe(false);
    expect(
      phoneContactsPickerAvailable({
        contacts: { select: async () => [] },
      }),
    ).toBe(true);
    expect(PHONE_CONTACTS_UNAVAILABLE_NOTE).toMatch(/cannot read the phone address book/i);
    expect(PHONE_CONTACTS_UNAVAILABLE_NOTE).toMatch(/computer browser cannot sync/i);
    expect(emailsFromPickedContacts([{ email: ["Pat@UR.test"] }, { email: ["bad"] }])).toEqual([
      "pat@ur.test",
    ]);
  });

  it("puts import buttons on the friends tab and keeps the email invite", () => {
    const panel = readFileSync("components/contact-invite-panel.tsx", "utf8");
    const hub = readFileSync("components/social-hub-panel.tsx", "utf8");
    expect(panel).toContain("Import Google contacts");
    expect(panel).toContain("Pick from phone contacts");
    expect(panel).toContain("Invite selected people");
    expect(hub).toContain("ContactInvitePanel");
    expect(hub).toContain("Send friend request");
    expect(panel).not.toContain("GOOGLE_CONTACTS_CLIENT_SECRET");
    expect(panel).not.toContain("access_token");
  });
});
