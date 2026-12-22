/**
 * Google contacts OAuth callback. The member signs into their own Google account.
 * This does not replace UR login.
 */

import type { Express, Request, Response } from "express";
import {
  contactsBrowserOrigin,
  finishGoogleContactsOAuthCallback,
} from "./contacts-import-service";

function queryParam(req: Request, key: string): string {
  const value = req.query[key];
  return typeof value === "string" ? value.trim() : "";
}

export function registerGoogleContactsRoutes(app: Express): void {
  app.get("/api/contacts/google/callback", async (req: Request, res: Response) => {
    const code = queryParam(req, "code").slice(0, 400);
    const state = queryParam(req, "state").slice(0, 800);
    const origin = contactsBrowserOrigin();
    const fallback = `${origin}/messages?tab=friends`;
    if (!code || !state) {
      res.redirect(302, `${fallback}&contacts=missing`);
      return;
    }
    try {
      await finishGoogleContactsOAuthCallback({ code, state });
      res.redirect(302, `${fallback}&contacts=ready`);
    } catch {
      res.redirect(302, `${fallback}&contacts=failed`);
    }
  });
}
