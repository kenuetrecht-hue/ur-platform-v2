/**
 * Device contact read for the iPhone and Android store apps.
 * Runs only after the person taps Find people from phone contacts.
 * Asks the OS permission prompt, then returns email rows only.
 */

import { Platform } from "react-native";
import {
  MAX_NATIVE_CONTACTS_SCANNED,
  type NativeContactEmailRow,
  type NativeContactsPermission,
} from "@/lib/native-phone-contacts";

export async function requestNativeContactsPermission(): Promise<NativeContactsPermission> {
  if (Platform.OS === "web") return "denied";
  const Contacts = await import("expo-contacts");
  const result = await Contacts.requestPermissionsAsync();
  return result.status === "granted" ? "granted" : "denied";
}

export async function loadNativeContactsFromDevice(): Promise<NativeContactEmailRow[]> {
  if (Platform.OS === "web") return [];
  const Contacts = await import("expo-contacts");
  const rows: NativeContactEmailRow[] = [];
  let pageOffset = 0;
  const pageSize = 200;

  while (rows.length < MAX_NATIVE_CONTACTS_SCANNED) {
    const page = await Contacts.getContactsAsync({
      fields: [Contacts.Fields.Emails],
      pageSize,
      pageOffset,
    });
    for (const contact of page.data) {
      rows.push({
        emails: (contact.emails ?? []).map((entry) => ({ email: entry.email ?? null })),
      });
      if (rows.length >= MAX_NATIVE_CONTACTS_SCANNED) break;
    }
    if (!page.hasNextPage || page.data.length === 0) break;
    pageOffset += page.data.length;
  }

  return rows;
}
