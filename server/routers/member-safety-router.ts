import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, securePublicProcedure } from "../_core/trpc";
import { getUserByEmail } from "../db";
import { fileMemberSafetyReport, isMemberHeld } from "../_core/member-safety-report";
import { linkShowsNudity, NUDITY_BLOCK_MESSAGE, textShowsNudity } from "../../lib/nudity-policy";

export function assertNoNudity(parts: Array<string | null | undefined>): void {
  for (const part of parts) {
    const text = part ?? "";
    if (!text) continue;
    if (textShowsNudity(text) || linkShowsNudity(text)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: NUDITY_BLOCK_MESSAGE });
    }
  }
}

export function assertMemberCanPublish(userId: string): void {
  if (isMemberHeld(userId)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "This account is stopped while we review a safety report.",
    });
  }
}

export const memberSafetyRouter = router({
  reportUser: securePublicProcedure("safety")
    .input(
      z.object({
        who: z.string().trim().min(2).max(200),
        reason: z.enum(["nudity", "child", "other"]),
        note: z.string().trim().max(500).optional(),
        page: z.string().trim().max(200).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const header = ctx.req.headers["user-agent"];
      const userAgent = Array.isArray(header) ? header[0] ?? "" : header ?? "";
      return fileMemberSafetyReport({
        reason: input.reason,
        who: input.who,
        note: input.note ?? "",
        page: input.page ?? "",
        reporterUserId: ctx.user ? String(ctx.user.id) : null,
        reporterEmail: ctx.user?.email ?? null,
        reporterIp: ctx.ip,
        userAgent,
        lookupEmail: async (email) => {
          const user = await getUserByEmail(email);
          if (!user) return undefined;
          return { id: user.id, email: user.email, name: user.name };
        },
      });
    }),
});
