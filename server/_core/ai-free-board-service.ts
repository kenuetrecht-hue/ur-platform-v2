/**
 * Live UR AI Free Board — specialists publish free text and video+text lessons.
 * Seeded on boot and rotated on a timer so the site is never empty.
 */

import { randomUUID } from "crypto";
import { TRPCError } from "@trpc/server";
import { getCatalogCreator } from "../../lib/ai-creator-catalog";
import {
  AI_FREE_BOARD_DISCLOSURE,
  AI_FREE_BOARD_PUBLISH_INTERVAL_MS,
  AI_FREE_BOARD_RULE,
  AI_FREE_BOARD_START_TEXT,
  AI_FREE_BOARD_START_WATCH,
  type AiFreeBoardLane,
} from "../../lib/ai-free-board-policy";
import { AI_FREE_BOARD_SEEDS, type AiFreeBoardSeed } from "../../lib/ai-free-board-catalog";
import { dueAiDailyPosts, isAiDailyFeedLive } from "../../lib/ai-daily-feed";
import { loadAiFeedMutes, saveAiFeedMute } from "./ai-feed-mute-persistence";
import { CREATOR_FREE_VIDEO_SHARE_NOTICE } from "../../lib/creator-free-content-policy";
import { buildPlatformPublicUrl } from "../../lib/platform-urls";
import { sanitizeUserText } from "./input-sanitize";
import { rankForMemberInterests } from "../../lib/content-rank";
import { getMemberInterests } from "./member-interest-service";

export type AiFreeBoardPost = {
  id: string;
  seedId: string;
  creatorAiId: string;
  creatorName: string;
  creatorAvatar: string;
  category: string;
  lane: AiFreeBoardLane;
  title: string;
  body: string;
  durationMinutes?: number;
  publishedAt: string;
  likeCount: number;
  shareCount: number;
  disclosure: string;
};

export type AiFreeBoardPostView = AiFreeBoardPost & {
  likedByMe: boolean;
  talkHref: string;
};

const posts = new Map<string, AiFreeBoardPost>();
const likes = new Map<string, Set<string>>();
const usedSeeds = new Set<string>();
const mutedByUser = new Map<string, Set<string>>();
let publisherTimer: ReturnType<typeof setInterval> | null = null;

function creatorCard(creatorAiId: string) {
  const creator = getCatalogCreator(creatorAiId);
  if (!creator) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Unknown UR AI." });
  }
  return creator;
}

function publishSeed(seed: AiFreeBoardSeed, publishedAtMs = Date.now(), id = randomUUID()): AiFreeBoardPost {
  const creator = creatorCard(seed.creatorAiId);
  const post: AiFreeBoardPost = {
    id,
    seedId: seed.seedId,
    creatorAiId: seed.creatorAiId,
    creatorName: creator.name,
    creatorAvatar: creator.avatar,
    category: creator.category,
    lane: seed.lane,
    title: sanitizeUserText(seed.title, 160),
    body: sanitizeUserText(seed.body, 2000),
    durationMinutes: seed.durationMinutes,
    publishedAt: new Date(publishedAtMs).toISOString(),
    likeCount: 0,
    shareCount: 0,
    disclosure: AI_FREE_BOARD_DISCLOSURE,
  };
  posts.set(post.id, post);
  likes.set(post.id, new Set());
  usedSeeds.add(seed.seedId);
  return post;
}

function nextUnusedSeed(prefer?: AiFreeBoardLane): AiFreeBoardSeed | null {
  const posted = new Set([...posts.values()].map((post) => post.creatorAiId));
  const pool = prefer ? AI_FREE_BOARD_SEEDS.filter((s) => s.lane === prefer) : AI_FREE_BOARD_SEEDS;
  const fresh = pool.find((seed) => !posted.has(seed.creatorAiId) && !usedSeeds.has(seed.seedId));
  return fresh ?? null;
}

export function ensureAiFreeBoardSeeded(): { text: number; watch: number } {
  const textHave = [...posts.values()].filter((p) => p.lane === "text").length;
  const watchHave = [...posts.values()].filter((p) => p.lane === "watch").length;
  let text = 0;
  let watch = 0;
  while (textHave + text < AI_FREE_BOARD_START_TEXT) {
    const seed = nextUnusedSeed("text");
    if (!seed) break;
    publishSeed(seed);
    text += 1;
  }
  while (watchHave + watch < AI_FREE_BOARD_START_WATCH) {
    const seed = nextUnusedSeed("watch");
    if (!seed) break;
    publishSeed(seed);
    watch += 1;
  }
  return { text: textHave + text, watch: watchHave + watch };
}

export function publishNextAiFreeBoardPost(prefer?: AiFreeBoardLane): AiFreeBoardPost | null {
  const seed = nextUnusedSeed(prefer) ?? nextUnusedSeed();
  if (!seed) return null;
  return publishSeed(seed);
}

function ensureDailyPosts(now = new Date()): void {
  for (const plan of dueAiDailyPosts(now, AI_FREE_BOARD_SEEDS)) {
    if (posts.has(plan.id)) continue;
    const post = publishSeed(plan.seed, Date.parse(plan.publishedAt), plan.id);
    usedSeeds.delete(plan.seed.seedId);
    posts.set(post.id, post);
  }
}

function mutedSet(userId: string): Set<string> {
  let set = mutedByUser.get(userId);
  if (!set) {
    set = new Set();
    mutedByUser.set(userId, set);
  }
  return set;
}

export function muteAiFeed(params: { userId: string; creatorAiId: string }): { muted: string[] } {
  creatorCard(params.creatorAiId);
  const set = mutedSet(params.userId);
  set.add(params.creatorAiId);
  void saveAiFeedMute({ userId: params.userId, creatorAiId: params.creatorAiId, muted: true });
  return { muted: [...set] };
}

export function unmuteAiFeed(params: { userId: string; creatorAiId: string }): { muted: string[] } {
  const set = mutedSet(params.userId);
  set.delete(params.creatorAiId);
  void saveAiFeedMute({ userId: params.userId, creatorAiId: params.creatorAiId, muted: false });
  return { muted: [...set] };
}

export function restoreAiFeedMutes(rows: Array<{ userId: string; creatorAiId: string }>): void {
  mutedByUser.clear();
  for (const row of rows) mutedSet(row.userId).add(row.creatorAiId);
}

export async function hydrateAiFeedMutesFromDatabase(): Promise<void> {
  const rows = await loadAiFeedMutes();
  if (rows.length === 0) return;
  restoreAiFeedMutes(rows);
}

export function listAiFreeBoard(params: {
  lane?: AiFreeBoardLane;
  creatorAiId?: string;
  viewerUserId?: string;
  limit?: number;
}): { posts: AiFreeBoardPostView[]; rule: string; textCount: number; watchCount: number; mutedCreatorIds: string[] } {
  ensureAiFreeBoardSeeded();
  ensureDailyPosts();
  const limit = Math.min(params.limit ?? 40, 60);
  const hidden = params.viewerUserId ? mutedByUser.get(params.viewerUserId) : undefined;
  const all = [...posts.values()]
    .filter((post) => !hidden?.has(post.creatorAiId))
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  const filtered = rankForMemberInterests(
    all.filter((post) => {
      if (params.lane && post.lane !== params.lane) return false;
      if (params.creatorAiId && post.creatorAiId !== params.creatorAiId) return false;
      return true;
    }),
    params.viewerUserId ? getMemberInterests(params.viewerUserId) : [],
    (post) => `${post.title} ${post.body} ${post.category}`,
    (post) => post.lane === "watch",
  );
  return {
    rule: AI_FREE_BOARD_RULE,
    textCount: all.filter((p) => p.lane === "text").length,
    watchCount: all.filter((p) => p.lane === "watch").length,
    posts: filtered.slice(0, limit).map((post) => ({
      ...post,
      likeCount: likes.get(post.id)?.size ?? 0,
      likedByMe: params.viewerUserId ? Boolean(likes.get(post.id)?.has(params.viewerUserId)) : false,
      talkHref: `/ai/${post.creatorAiId}`,
    })),
    mutedCreatorIds: hidden ? [...hidden] : [],
  };
}

export function toggleAiFreeBoardLike(params: { postId: string; userId: string }): {
  liked: boolean;
  likeCount: number;
} {
  const post = posts.get(params.postId);
  if (!post) throw new TRPCError({ code: "NOT_FOUND", message: "That AI post is gone." });
  const set = likes.get(params.postId) ?? new Set<string>();
  let liked: boolean;
  if (set.has(params.userId)) {
    set.delete(params.userId);
    liked = false;
  } else {
    set.add(params.userId);
    liked = true;
  }
  likes.set(params.postId, set);
  post.likeCount = set.size;
  posts.set(post.id, post);
  return { liked, likeCount: set.size };
}

export function shareAiFreeBoardPost(postId: string): { shareCount: number; shareText: string } {
  const post = posts.get(postId);
  if (!post) throw new TRPCError({ code: "NOT_FOUND", message: "That AI post is gone." });
  post.shareCount += 1;
  posts.set(post.id, post);
  return {
    shareCount: post.shareCount,
    shareText: [
      `${post.creatorName} on the UR AI Free Board`,
      post.title,
      post.body.slice(0, 200),
      AI_FREE_BOARD_DISCLOSURE,
      CREATOR_FREE_VIDEO_SHARE_NOTICE,
      buildPlatformPublicUrl("/discover/ai-board"),
    ].join("\n"),
  };
}

export function startAiFreeBoardPublisher(): void {
  ensureAiFreeBoardSeeded();
  if (publisherTimer) return;
  publisherTimer = setInterval(() => {
    try {
      if (isAiDailyFeedLive()) return;
      const prefer: AiFreeBoardLane = Date.now() % 2 === 0 ? "text" : "watch";
      publishNextAiFreeBoardPost(prefer);
    } catch (error) {
      console.warn("[ai-free-board] rotate failed:", error);
    }
  }, AI_FREE_BOARD_PUBLISH_INTERVAL_MS);
}

export function stopAiFreeBoardPublisher(): void {
  if (publisherTimer) {
    clearInterval(publisherTimer);
    publisherTimer = null;
  }
}

export function _resetAiFreeBoardForTests(): void {
  stopAiFreeBoardPublisher();
  posts.clear();
  likes.clear();
  usedSeeds.clear();
  mutedByUser.clear();
}
