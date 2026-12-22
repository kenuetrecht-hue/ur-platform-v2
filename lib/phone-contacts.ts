/**
 * Phone-browser contact picking. A desktop browser cannot read the phone address book.
 * The Contact Picker API is what some phone browsers offer.
 */

export type PickedPhoneContact = {
  name?: string[];
  email?: string[];
};

export type PhoneContactsNavigator = {
  contacts?: {
    select?: (
      properties: string[],
      options?: { multiple?: boolean },
    ) => Promise<PickedPhoneContact[]>;
  };
};

export function phoneContactsPickerAvailable(
  nav: PhoneContactsNavigator | undefined | null,
): boolean {
  return Boolean(nav?.contacts && typeof nav.contacts.select === "function");
}

export function emailsFromPickedContacts(contacts: PickedPhoneContact[]): string[] {
  const emails: string[] = [];
  const seen = new Set<string>();
  for (const contact of contacts.slice(0, 200)) {
    for (const raw of contact.email ?? []) {
      const email = raw.trim().toLowerCase().slice(0, 254);
      if (!email.includes("@") || seen.has(email)) continue;
      seen.add(email);
      emails.push(email);
    }
  }
  return emails;
}

export const PHONE_CONTACTS_UNAVAILABLE_NOTE =
  "This browser cannot read the phone address book. A computer browser cannot sync the phone either. Use Import Google contacts, or type an email.";

export const PHONE_APP_CONTACTS_NOTE =
  "Tap Find people from phone contacts. The phone asks permission first. Only emails are used to match UR members. You choose who to invite. They must accept.";
