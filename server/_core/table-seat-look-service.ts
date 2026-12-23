/**
 * Seat pictures and table avatars. A person may change only their own look.
 * Only the platform owner may generate or rotate the paid shop set.
 */

import { TRPCError } from "@trpc/server";
import {
  defaultSeatLook,
  isFreeTableAvatarId,
  isTableSeatPhotoUrl,
  TABLE_AVATAR_PROMPTS,
  TABLE_AVATAR_SHOP_SIZE,
  type ShopTableAvatar,
  type TableSeatLook,
} from "../../lib/table-games/avatars";
import { generateImage } from "./imageGeneration";
import {
  loadMemberTableAvatars,
  loadMemberTableSeatLooks,
  loadTableAvatarShop,
  saveMemberTableAvatar,
  saveMemberTableSeatLook,
  saveTableAvatarShop,
} from "./games-persistence";

type OwnedAvatar = {
  userId: string;
  avatarId: string;
  name: string;
  imageUrl: string;
  boughtAt: string;
};

const looks = new Map<string, TableSeatLook>();
const owned = new Map<string, OwnedAvatar[]>();
let shop: ShopTableAvatar[] = [];

function keyOf(userId: string): string {
  return userId.slice(0, 128);
}

export function _clearTableSeatLooksForTests(): void {
  looks.clear();
  owned.clear();
  shop = [];
}

export function restoreTableSeatLooks(
  lookRows: Array<{
    userId: string;
    kind: string;
    photoUrl: string | null;
    avatarId: string | null;
    chosen?: number | boolean;
    updatedAt: string;
  }>,
  shopJson: string | null,
  ownedRows: Array<{ userId: string; avatarId: string; name: string; imageUrl: string; boughtAt: string }>,
): void {
  looks.clear();
  owned.clear();
  shop = [];
  for (const row of lookRows) {
    if (row.kind !== "photo" && row.kind !== "free" && row.kind !== "shop") continue;
    looks.set(keyOf(row.userId), {
      userId: keyOf(row.userId),
      kind: row.kind,
      photoUrl: row.photoUrl,
      avatarId: row.avatarId,
      chosen: row.chosen === undefined ? true : Boolean(row.chosen),
      updatedAt: row.updatedAt,
    });
  }
  if (shopJson) {
    try {
      const parsed = JSON.parse(shopJson) as ShopTableAvatar[];
      if (Array.isArray(parsed)) shop = parsed.filter((row) => row?.id && row.imageUrl);
    } catch {
      shop = [];
    }
  }
  for (const row of ownedRows) {
    const list = owned.get(keyOf(row.userId)) ?? [];
    list.push({ ...row, userId: keyOf(row.userId) });
    owned.set(keyOf(row.userId), list);
  }
}

export async function hydrateTableSeatLooksFromDatabase(): Promise<void> {
  const shopRow = await loadTableAvatarShop();
  restoreTableSeatLooks(await loadMemberTableSeatLooks(), shopRow?.payloadJson ?? null, await loadMemberTableAvatars());
}

function persistLook(look: TableSeatLook): void {
  void saveMemberTableSeatLook(look);
}

function persistShop(): void {
  void saveTableAvatarShop({
    id: "current",
    payloadJson: JSON.stringify(shop),
    updatedAt: new Date().toISOString(),
  });
}

export function getSeatLook(userId: string): TableSeatLook {
  return looks.get(keyOf(userId)) ?? defaultSeatLook(keyOf(userId));
}

export function listShopAvatars(): ShopTableAvatar[] {
  return shop.map((row) => ({ ...row }));
}

export function listOwnedAvatars(userId: string): OwnedAvatar[] {
  return (owned.get(keyOf(userId)) ?? []).map((row) => ({ ...row }));
}

export function saveOwnSeatLook(
  userId: string,
  input: { kind: "photo" | "free" | "shop"; photoUrl?: string | null; avatarId?: string | null },
): TableSeatLook {
  const id = keyOf(userId);
  if (input.kind === "photo") {
    const photoUrl = input.photoUrl?.trim() ?? "";
    if (!isTableSeatPhotoUrl(photoUrl)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Upload the picture on UR first, then use it at the table." });
    }
    const look: TableSeatLook = {
      userId: id,
      kind: "photo",
      photoUrl,
      avatarId: null,
      chosen: true,
      updatedAt: new Date().toISOString(),
    };
    looks.set(id, look);
    persistLook(look);
    return look;
  }
  if (input.kind === "free") {
    const avatarId = input.avatarId?.trim() ?? "";
    if (!isFreeTableAvatarId(avatarId)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "That free avatar is not on this table." });
    }
    const look: TableSeatLook = {
      userId: id,
      kind: "free",
      photoUrl: getSeatLook(id).photoUrl,
      avatarId,
      chosen: true,
      updatedAt: new Date().toISOString(),
    };
    looks.set(id, look);
    persistLook(look);
    return look;
  }
  const avatarId = input.avatarId?.trim() ?? "";
  const bought = (owned.get(id) ?? []).find((row) => row.avatarId === avatarId);
  if (!bought) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Buy that avatar before you wear it." });
  }
  const look: TableSeatLook = {
    userId: id,
    kind: "shop",
    photoUrl: getSeatLook(id).photoUrl,
    avatarId,
    chosen: true,
    updatedAt: new Date().toISOString(),
  };
  looks.set(id, look);
  persistLook(look);
  return look;
}

export function grantBoughtTableAvatar(userId: string, avatarId: string): OwnedAvatar {
  const id = keyOf(userId);
  const listed = shop.find((row) => row.id === avatarId);
  const already = (owned.get(id) ?? []).find((row) => row.avatarId === avatarId);
  if (already) return already;
  if (!listed) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "That shop avatar is not for sale now." });
  }
  const row: OwnedAvatar = {
    userId: id,
    avatarId: listed.id,
    name: listed.name,
    imageUrl: listed.imageUrl,
    boughtAt: new Date().toISOString(),
  };
  owned.set(id, [...(owned.get(id) ?? []), row]);
  void saveMemberTableAvatar(row);
  return row;
}

export function shopAvatarForWear(userId: string, avatarId: string): { imageUrl: string; name: string } | null {
  const bought = (owned.get(keyOf(userId)) ?? []).find((row) => row.avatarId === avatarId);
  if (bought) return { imageUrl: bought.imageUrl, name: bought.name };
  const listed = shop.find((row) => row.id === avatarId);
  return listed ? { imageUrl: listed.imageUrl, name: listed.name } : null;
}

export async function generateShopAvatarsForOwner(): Promise<ShopTableAvatar[]> {
  const next: ShopTableAvatar[] = [];
  const stamp = Date.now().toString(36);
  for (let index = 0; index < TABLE_AVATAR_SHOP_SIZE; index += 1) {
    const prompt = TABLE_AVATAR_PROMPTS[index] ?? TABLE_AVATAR_PROMPTS[0]!;
    const drawn = await generateImage({ prompt, aspectRatio: "1:1" });
    if (!drawn.url) {
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "The avatar picture did not save. Try again." });
    }
    next.push({
      id: `shop-${stamp}-${index + 1}`,
      name: `UR table look ${index + 1}`,
      imageUrl: drawn.url,
      prompt,
      createdAt: new Date().toISOString(),
    });
  }
  shop = next;
  persistShop();
  return listShopAvatars();
}

export function seatLookView(userId: string | null): {
  kind: "photo" | "free" | "shop" | "computer";
  photoUrl: string | null;
  avatarId: string | null;
  imageUrl: string | null;
  mark: string;
} {
  if (!userId) {
    return { kind: "computer", photoUrl: null, avatarId: "computer", imageUrl: null, mark: "PC" };
  }
  const look = getSeatLook(userId);
  if (look.kind === "photo" && look.photoUrl) {
    return { kind: "photo", photoUrl: look.photoUrl, avatarId: null, imageUrl: look.photoUrl, mark: "You" };
  }
  if (look.kind === "shop" && look.avatarId) {
    const worn = shopAvatarForWear(userId, look.avatarId);
    if (worn) {
      return { kind: "shop", photoUrl: look.photoUrl, avatarId: look.avatarId, imageUrl: worn.imageUrl, mark: "UR" };
    }
  }
  const freeId = look.avatarId && isFreeTableAvatarId(look.avatarId) ? look.avatarId : "ur-gold";
  const mark = freeId === "ur-star" ? "★" : freeId === "ur-card" ? "♣" : "UR";
  return { kind: "free", photoUrl: look.photoUrl, avatarId: freeId, imageUrl: look.photoUrl, mark };
}
