import { z } from "zod";
import { secureProcedure, router } from "../_core/trpc";
import { sanitizeUserText } from "../_core/input-sanitize";
import { registerSocialUser } from "../_core/social-service";
import {
  clearContactMatchSession,
  getContactMatchSession,
  getGoogleContactsPublicStatus,
  inviteMatchedMembers,
  matchContactEmails,
  startGoogleContactsConnect,
} from "../_core/contacts-import-service";

function socialUser(ctx: { user: { id: string | number; email?: string | null; name?: string | null } }) {
  const userId = String(ctx.user.id);
  registerSocialUser({
    userId,
    email: ctx.user.email ?? "",
    displayName: ctx.user.name ?? "User",
  });
  return userId;
}

export const contactsRouter = router({
  status: secureProcedure("social").query(() => getGoogleContactsPublicStatus()),

  startGoogle: secureProcedure("social").mutation(({ ctx }) => {
    socialUser(ctx);
    return startGoogleContactsConnect(String(ctx.user.id), ctx.user.email ?? "");
  }),

  matches: secureProcedure("social").query(({ ctx }) => {
    socialUser(ctx);
    return getContactMatchSession(String(ctx.user.id));
  }),

  matchPicked: secureProcedure("social")
    .input(
      z.object({
        emails: z.array(z.string().trim().max(254)).max(200),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const userId = socialUser(ctx);
      const emails = input.emails.map((email) => sanitizeUserText(email, 254));
      return matchContactEmails({
        userId,
        fromEmail: ctx.user.email ?? "",
        emails,
        source: "phone",
      });
    }),

  inviteSelected: secureProcedure("social")
    .input(
      z.object({
        memberUserIds: z.array(z.string().trim().min(1).max(80)).min(1).max(50),
      }),
    )
    .mutation(({ ctx, input }) => {
      const userId = socialUser(ctx);
      return inviteMatchedMembers({
        userId,
        fromEmail: ctx.user.email ?? "",
        fromName: ctx.user.name ?? "User",
        memberUserIds: input.memberUserIds,
      });
    }),

  clearMatches: secureProcedure("social").mutation(({ ctx }) => {
    socialUser(ctx);
    clearContactMatchSession(String(ctx.user.id));
    return { cleared: true as const };
  }),
});
