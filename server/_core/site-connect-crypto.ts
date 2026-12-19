/**
 * Encrypt GitHub/host tokens at rest. Never return plaintext to the client.
 */

import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from "crypto";

const TEST_SEAL = Buffer.alloc(32, 7);

function readSealKey(): Buffer | null {
  const raw = (process.env.SITE_CONNECT_SEAL_KEY ?? process.env.SAFETY_SEAL_KEY ?? "").trim();
  if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, "hex");
  if (raw) {
    const decoded = Buffer.from(raw, "base64");
    if (decoded.length === 32) return decoded;
  }
  if (process.env.VITEST === "true" || process.env.NODE_ENV === "test") return TEST_SEAL;
  return null;
}

export function siteConnectSealReady(): boolean {
  return readSealKey() !== null;
}

export function sealSiteConnectSecret(plain: string): string {
  const key = readSealKey();
  if (!key) {
    throw new Error("SITE_CONNECT_SEAL_KEY or SAFETY_SEAL_KEY is required to save a connection.");
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString("hex");
}

export function openSiteConnectSecret(sealed: string): string {
  const key = readSealKey();
  if (!key) {
    throw new Error("SITE_CONNECT_SEAL_KEY or SAFETY_SEAL_KEY is required to read a connection.");
  }
  const buf = Buffer.from(sealed, "hex");
  if (buf.length < 29) throw new Error("Sealed connection is not readable.");
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const encrypted = buf.subarray(28);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
}

function stateSecret(): string {
  return (
    process.env.SITE_CONNECT_SEAL_KEY?.trim() ||
    process.env.SAFETY_SEAL_KEY?.trim() ||
    process.env.JWT_SECRET?.trim() ||
    (process.env.VITEST === "true" || process.env.NODE_ENV === "test" ? "site-connect-test-state" : "")
  );
}

export type SiteConnectReturnTo = "/games" | "/ais";

export function safeSiteConnectReturnTo(value: string | undefined): SiteConnectReturnTo {
  return value === "/ais" ? "/ais" : "/games";
}

export function signSiteConnectState(payload: {
  userId: string;
  nonce: string;
  exp: number;
  returnTo?: SiteConnectReturnTo;
}): string {
  const secret = stateSecret();
  if (!secret) throw new Error("Cannot start GitHub connect without a server seal key.");
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const mac = createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${mac}`;
}

export function readSiteConnectState(
  state: string,
): { userId: string; nonce: string; exp: number; returnTo: SiteConnectReturnTo } | null {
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
      returnTo?: string;
    };
    if (!parsed.userId || !parsed.nonce || typeof parsed.exp !== "number") return null;
    if (parsed.exp < Date.now()) return null;
    return {
      userId: parsed.userId,
      nonce: parsed.nonce,
      exp: parsed.exp,
      returnTo: safeSiteConnectReturnTo(parsed.returnTo),
    };
  } catch {
    return null;
  }
}
