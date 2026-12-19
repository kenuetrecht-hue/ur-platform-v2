/**
 * Each signed-in UR member connects THEIR OWN GitHub and GitHub Pages.
 * Google, Apple, or Samsung UR login cannot sign a person into GitHub.
 * Tokens stay sealed on the server and are never returned to the client.
 */

import { randomBytes } from "crypto";
import { TRPCError } from "@trpc/server";
import { isUnsetOrPlaceholderEnv } from "../../lib/affiliate-link-policy";
import {
  openSiteConnectSecret,
  readSiteConnectState,
  sealSiteConnectSecret,
  signSiteConnectState,
  siteConnectSealReady,
  type SiteConnectReturnTo,
} from "./site-connect-crypto";
import {
  deleteSiteConnection,
  loadSiteConnections,
  saveSiteConnection,
  type StoredSiteConnection,
} from "./site-connect-persistence";

const connections = new Map<string, StoredSiteConnection>();

export function _clearSiteConnectionsForTests(): void {
  connections.clear();
}

export function restoreSiteConnections(rows: StoredSiteConnection[]): void {
  connections.clear();
  for (const row of rows) connections.set(row.userId, row);
}

export async function hydrateSiteConnectionsFromDatabase(): Promise<void> {
  restoreSiteConnections(await loadSiteConnections());
}

function githubClientId(): string {
  const value = process.env.GITHUB_OAUTH_CLIENT_ID?.trim() ?? "";
  return isUnsetOrPlaceholderEnv(value) ? "" : value;
}

function githubClientSecret(): string {
  const value = process.env.GITHUB_OAUTH_CLIENT_SECRET?.trim() ?? "";
  return isUnsetOrPlaceholderEnv(value) ? "" : value;
}

export function isGithubOAuthConfigured(): boolean {
  return Boolean(githubClientId() && githubClientSecret() && siteConnectSealReady());
}

export function siteConnectPublicOrigin(): string {
  if (process.env.NODE_ENV !== "production") {
    return (process.env.SITE_CONNECT_PUBLIC_URL ?? "http://localhost:3000").replace(/\/$/, "");
  }
  return (process.env.APP_URL ?? "https://urplatform.llc").replace(/\/$/, "");
}

export function githubOAuthCallbackUrl(): string {
  return `${siteConnectPublicOrigin()}/api/site-connect/github/callback`;
}

export type SiteConnectStatus = {
  githubConfigured: boolean;
  githubConnected: boolean;
  githubLogin: string | null;
  hostConfigured: boolean;
  hostConnected: boolean;
  hostKind: "none" | "github-pages";
  hostUrl: string | null;
  githubMessage: string;
  hostMessage: string;
  missingEnvNames: string[];
};

function missingGithubEnvNames(): string[] {
  const names: string[] = [];
  if (!githubClientId()) names.push("GITHUB_OAUTH_CLIENT_ID");
  if (!githubClientSecret()) names.push("GITHUB_OAUTH_CLIENT_SECRET");
  if (!siteConnectSealReady()) names.push("SITE_CONNECT_SEAL_KEY");
  return names;
}

export function getSiteConnectStatus(userId: string): SiteConnectStatus {
  const row = connections.get(userId);
  const githubConfigured = isGithubOAuthConfigured();
  const githubConnected = Boolean(row?.githubTokenSealed);
  const hostConnected = row?.hostKind === "github-pages";
  return {
    githubConfigured,
    githubConnected,
    githubLogin: githubConnected ? row?.githubLogin || null : null,
    hostConfigured: githubConfigured,
    hostConnected,
    hostKind: hostConnected ? "github-pages" : "none",
    hostUrl: hostConnected ? row?.hostUrl || null : null,
    githubMessage: githubConfigured
      ? githubConnected
        ? `GitHub is connected as ${row?.githubLogin || "your account"}.`
        : "Connect your own GitHub. GitHub will ask you to sign in there."
      : "GitHub connection is not set up yet.",
    hostMessage: githubConfigured
      ? hostConnected
        ? "GitHub Pages is connected as your host."
        : "Connect GitHub Pages on your own GitHub account. That is the host this builder can talk to."
      : "Host connection is not set up yet.",
    missingEnvNames: githubConfigured ? [] : missingGithubEnvNames(),
  };
}

export function startGithubConnect(
  userId: string,
  returnTo: SiteConnectReturnTo = "/games",
): {
  configured: boolean;
  url: string | null;
  message: string;
  missingEnvNames: string[];
} {
  if (!isGithubOAuthConfigured()) {
    return {
      configured: false,
      url: null,
      message: "GitHub connection is not set up yet.",
      missingEnvNames: missingGithubEnvNames(),
    };
  }
  const state = signSiteConnectState({
    userId,
    nonce: randomBytes(12).toString("hex"),
    exp: Date.now() + 10 * 60 * 1000,
    returnTo,
  });
  const url =
    `https://github.com/login/oauth/authorize?client_id=${encodeURIComponent(githubClientId())}` +
    `&redirect_uri=${encodeURIComponent(githubOAuthCallbackUrl())}` +
    `&scope=${encodeURIComponent("repo read:user")}` +
    `&state=${encodeURIComponent(state)}`;
  return {
    configured: true,
    url,
    message: "GitHub will ask you to sign in and allow this website builder.",
    missingEnvNames: [],
  };
}

async function githubJson(token: string, path: string, init?: RequestInit): Promise<unknown> {
  const res = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "UR-Platform-Site-Connect",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "GitHub did not accept that connection.",
    });
  }
  if (res.status === 204) return {};
  return res.json();
}

export async function finishGithubOAuthCallback(params: {
  code: string;
  state: string;
}): Promise<{ userId: string; githubLogin: string; returnTo: SiteConnectReturnTo }> {
  const parsed = readSiteConnectState(params.state);
  if (!parsed) {
    throw new TRPCError({ code: "FORBIDDEN", message: "That GitHub connect link expired. Start again." });
  }
  if (!isGithubOAuthConfigured()) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "GitHub connection is not set up yet." });
  }
  const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: githubClientId(),
      client_secret: githubClientSecret(),
      code: params.code,
      redirect_uri: githubOAuthCallbackUrl(),
    }),
  });
  const tokenBody = (await tokenRes.json()) as { access_token?: string };
  const token = tokenBody.access_token?.trim() ?? "";
  if (!token) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "GitHub did not finish the sign-in." });
  }
  const me = (await githubJson(token, "/user")) as { login?: string };
  const login = (me.login ?? "").trim().slice(0, 120);
  if (!login) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "GitHub did not return your account name." });
  }
  const previous = connections.get(parsed.userId);
  const row: StoredSiteConnection = {
    userId: parsed.userId,
    githubLogin: login,
    githubTokenSealed: sealSiteConnectSecret(token),
    hostKind: previous?.hostKind ?? "none",
    hostRepo: previous?.hostRepo ?? "",
    hostUrl: previous?.hostUrl ?? "",
    updatedAt: new Date().toISOString(),
  };
  connections.set(parsed.userId, row);
  void saveSiteConnection(row);
  return { userId: parsed.userId, githubLogin: login, returnTo: parsed.returnTo };
}

export function getUserGithubToken(userId: string): string | null {
  const row = connections.get(userId);
  if (!row?.githubTokenSealed) return null;
  try {
    return openSiteConnectSecret(row.githubTokenSealed);
  } catch {
    return null;
  }
}

export function disconnectGithub(userId: string): SiteConnectStatus {
  connections.delete(userId);
  void deleteSiteConnection(userId);
  return getSiteConnectStatus(userId);
}

export function connectGithubPagesHost(userId: string): SiteConnectStatus {
  const row = connections.get(userId);
  if (!row?.githubTokenSealed) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "Connect your own GitHub first. Then connect GitHub Pages.",
    });
  }
  const next: StoredSiteConnection = {
    ...row,
    hostKind: "github-pages",
    updatedAt: new Date().toISOString(),
  };
  connections.set(userId, next);
  void saveSiteConnection(next);
  return getSiteConnectStatus(userId);
}

export function rememberHostPublish(params: {
  userId: string;
  repo: string;
  url: string;
}): void {
  const row = connections.get(params.userId);
  if (!row) return;
  const next: StoredSiteConnection = {
    ...row,
    hostKind: "github-pages",
    hostRepo: params.repo.slice(0, 200),
    hostUrl: params.url.slice(0, 400),
    updatedAt: new Date().toISOString(),
  };
  connections.set(params.userId, next);
  void saveSiteConnection(next);
}

function safeRepoName(raw: string): string {
  const cleaned = raw.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
  return cleaned || "ur-site-draft";
}

export async function publishFilesToUserGithubPages(params: {
  userId: string;
  repoHint: string;
  files: Array<{ path: string; content: string }>;
}): Promise<{ repo: string; url: string }> {
  const token = getUserGithubToken(params.userId);
  const status = getSiteConnectStatus(params.userId);
  if (!token || !status.githubLogin) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "Connect your own GitHub before this site can go on your host.",
    });
  }
  if (status.hostKind !== "github-pages") {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "Connect GitHub Pages on your own account before this site can go public.",
    });
  }
  const owner = status.githubLogin;
  const repo = safeRepoName(params.repoHint);
  const existing = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "User-Agent": "UR-Platform-Site-Connect",
    },
  });
  if (existing.status === 404) {
    await githubJson(token, "/user/repos", {
      method: "POST",
      body: JSON.stringify({ name: repo, private: false, auto_init: true }),
    });
  } else if (!existing.ok) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "GitHub did not open your repository." });
  }

  const files = params.files.filter((file) => file.path && !file.path.includes("..")).slice(0, 40);
  if (files.length === 0) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "That site draft has no files to publish." });
  }

  const ref = (await githubJson(token, `/repos/${owner}/${repo}/git/ref/heads/main`).catch(async () =>
    githubJson(token, `/repos/${owner}/${repo}/git/ref/heads/master`),
  )) as { object?: { sha?: string } };
  const parentSha = ref.object?.sha;
  if (!parentSha) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "GitHub did not return the default branch." });
  }
  const parent = (await githubJson(token, `/repos/${owner}/${repo}/git/commits/${parentSha}`)) as {
    tree?: { sha?: string };
  };
  const blobs = [];
  for (const file of files) {
    const blob = (await githubJson(token, `/repos/${owner}/${repo}/git/blobs`, {
      method: "POST",
      body: JSON.stringify({
        content: Buffer.from(file.content, "utf8").toString("base64"),
        encoding: "base64",
      }),
    })) as { sha?: string };
    if (!blob.sha) continue;
    blobs.push({ path: file.path.replace(/^\/+/, ""), mode: "100644", type: "blob", sha: blob.sha });
  }
  const tree = (await githubJson(token, `/repos/${owner}/${repo}/git/trees`, {
    method: "POST",
    body: JSON.stringify({ base_tree: parent.tree?.sha, tree: blobs }),
  })) as { sha?: string };
  const commit = (await githubJson(token, `/repos/${owner}/${repo}/git/commits`, {
    method: "POST",
    body: JSON.stringify({
      message: "Publish UR website draft",
      tree: tree.sha,
      parents: [parentSha],
    }),
  })) as { sha?: string };
  await githubJson(token, `/repos/${owner}/${repo}/git/refs/heads/main`, {
    method: "PATCH",
    body: JSON.stringify({ sha: commit.sha }),
  }).catch(async () =>
    githubJson(token, `/repos/${owner}/${repo}/git/refs/heads/master`, {
      method: "PATCH",
      body: JSON.stringify({ sha: commit.sha }),
    }),
  );

  await fetch(`https://api.github.com/repos/${owner}/${repo}/pages`, {
    method: "POST",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "User-Agent": "UR-Platform-Site-Connect",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ source: { branch: "main", path: "/" } }),
  }).catch(() => undefined);

  const url = `https://${owner}.github.io/${repo}/`;
  rememberHostPublish({ userId: params.userId, repo: `${owner}/${repo}`, url });
  return { repo: `${owner}/${repo}`, url };
}
