/**
 * Bring in a signed-in member's own contacts so they can choose who to invite.
 * Google contacts use that member's Google account. Tokens stay on the server.
 * The full contact list is not kept after matches are shown.
 */

import { createHash, createHmac, randomBytes, timingSafeEqual } from "crypto";
import { TRPCError } from "@trpc/server";
import { isUnsetOrPlaceholderEnv } from "../../lib/affiliate-link-policy";
import { getUserByEmail } from "../db";
import { sanitizeUserText } from "./input-sanitize";
import {
  friendshipStatusBetween,
  registerSocialUser,
  resolveUserIdByEmail,
  sendFriendRequest,
} from "./social-service";
import { getSocialProfile } from "./social-feed-service";

const GOOGLE_CONTACTS_SCOPE = "https://www.googleapis.com/auth/contacts.readonly";
const MATCH_TTL_MS = 15 * 60 * 1000;
const OAUTH_TTL_MS = 10 * 60 * 1000;
const MAX_GOOGLE_EMAILS = 2000;
const MAX_PICKED_EMAILS = 200;
const MAX_INVITES = 50;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type MemberLookup = {
  userId: string;
  email: string;
  displayName: string;
};

type MatchRow = {
  userId: string;
  email: string;
  displayName: string;
  alreadyFriend: boolean;
  requestPending: boolean;
};

type MatchSession = {
  userId: string;
  source: "google" | "phone";
  matches: MatchRow[];
  unmatchedCount: number;
  expiresAt: number;
};

type PendingOauth = {
  userId: string;
  fromEmail: string;
  codeVerifier: string;
  exp: number;
};

const matchSessions = new Map<string, MatchSession>();
const pendingOauth = new Map<string, PendingOauth>();

let memberLookupForTests: ((email: string) => Promise<MemberLookup | null>) | null = null;

export function _resetContactsImportForTests(): void {
  matchSessions.clear();
  pendingOauth.clear();
  memberLookupForTests = null;
}

export function _setContactMemberLookupForTests(
  lookup: ((email: string) => Promise<MemberLookup | null>) | null,
): void {
  memberLookupForTests = lookup;
}

function readEnvValue(name: string): string {
  const value = (process.env[name] ?? "").trim();
  return isUnsetOrPlaceholderEnv(value) ? "" : value;
}

function googleContactsClientId(): string {
  return readEnvValue("GOOGLE_CONTACTS_CLIENT_ID");
}

function googleContactsClientSecret(): string {
  return readEnvValue("GOOGLE_CONTACTS_CLIENT_SECRET");
}

function stateSecret(): string {
  return (
    process.env.SITE_CONNECT_SEAL_KEY?.trim() ||
    process.env.SAFETY_SEAL_KEY?.trim() ||
    process.env.JWT_SECRET?.trim() ||
    (process.env.VITEST === "true" || process.env.NODE_ENV === "test" ? "contacts-import-test-state" : "")
  );
}

export function isGoogleContactsConfigured(): boolean {
  return Boolean(googleContactsClientId() && googleContactsClientSecret() && stateSecret());
}

function missingGoogleContactsEnvNames(): string[] {
  const names: string[] = [];
  if (!googleContactsClientId()) names.push("GOOGLE_CONTACTS_CLIENT_ID");
  if (!googleContactsClientSecret()) names.push("GOOGLE_CONTACTS_CLIENT_SECRET");
  if (!stateSecret()) names.push("JWT_SECRET");
  return names;
}

export function contactsPublicOrigin(): string {
  if (process.env.NODE_ENV !== "production") {
    return (
      process.env.GOOGLE_CONTACTS_PUBLIC_URL ??
      process.env.SITE_CONNECT_PUBLIC_URL ??
      "http://localhost:3000"
    ).replace(/\/$/, "");
  }
  return (process.env.APP_URL ?? "https://urplatform.llc").replace(/\/$/, "");
}

export function contactsBrowserOrigin(): string {
  return contactsPublicOrigin() === "http://localhost:3000"
    ? "http://localhost:8082"
    : contactsPublicOrigin();
}

export function googleContactsCallbackUrl(): string {
  return `${contactsPublicOrigin()}/api/contacts/google/callback`;
}

export type GoogleContactsPublicStatus = {
  configured: boolean;
  message: string;
  missingEnvNames: string[];
};

export function getGoogleContactsPublicStatus(): GoogleContactsPublicStatus {
  const configured = isGoogleContactsConfigured();
  return {
    configured,
    message: configured
      ? "Sign in with your own Google account and allow contacts. UR login stays as it is."
      : "Google contacts import is not set up yet.",
    missingEnvNames: configured ? [] : missingGoogleContactsEnvNames(),
  };
}

function pruneExpired(): void {
  const now = Date.now();
  for (const [userId, session] of matchSessions) {
    if (session.expiresAt <= now) matchSessions.delete(userId);
  }
  for (const [nonce, pending] of pendingOauth) {
    if (pending.exp <= now) pendingOauth.delete(nonce);
  }
}

function normalizeEmail(raw: string): string | null {
  const email = sanitizeUserText(raw, 254).toLowerCase();
  if (!EMAIL_RE.test(email)) return null;
  return email;
}

function uniqueEmails(rawEmails: string[], max: number): string[] {
  const emails: string[] = [];
  const seen = new Set<string>();
  for (const raw of rawEmails) {
    const email = normalizeEmail(raw);
    if (!email || seen.has(email)) continue;
    seen.add(email);
    emails.push(email);
    if (emails.length >= max) break;
  }
  return emails;
}

async function lookupMemberByEmail(email: string): Promise<MemberLookup | null> {
  if (memberLookupForTests) return memberLookupForTests(email);

  const socialId = resolveUserIdByEmail(email);
  if (socialId) {
    const profile = getSocialProfile(socialId);
    return {
      userId: socialId,
      email,
      displayName: profile?.displayName?.trim() || email.split("@")[0] || "UR Member",
    };
  }

  if (process.env.VITEST === "true" || process.env.NODE_ENV === "test") {
    return null;
  }

  try {
    const user = await getUserByEmail(email);
    if (!user?.id) return null;
    const userId = String(user.id);
    const displayName = (user.name ?? "").trim() || email.split("@")[0] || "UR Member";
    registerSocialUser({
      userId,
      email: user.email ?? email,
      displayName,
    });
    return { userId, email: (user.email ?? email).toLowerCase(), displayName };
  } catch {
    return null;
  }
}

function publicMatch(row: MatchRow): MatchRow {
  return {
    userId: row.userId,
    email: row.email,
    displayName: row.displayName,
    alreadyFriend: row.alreadyFriend,
    requestPending: row.requestPending,
  };
}

export type ContactMatchResult = {
  source: "google" | "phone";
  matches: MatchRow[];
  unmatchedCount: number;
  matchCount: number;
};

function storeMatchSession(session: MatchSession): ContactMatchResult {
  matchSessions.set(session.userId, session);
  return {
    source: session.source,
    matches: session.matches.map(publicMatch),
    unmatchedCount: session.unmatchedCount,
    matchCount: session.matches.length,
  };
}

export async function matchContactEmails(params: {
  userId: string;
  fromEmail: string;
  emails: string[];
  source: "google" | "phone";
}): Promise<ContactMatchResult> {
  pruneExpired();
  const max = params.source === "phone" ? MAX_PICKED_EMAILS : MAX_GOOGLE_EMAILS;
  const emails = uniqueEmails(params.emails, max);
  const selfEmail = normalizeEmail(params.fromEmail);
  const matches: MatchRow[] = [];
  const seenMembers = new Set<string>();
  let unmatchedCount = 0;

  for (const email of emails) {
    if (selfEmail && email === selfEmail) continue;
    const member = await lookupMemberByEmail(email);
    if (!member || member.userId === params.userId) {
      unmatchedCount += 1;
      continue;
    }
    if (seenMembers.has(member.userId)) continue;
    seenMembers.add(member.userId);
    const status = friendshipStatusBetween(params.userId, member.userId);
    matches.push({
      userId: member.userId,
      email: member.email,
      displayName: sanitizeUserText(member.displayName, 80) || "UR Member",
      alreadyFriend: status === "accepted",
      requestPending: status === "pending",
    });
  }

  return storeMatchSession({
    userId: params.userId,
    source: params.source,
    matches,
    unmatchedCount,
    expiresAt: Date.now() + MATCH_TTL_MS,
  });
}

export function getContactMatchSession(userId: string): ContactMatchResult | null {
  pruneExpired();
  const session = matchSessions.get(userId);
  if (!session) return null;
  return {
    source: session.source,
    matches: session.matches.map(publicMatch),
    unmatchedCount: session.unmatchedCount,
    matchCount: session.matches.length,
  };
}

export function clearContactMatchSession(userId: string): void {
  matchSessions.delete(userId);
}

export function inviteMatchedMembers(params: {
  userId: string;
  fromEmail: string;
  fromName: string;
  memberUserIds: string[];
}): {
  invited: Array<{ userId: string; status: "pending" }>;
  skipped: Array<{ userId: string; reason: string }>;
} {
  pruneExpired();
  const session = matchSessions.get(params.userId);
  if (!session) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "Import or pick contacts again, then choose who to invite.",
    });
  }

  const allowed = new Map(session.matches.map((row) => [row.userId, row]));
  const invited: Array<{ userId: string; status: "pending" }> = [];
  const skipped: Array<{ userId: string; reason: string }> = [];
  const chosen = [...new Set(params.memberUserIds.map((id) => sanitizeUserText(id, 80)).filter(Boolean))].slice(
    0,
    MAX_INVITES,
  );

  if (chosen.length === 0) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Choose at least one person to invite." });
  }

  for (const memberUserId of chosen) {
    const match = allowed.get(memberUserId);
    if (!match) {
      skipped.push({ userId: memberUserId, reason: "That person is not in your current matches." });
      continue;
    }
    if (match.alreadyFriend) {
      skipped.push({ userId: memberUserId, reason: "You are already friends." });
      continue;
    }
    if (match.requestPending) {
      skipped.push({ userId: memberUserId, reason: "A friend request is already waiting." });
      continue;
    }
    try {
      sendFriendRequest({
        fromUserId: params.userId,
        fromEmail: params.fromEmail,
        fromName: params.fromName,
        toEmail: match.email,
      });
      match.requestPending = true;
      invited.push({ userId: memberUserId, status: "pending" });
    } catch (error) {
      const message = error instanceof TRPCError ? error.message : "Could not send that friend request.";
      skipped.push({ userId: memberUserId, reason: message });
    }
  }

  matchSessions.set(params.userId, session);
  return { invited, skipped };
}

function signOauthState(payload: { userId: string; nonce: string; exp: number }): string {
  const secret = stateSecret();
  if (!secret) throw new Error("Cannot start Google contacts without a server seal key.");
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const mac = createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${mac}`;
}

function readOauthState(state: string): { userId: string; nonce: string; exp: number } | null {
  const secret = stateSecret();
  if (!secret) return null;
  const [body, mac] = state.split(".");
  if (!body || !mac) return null;
  const expected = createHmac("sha256", secret).update(body).digest("base64url");
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as {
      userId?: string;
      nonce?: string;
      exp?: number;
    };
    if (!parsed.userId || !parsed.nonce || typeof parsed.exp !== "number") return null;
    if (parsed.exp < Date.now()) return null;
    return { userId: parsed.userId, nonce: parsed.nonce, exp: parsed.exp };
  } catch {
    return null;
  }
}

function pkceChallenge(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

export function startGoogleContactsConnect(
  userId: string,
  fromEmail = "",
): {
  configured: boolean;
  url: string | null;
  message: string;
  missingEnvNames: string[];
} {
  pruneExpired();
  if (!isGoogleContactsConfigured()) {
    return {
      configured: false,
      url: null,
      message: "Google contacts import is not set up yet.",
      missingEnvNames: missingGoogleContactsEnvNames(),
    };
  }
  const nonce = randomBytes(12).toString("hex");
  const codeVerifier = randomBytes(32).toString("base64url");
  const exp = Date.now() + OAUTH_TTL_MS;
  pendingOauth.set(nonce, { userId, fromEmail, codeVerifier, exp });
  const state = signOauthState({ userId, nonce, exp });
  const url =
    `https://accounts.google.com/o/oauth2/v2/auth?client_id=${encodeURIComponent(googleContactsClientId())}` +
    `&redirect_uri=${encodeURIComponent(googleContactsCallbackUrl())}` +
    `&response_type=code` +
    `&scope=${encodeURIComponent(GOOGLE_CONTACTS_SCOPE)}` +
    `&access_type=online` +
    `&prompt=${encodeURIComponent("select_account consent")}` +
    `&code_challenge=${encodeURIComponent(pkceChallenge(codeVerifier))}` +
    `&code_challenge_method=S256` +
    `&state=${encodeURIComponent(state)}`;
  return {
    configured: true,
    url,
    message: "Google will ask you to sign in with your own account and allow contacts.",
    missingEnvNames: [],
  };
}

type GooglePerson = {
  emailAddresses?: Array<{ value?: string }>;
};

async function fetchGoogleContactEmails(accessToken: string): Promise<string[]> {
  const emails: string[] = [];
  let pageToken = "";
  for (let page = 0; page < 5; page += 1) {
    const url = new URL("https://people.googleapis.com/v1/people/me/connections");
    url.searchParams.set("personFields", "emailAddresses");
    url.searchParams.set("pageSize", "1000");
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Google did not return contacts for that account.",
      });
    }
    const body = (await res.json()) as { connections?: GooglePerson[]; nextPageToken?: string };
    for (const person of body.connections ?? []) {
      for (const entry of person.emailAddresses ?? []) {
        if (entry.value) emails.push(entry.value);
      }
    }
    pageToken = body.nextPageToken?.trim() ?? "";
    if (!pageToken || emails.length >= MAX_GOOGLE_EMAILS) break;
  }
  return emails;
}

export async function finishGoogleContactsOAuthCallback(params: {
  code: string;
  state: string;
}): Promise<{ userId: string }> {
  pruneExpired();
  const parsed = readOauthState(params.state);
  if (!parsed) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "That Google contacts link expired. Start again.",
    });
  }
  const pending = pendingOauth.get(parsed.nonce);
  pendingOauth.delete(parsed.nonce);
  if (!pending || pending.userId !== parsed.userId) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "That Google contacts link expired. Start again.",
    });
  }
  if (!isGoogleContactsConfigured()) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "Google contacts import is not set up yet.",
    });
  }

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: googleContactsClientId(),
      client_secret: googleContactsClientSecret(),
      code: params.code,
      code_verifier: pending.codeVerifier,
      grant_type: "authorization_code",
      redirect_uri: googleContactsCallbackUrl(),
    }),
  });
  const tokenBody = (await tokenRes.json()) as { access_token?: string };
  const accessToken = tokenBody.access_token?.trim() ?? "";
  if (!accessToken) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Google did not finish the contacts sign-in." });
  }

  const emails = await fetchGoogleContactEmails(accessToken);
  await matchContactEmails({
    userId: parsed.userId,
    fromEmail: pending.fromEmail,
    emails,
    source: "google",
  });
  return { userId: parsed.userId };
}
