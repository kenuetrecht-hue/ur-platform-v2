/**
 * Table-seat looks. Free photo and free UR marks stay free.
 * Paid shop avatars reuse the existing $1 website pack. Never $5.00.
 */

import { GAME_EXTRA_MOVES_CENTS } from "../games-pricing";

export const TABLE_SEAT_PHOTO_MAX_BYTES = 4 * 1024 * 1024;

export const TABLE_AVATAR_PRICE_CENTS = GAME_EXTRA_MOVES_CENTS;

export const TABLE_AVATAR_SHOP_SIZE = 4;

export type FreeTableAvatarId = "ur-gold" | "ur-indigo" | "ur-star" | "ur-card";

export type TableSeatLookKind = "photo" | "free" | "shop";

export type TableSeatLook = {
  userId: string;
  kind: TableSeatLookKind;
  photoUrl: string | null;
  avatarId: string | null;
  chosen: boolean;
  updatedAt: string;
};

export type ShopTableAvatar = {
  id: string;
  name: string;
  imageUrl: string;
  prompt: string;
  createdAt: string;
};

export const FREE_TABLE_AVATARS: Array<{ id: FreeTableAvatarId; name: string; mark: string }> = [
  { id: "ur-gold", name: "Gold UR", mark: "UR" },
  { id: "ur-indigo", name: "Indigo UR", mark: "UR" },
  { id: "ur-star", name: "UR star", mark: "★" },
  { id: "ur-card", name: "UR card", mark: "♣" },
];

export const TABLE_AVATAR_PROMPTS = [
  "Original UR Platform table avatar, friendly portrait, gold and indigo clothing, simple painted look, plain indigo background, no text, no celebrity, no copyrighted character",
  "Original UR Platform table avatar, warm smile, indigo jacket with gold trim, simple painted look, plain gold-cream background, no text, no celebrity, no copyrighted character",
  "Original UR Platform table avatar, calm expression, gold scarf and indigo shirt, simple painted look, plain indigo background, no text, no celebrity, no copyrighted character",
  "Original UR Platform table avatar, kind eyes, indigo cap with a small gold star, simple painted look, plain cream background, no text, no celebrity, no copyrighted character",
] as const;

export function isFreeTableAvatarId(value: string): value is FreeTableAvatarId {
  return FREE_TABLE_AVATARS.some((row) => row.id === value);
}

export function tableAvatarPriceLabel(): string {
  return `$${(TABLE_AVATAR_PRICE_CENTS / 100).toFixed(2)}`;
}

export function defaultSeatLook(userId: string): TableSeatLook {
  return {
    userId,
    kind: "free",
    photoUrl: null,
    avatarId: "ur-gold",
    chosen: false,
    updatedAt: new Date().toISOString(),
  };
}

export function hasChosenSeatLook(look: TableSeatLook | null | undefined): boolean {
  return Boolean(look?.chosen);
}

export function isTableSeatPhotoUrl(url: string): boolean {
  const trimmed = url.trim();
  if (/^\/api\/member-feed-media\/[a-f0-9]{32}$/.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    return /^\/api\/member-feed-media\/[a-f0-9]{32}$/.test(parsed.pathname);
  } catch {
    return false;
  }
}
