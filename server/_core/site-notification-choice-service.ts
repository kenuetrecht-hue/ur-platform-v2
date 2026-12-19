/**
 * Website notification yes/no, tied to the signed-in user.
 * A reload or restart must keep the same answer.
 */

import {
  loadNotificationChoices,
  saveNotificationChoice,
  type StoredNotificationChoice,
} from "./site-connect-persistence";

const choices = new Map<string, StoredNotificationChoice>();

export function _clearNotificationChoicesForTests(): void {
  choices.clear();
}

export function restoreNotificationChoices(rows: StoredNotificationChoice[]): void {
  choices.clear();
  for (const row of rows) choices.set(row.userId, row);
}

export async function hydrateNotificationChoicesFromDatabase(): Promise<void> {
  restoreNotificationChoices(await loadNotificationChoices());
}

export function getNotificationChoice(userId: string): {
  choice: "yes" | "no" | "unset";
  updatedAt: string | null;
} {
  const row = choices.get(userId);
  if (!row) return { choice: "unset", updatedAt: null };
  return { choice: row.choice, updatedAt: row.updatedAt };
}

export function saveMemberNotificationChoice(params: {
  userId: string;
  choice: "yes" | "no";
}): { choice: "yes" | "no"; updatedAt: string } {
  const row: StoredNotificationChoice = {
    userId: params.userId,
    choice: params.choice,
    updatedAt: new Date().toISOString(),
  };
  choices.set(params.userId, row);
  void saveNotificationChoice(row);
  return { choice: row.choice, updatedAt: row.updatedAt };
}
