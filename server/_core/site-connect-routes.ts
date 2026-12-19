/**
 * GitHub OAuth callback. The browser returns here after GitHub's own sign-in.
 */

import type { Express, Request, Response } from "express";
import { finishGithubOAuthCallback, siteConnectPublicOrigin } from "./site-connect-service";

function queryParam(req: Request, key: string): string {
  const value = req.query[key];
  return typeof value === "string" ? value.trim() : "";
}

export function registerSiteConnectRoutes(app: Express): void {
  app.get("/api/site-connect/github/callback", async (req: Request, res: Response) => {
    const code = queryParam(req, "code").slice(0, 200);
    const state = queryParam(req, "state").slice(0, 800);
    const origin =
      siteConnectPublicOrigin() === "http://localhost:3000"
        ? "http://localhost:8082"
        : siteConnectPublicOrigin();
    const fallback = `${origin}/games`;
    if (!code || !state) {
      res.redirect(302, `${fallback}?github=missing`);
      return;
    }
    try {
      const finished = await finishGithubOAuthCallback({ code, state });
      res.redirect(302, `${origin}${finished.returnTo}?github=connected`);
    } catch {
      res.redirect(302, `${fallback}?github=failed`);
    }
  });
}
