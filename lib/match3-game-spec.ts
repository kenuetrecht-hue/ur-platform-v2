/**
 * Safe match-3 specs only. The model may fill these fields.
 * The site never runs JavaScript, HTML, or other code from a spec.
 * Titles, colors, and short text stay on the UR Platform theme.
 */

import { z } from "zod";
import {
  constrainToUrTileColors,
  ensureUrGameDescription,
  ensureUrGameTitle,
  textLooksLikeOffBrandGame,
  UR_GAME_FALLBACK_DESCRIPTION,
  UR_GAME_FALLBACK_TITLE,
  UR_GAME_TILE_COLORS,
} from "./ur-game-theme";

export const GAME_IDEA_MAX = 400;
export const GAME_TITLE_MAX = 40;
export const GAME_DESCRIPTION_MAX = 220;
export const GAME_SPEC_COLOR_MIN = 4;
export const GAME_SPEC_COLOR_MAX = 6;

const HEX_COLOR = /^#[0-9A-Fa-f]{6}$/;
const TITLE_CHARS = /^[\p{L}\p{N} .,'!?\-]+$/u;

const CODE_OR_MARKUP =
  /<\s*script|javascript\s*:|on\w+\s*=|<\/?[a-z][\s\S]*>|\bfunction\s*\(|\beval\s*\(|\bnew\s+Function|\bimport\s+|\brequire\s*\(|=>\s*\{/i;

export const DEFAULT_TILE_COLORS = UR_GAME_TILE_COLORS;

export type PlayableGameOrigin = "builtin" | "owner" | "member";

export type PlayableGameSpec = {
  id: string;
  title: string;
  description: string;
  tileColors: string[];
  rows: number;
  cols: number;
  moveLimit: number;
  levelCount: number;
  scoreToWin: number;
  origin: PlayableGameOrigin;
  createdAt: string;
};

/** One built-in trial. Id stays stable; the public title is UR Glow. */
export const PULSE_ORBS_SPEC: PlayableGameSpec = {
  id: "pulse-orbs",
  title: UR_GAME_FALLBACK_TITLE,
  description: UR_GAME_FALLBACK_DESCRIPTION,
  tileColors: [...DEFAULT_TILE_COLORS],
  rows: 7,
  cols: 7,
  moveLimit: 22,
  levelCount: 5,
  scoreToWin: 280,
  origin: "builtin",
  createdAt: "2026-12-18T00:00:00.000Z",
};

export const gameSpecDraftSchema = z.object({
  title: z.string().trim().min(2).max(GAME_TITLE_MAX),
  description: z.string().trim().min(8).max(GAME_DESCRIPTION_MAX),
  tileColors: z.array(z.string().trim().regex(HEX_COLOR)).min(GAME_SPEC_COLOR_MIN).max(GAME_SPEC_COLOR_MAX),
  rows: z.number().int().min(6).max(8),
  cols: z.number().int().min(6).max(8),
  moveLimit: z.number().int().min(8).max(40),
  levelCount: z.number().int().min(1).max(8),
  scoreToWin: z.number().int().min(80).max(4000),
});

export type GameSpecDraft = z.infer<typeof gameSpecDraftSchema>;

export function specTextLooksLikeCode(value: string): boolean {
  return CODE_OR_MARKUP.test(value);
}

export function specTextLooksLikeForbiddenBrand(value: string): boolean {
  return textLooksLikeOffBrandGame(value);
}

function stripMarkup(value: string): string {
  return value
    .replace(/<[^>]*>/g, " ")
    .replace(/javascript:/gi, " ")
    .replace(/[{}`]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function sanitizeGameSpecTitle(raw: string): string {
  const cleaned = stripMarkup(raw).slice(0, GAME_TITLE_MAX);
  if (!cleaned || specTextLooksLikeCode(cleaned) || specTextLooksLikeForbiddenBrand(cleaned)) {
    return UR_GAME_FALLBACK_TITLE;
  }
  const letters = TITLE_CHARS.test(cleaned)
    ? cleaned
    : cleaned.replace(/[^\p{L}\p{N} .,'!?\-]/gu, "").trim().slice(0, GAME_TITLE_MAX);
  return ensureUrGameTitle(letters);
}

export function sanitizeGameSpecDescription(raw: string): string {
  const cleaned = stripMarkup(raw).slice(0, GAME_DESCRIPTION_MAX);
  if (!cleaned || specTextLooksLikeCode(cleaned) || specTextLooksLikeForbiddenBrand(cleaned)) {
    return UR_GAME_FALLBACK_DESCRIPTION;
  }
  return ensureUrGameDescription(cleaned);
}

function sanitizeColors(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : [];
  const colors = list
    .filter((item): item is string => typeof item === "string" && HEX_COLOR.test(item.trim()))
    .map((item) => item.trim().toUpperCase());
  return constrainToUrTileColors(colors);
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function playableSpecHasNoCode(spec: PlayableGameSpec): boolean {
  const blob = `${spec.title} ${spec.description} ${spec.id} ${spec.tileColors.join(" ")}`;
  return !specTextLooksLikeCode(blob) && !spec.tileColors.some((color) => !HEX_COLOR.test(color));
}

export function sanitizePlayableGameSpec(
  raw: unknown,
  params: { id: string; origin: PlayableGameOrigin; createdAt?: string },
): PlayableGameSpec {
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const spec: PlayableGameSpec = {
    id: params.id.slice(0, 64),
    title: sanitizeGameSpecTitle(typeof source.title === "string" ? source.title : UR_GAME_FALLBACK_TITLE),
    description: sanitizeGameSpecDescription(
      typeof source.description === "string" ? source.description : UR_GAME_FALLBACK_DESCRIPTION,
    ),
    tileColors: sanitizeColors(source.tileColors),
    rows: clampInt(source.rows, 6, 8, 7),
    cols: clampInt(source.cols, 6, 8, 7),
    moveLimit: clampInt(source.moveLimit, 8, 40, 22),
    levelCount: clampInt(source.levelCount, 1, 8, 5),
    scoreToWin: clampInt(source.scoreToWin, 80, 4000, 280),
    origin: params.origin,
    createdAt: params.createdAt ?? new Date().toISOString(),
  };
  if (!playableSpecHasNoCode(spec)) {
    return { ...PULSE_ORBS_SPEC, id: params.id.slice(0, 64), origin: params.origin, createdAt: spec.createdAt };
  }
  return spec;
}

export function parseModelGameSpecJson(raw: string): Record<string, unknown> {
  const trimmed = stripMarkup(raw).length ? raw.trim() : "";
  if (specTextLooksLikeCode(trimmed) && !trimmed.includes("{")) {
    return {};
  }
  const fenced = trimmed.match(/\{[\s\S]*\}/);
  const jsonText = fenced ? fenced[0] : trimmed;
  try {
    const parsed = JSON.parse(jsonText) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const record = parsed as Record<string, unknown>;
    const unsafe = Object.values(record)
      .filter((value): value is string => typeof value === "string")
      .some((value) => specTextLooksLikeCode(value) && /function|eval|script|javascript/i.test(value));
    if (unsafe) return {};
    return record;
  } catch {
    return {};
  }
}

export function publicCatalogSpecView(spec: PlayableGameSpec): Omit<PlayableGameSpec, never> {
  return { ...spec, tileColors: [...spec.tileColors] };
}
