import type { Express, Request, Response } from "express";
import { isIpBlocked } from "./api-security";
import { ENV } from "./env";
import { isPlatformOwner } from "./owner-auth";
import { sdk } from "./sdk";

const SAFE_KEY_PATTERN = /^[a-zA-Z0-9/_.-]+$/;

function isValidStorageKey(key: string): boolean {
  if (!key || key.length > 512) return false;
  if (key.includes("..") || key.startsWith("/")) return false;
  return SAFE_KEY_PATTERN.test(key);
}

/** Sandbox files live under sandbox/{userId}/… or game-sandbox/{userId}/…. */
export function storageKeyOwnerId(key: string): string | null {
  const [root, ownerId] = key.split("/");
  if ((root === "sandbox" || root === "game-sandbox") && ownerId) return ownerId;
  return null;
}

export function canReadStoredFile(params: {
  key: string;
  userId: string | number;
  isOwner: boolean;
}): boolean {
  const ownerId = storageKeyOwnerId(params.key);
  if (!ownerId) return false;
  if (params.isOwner) return true;
  return ownerId === String(params.userId);
}

export function registerStorageProxy(app: Express) {
  app.get("/manus-storage/*", async (req: Request, res: Response) => {
    const key = (req.params as unknown as Record<string, string>)[0];

    if (!key || !isValidStorageKey(key)) {
      res.status(400).json({ error: "Invalid storage key" });
      return;
    }

    if (isIpBlocked(req.socket.remoteAddress ?? "unknown")) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    let user;
    try {
      user = await sdk.authenticateRequest(req);
    } catch {
      res.status(401).json({ error: "Authentication required" });
      return;
    }

    if (
      !canReadStoredFile({
        key,
        userId: user.id,
        isOwner: isPlatformOwner(user),
      })
    ) {
      res.status(404).json({ error: "Not found" });
      return;
    }

    if (!ENV.forgeApiUrl || !ENV.forgeApiKey) {
      res.status(503).json({ error: "Storage unavailable" });
      return;
    }

    try {
      const forgeUrl = new URL(
        "v1/storage/presign/get",
        ENV.forgeApiUrl.replace(/\/+$/, "") + "/",
      );
      forgeUrl.searchParams.set("path", key);

      const forgeResp = await fetch(forgeUrl, {
        headers: { Authorization: `Bearer ${ENV.forgeApiKey}` },
      });

      if (!forgeResp.ok) {
        console.error(`[StorageProxy] backend error: ${forgeResp.status}`);
        res.status(502).json({ error: "Storage backend error" });
        return;
      }

      const { url } = (await forgeResp.json()) as { url: string };
      if (!url) {
        res.status(502).json({ error: "Storage unavailable" });
        return;
      }

      res.set("Cache-Control", "private, no-store");
      res.redirect(307, url);
    } catch (err) {
      console.error("[StorageProxy] failed:", err);
      res.status(502).json({ error: "Storage unavailable" });
    }
  });
}
