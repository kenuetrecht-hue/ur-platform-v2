/** The platform owner's account id, once we have seen it. Used so follows and blocks can recognize him. */

let ownerUserId: string | null = null;

export function notePlatformOwnerUserId(userId: string): void {
  const id = userId.trim();
  if (id) ownerUserId = id;
}

export function clearPlatformOwnerUserId(): void {
  ownerUserId = null;
}

export function isNotedPlatformOwner(userId: string): boolean {
  return ownerUserId != null && ownerUserId === userId;
}
