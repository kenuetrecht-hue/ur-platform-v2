import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { ownerProcedure, router, securePublicProcedure } from "../_core/trpc";
import { getUserByEmail } from "../db";
import {
  fileMemberSafetyReport,
  isMemberHeld,
  listTurnoverLedgerForOwner,
  recordSafetyIntercept,
  type SafetyChannel,
} from "../_core/member-safety-report";
import {
  blockedContentReason,
  CHILD_SAFETY_MESSAGE,
  linkShowsNudity,
  NUDITY_BLOCK_MESSAGE,
  textShowsNudity,
} from "../../lib/nudity-policy";

export function requestUserAgent(headers: { [key: string]: string | string[] | undefined }): string {
  const header = headers["user-agent"];
  return Array.isArray(header) ? header[0] ?? "" : header ?? "";
}

export function assertNoNudity(parts: Array<string | null | undefined>): void {
  for (const part of parts) {
    const text = part ?? "";
    if (!text) continue;
    if (textShowsNudity(text) || linkShowsNudity(text) || blockedContentReason([text])) {
      throw new TRPCError({ code: "BAD_REQUEST", message: NUDITY_BLOCK_MESSAGE });
    }
  }
}

/** Stop the content, hold the sender, and keep both accounts. The words are not stored. */
export async function refuseNudityContent(params: {
  parts: Array<string | null | undefined>;
  channel: SafetyChannel;
  senderUserId: string;
  senderEmail: string | null;
  senderName: string | null;
  senderIp: string;
  userAgent: string;
  senderIsOwner: boolean;
  receiverUserId?: string | null;
  receiverEmail?: string | null;
  lookupReceiver?: () => Promise<
    { id: string; email: string | null; name: string | null } | undefined
  >;
}): Promise<void> {
  const reason = blockedContentReason(params.parts);
  if (!reason) return;
  await recordSafetyIntercept({
    reason,
    channel: params.channel,
    senderUserId: params.senderUserId,
    senderEmail: params.senderEmail,
    senderName: params.senderName,
    senderIp: params.senderIp,
    userAgent: params.userAgent,
    senderIsOwner: params.senderIsOwner,
    receiverUserId: params.receiverUserId,
    receiverEmail: params.receiverEmail,
    lookupReceiver: params.lookupReceiver,
  });
  throw new TRPCError({
    code: "BAD_REQUEST",
    message: reason === "child" ? CHILD_SAFETY_MESSAGE : NUDITY_BLOCK_MESSAGE,
  });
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
      const userAgent = requestUserAgent(ctx.req.headers);
      return fileMemberSafetyReport({
        reason: input.reason,
        who: input.who,
        note: input.note ?? "",
        page: input.page ?? "",
        reporterUserId: ctx.user ? String(ctx.user.id) : null,
        reporterEmail: ctx.user?.email ?? null,
        reporterName: ctx.user?.name ?? null,
        reporterIp: ctx.ip,
        userAgent,
        lookupEmail: async (email) => {
          const user = await getUserByEmail(email);
          if (!user) return undefined;
          return { id: user.id, email: user.email, name: user.name };
        },
      });
    }),

  turnoverLedger: ownerProcedure.query(() => listTurnoverLedgerForOwner()),
});
