/**
 * People ask for a website. TechBuilder builds a sandbox draft. Owner approves public posting.
 */

import { randomUUID } from "crypto";
import { TRPCError } from "@trpc/server";
import { sanitizeUserText } from "./input-sanitize";
import { assertNoAiTakeoverInMessage } from "./ai-control";
import { createSandboxProject, saveSandboxFile } from "./coder-sandbox-service";
import { FORGE_TEMPLATES } from "./forge-templates";
import { runForgeAgent } from "./forge-agent-service";
import { isGoogleCloudAiConfigured } from "./google-ai";
import {
  loadWebsiteBuildRequests,
  saveWebsiteBuildRequest,
  type StoredWebsiteRequest,
} from "./games-persistence";
import { getSandboxProject } from "./coder-sandbox-service";
import { publishFilesToUserGithubPages } from "./site-connect-service";

const SITE_BRIEF_MAX = 400;
const store = new Map<string, StoredWebsiteRequest>();

export function _clearWebsiteRequestsForTests(): void {
  store.clear();
}

export function restoreWebsiteRequests(rows: StoredWebsiteRequest[]): void {
  store.clear();
  for (const row of rows) store.set(row.id, row);
}

export async function hydrateWebsiteRequestsFromDatabase(): Promise<void> {
  restoreWebsiteRequests(await loadWebsiteBuildRequests());
}

export function listWebsiteRequestsForUser(userId: string): StoredWebsiteRequest[] {
  return [...store.values()]
    .filter((row) => row.userId === userId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function listWebsiteRequestsForOwner(): StoredWebsiteRequest[] {
  return [...store.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function createWebsiteDraftForPerson(params: {
  userId: string;
  isPlatformOwner: boolean;
  brief: string;
}): Promise<StoredWebsiteRequest> {
  const brief = sanitizeUserText(params.brief, SITE_BRIEF_MAX);
  if (brief.length < 12) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Tell TechBuilder a bit more about the site." });
  }
  assertNoAiTakeoverInMessage(brief, params.isPlatformOwner);

  const project = await createSandboxProject({
    userId: params.userId,
    isPlatformOwner: params.isPlatformOwner,
    name: `Site: ${brief.slice(0, 40)}`,
    description: brief,
    framework: "HTML website",
  });

  const template = FORGE_TEMPLATES["static-website"];
  for (const file of template.files) {
    await saveSandboxFile({
      userId: params.userId,
      isPlatformOwner: params.isPlatformOwner,
      projectId: project.id,
      path: file.path,
      content: file.content,
      persistToCloud: true,
    });
  }

  if (isGoogleCloudAiConfigured()) {
    try {
      await runForgeAgent({
        specialist: "coder",
        userId: params.userId,
        isPlatformOwner: params.isPlatformOwner,
        projectId: project.id,
        goal: `Build a small, safe, original website from this request. HTML/CSS/JS only in the sandbox. No malware. Request: ${brief}`,
        autoApply: true,
      });
    } catch {
      // Template draft is still reviewable.
    }
  }

  const row: StoredWebsiteRequest = {
    id: `site-${randomUUID().slice(0, 12)}`,
    userId: params.userId,
    brief,
    projectId: project.id,
    status: "draft",
    createdAt: new Date().toISOString(),
  };
  store.set(row.id, row);
  void saveWebsiteBuildRequest(row);
  return row;
}

export function askOwnerToPublishWebsite(params: {
  userId: string;
  requestId: string;
}): StoredWebsiteRequest {
  const row = store.get(params.requestId);
  if (!row || row.userId !== params.userId) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Site request not found." });
  }
  const next: StoredWebsiteRequest = { ...row, status: "awaiting_owner" };
  store.set(next.id, next);
  void saveWebsiteBuildRequest(next);
  return next;
}

export async function ownerReviewWebsiteRequest(params: {
  requestId: string;
  approve: boolean;
}): Promise<StoredWebsiteRequest> {
  const row = store.get(params.requestId);
  if (!row) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Site request not found." });
  }
  let publicUrl = row.publicUrl ?? null;
  if (params.approve) {
    try {
      const project = await getSandboxProject(row.userId, false, row.projectId);
      const published = await publishFilesToUserGithubPages({
        userId: row.userId,
        repoHint: `ur-site-${row.id}`,
        files: project.files.map((file) => ({ path: file.path, content: file.content })),
      });
      publicUrl = published.url;
    } catch {
      publicUrl = row.publicUrl ?? null;
    }
  }
  const next: StoredWebsiteRequest = {
    ...row,
    status: params.approve ? "owner_approved" : "rejected",
    publicUrl,
  };
  store.set(next.id, next);
  void saveWebsiteBuildRequest(next);
  return next;
}
