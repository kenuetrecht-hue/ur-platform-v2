/**
 * Native store-app contact matching.
 * The phone asks permission only after the person taps the button.
 * Only email addresses leave the phone. Names, phone numbers, and the rest of
 * the address book stay on the device. Friends are not added until chosen, and
 * the other person still has to accept.
 */

export const NATIVE_PHONE_CONTACTS_BUTTON = "Find people from phone contacts";

export const NATIVE_PHONE_CONTACTS_NOTE =
  "Tap Find people from phone contacts. The phone asks permission first. Only emails are used to match UR members. You choose who to invite. They must accept.";

export const NATIVE_PHONE_CONTACTS_DENIED =
  "Contacts were not allowed. You can import Google contacts or type an email.";

export const NATIVE_PHONE_CONTACTS_EMPTY =
  "Those contacts had no email to match. Type an email, or allow contacts that include email.";

export const MAX_NATIVE_CONTACT_EMAILS = 200;
export const MAX_NATIVE_CONTACTS_SCANNED = 2000;

export type NativeContactEmailRow = {
  emails?: Array<{ email?: string | null } | null> | null;
};

export type NativeContactsPermission = "granted" | "denied";

export function emailsFromNativeContacts(
  contacts: NativeContactEmailRow[],
  max = MAX_NATIVE_CONTACT_EMAILS,
): string[] {
  const emails: string[] = [];
  const seen = new Set<string>();
  const limit = Math.max(0, Math.min(max, MAX_NATIVE_CONTACT_EMAILS));
  for (const contact of contacts.slice(0, MAX_NATIVE_CONTACTS_SCANNED)) {
    for (const entry of contact.emails ?? []) {
      const email = (entry?.email ?? "").trim().toLowerCase().slice(0, 254);
      if (!email.includes("@") || seen.has(email)) continue;
      seen.add(email);
      emails.push(email);
      if (emails.length >= limit) return emails;
    }
  }
  return emails;
}

export async function collectNativeContactEmails(deps: {
  requestPermission: () => Promise<NativeContactsPermission>;
  loadContacts: () => Promise<NativeContactEmailRow[]>;
}): Promise<{
  permission: NativeContactsPermission;
  emails: string[];
  truncated: boolean;
}> {
  const permission = await deps.requestPermission();
  if (permission !== "granted") {
    return { permission: "denied", emails: [], truncated: false };
  }
  const contacts = await deps.loadContacts();
  const emails = emailsFromNativeContacts(contacts);
  const scannedEmails = emailsFromNativeContacts(contacts, MAX_NATIVE_CONTACTS_SCANNED);
  return {
    permission: "granted",
    emails,
    truncated: scannedEmails.length > emails.length,
  };
}
