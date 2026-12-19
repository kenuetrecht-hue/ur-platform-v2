import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  _clearSiteConnectionsForTests,
  getSiteConnectStatus,
  startGithubConnect,
} from "../server/_core/site-connect-service";
import {
  _clearNotificationChoicesForTests,
  getNotificationChoice,
  saveMemberNotificationChoice,
} from "../server/_core/site-notification-choice-service";
import { STORE_SIGN_IN_ENABLED } from "../lib/social-sign-in";
import { readFileSync } from "fs";

describe("website builder GitHub and host connect", () => {
  const previousId = process.env.GITHUB_OAUTH_CLIENT_ID;
  const previousSecret = process.env.GITHUB_OAUTH_CLIENT_SECRET;

  beforeEach(() => {
    _clearSiteConnectionsForTests();
    delete process.env.GITHUB_OAUTH_CLIENT_ID;
    delete process.env.GITHUB_OAUTH_CLIENT_SECRET;
  });

  afterEach(() => {
    if (previousId === undefined) delete process.env.GITHUB_OAUTH_CLIENT_ID;
    else process.env.GITHUB_OAUTH_CLIENT_ID = previousId;
    if (previousSecret === undefined) delete process.env.GITHUB_OAUTH_CLIENT_SECRET;
    else process.env.GITHUB_OAUTH_CLIENT_SECRET = previousSecret;
  });

  it("says GitHub is not set up when OAuth names are empty", () => {
    const status = getSiteConnectStatus("member-1");
    expect(status.githubConfigured).toBe(false);
    expect(status.githubConnected).toBe(false);
    expect(status.githubMessage).toMatch(/not set up yet/i);
    expect(status.missingEnvNames).toEqual(
      expect.arrayContaining(["GITHUB_OAUTH_CLIENT_ID", "GITHUB_OAUTH_CLIENT_SECRET"]),
    );
    const started = startGithubConnect("member-1");
    expect(started.configured).toBe(false);
    expect(started.url).toBeNull();
    expect(JSON.stringify(status)).not.toMatch(/ghp_|github_pat_|access_token/i);
  });

  it("starts GitHub's own sign-in when OAuth names are set", () => {
    process.env.GITHUB_OAUTH_CLIENT_ID = "iv1.testclientid";
    process.env.GITHUB_OAUTH_CLIENT_SECRET = "test-client-secret-value";
    const started = startGithubConnect("member-2");
    expect(started.configured).toBe(true);
    expect(started.url).toMatch(/^https:\/\/github\.com\/login\/oauth\/authorize/);
    expect(started.url).toContain("client_id=iv1.testclientid");
    expect(started.url).not.toContain("test-client-secret-value");
    expect(getSiteConnectStatus("member-2").githubConnected).toBe(false);
    const fromBuilder = startGithubConnect("member-2", "/ais");
    expect(fromBuilder.url).toContain("state=");
    expect(fromBuilder.url).not.toContain("test-client-secret-value");
  });

  it("keeps store Google Apple Samsung sign-in off", () => {
    expect(STORE_SIGN_IN_ENABLED).toBe(false);
  });

  it("does not put a GitHub token field on the builder panel", () => {
    const panel = readFileSync("components/forge-build-tools-panel.tsx", "utf8");
    expect(panel).toContain("SiteConnectPanel");
    expect(panel).not.toContain("GitHub token");
    expect(panel).not.toContain("ghToken");
    const games = readFileSync("app/games.tsx", "utf8");
    expect(games).toContain("mySites.data ?? []).length");
    expect(games).toContain("SiteConnectPanel");
  });
});

describe("website notification choice", () => {
  beforeEach(() => {
    _clearNotificationChoicesForTests();
  });

  it("remembers yes and no for the signed-in user", () => {
    expect(getNotificationChoice("member-9").choice).toBe("unset");
    expect(saveMemberNotificationChoice({ userId: "member-9", choice: "no" }).choice).toBe("no");
    expect(getNotificationChoice("member-9").choice).toBe("no");
    expect(saveMemberNotificationChoice({ userId: "member-9", choice: "yes" }).choice).toBe("yes");
    expect(getNotificationChoice("member-9").choice).toBe("yes");
    expect(getNotificationChoice("other").choice).toBe("unset");
  });
});
