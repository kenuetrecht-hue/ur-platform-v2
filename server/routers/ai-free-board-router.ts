import { z } from "zod";
import { ownerProcedure, router, secureProcedure, securePublicProcedure } from "../_core/trpc";
import { assertUserIsAgeVerified } from "../_core/age-kyc-service";
import {
  ensureAiFreeBoardSeeded,
  listAiFreeBoard,
  muteAiFeed,
  publishNextAiFreeBoardPost,
  shareAiFreeBoardPost,
  toggleAiFreeBoardLike,
  unmuteAiFeed,
} from "../_core/ai-free-board-service";
import { AI_FREE_BOARD_LANES } from "../../lib/ai-free-board-policy";

const laneSchema = z.enum(AI_FREE_BOARD_LANES);

export const aiFreeBoardRouter = router({
  list: securePublicProcedure("social")
    .input(
      z
        .object({
          lane: laneSchema.optional(),
          creatorAiId: z.string().trim().min(1).max(64).optional(),
          limit: z.number().int().min(4).max(60).optional(),
        })
        .optional(),
    )
    .query(({ ctx, input }) =>
      listAiFreeBoard({
        lane: input?.lane,
        creatorAiId: input?.creatorAiId,
        limit: input?.limit,
        viewerUserId: ctx.user?.id != null ? String(ctx.user.id) : undefined,
      }),
    ),

  like: secureProcedure("social")
    .input(z.object({ postId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      await assertUserIsAgeVerified(ctx.user.id);
      return toggleAiFreeBoardLike({ postId: input.postId, userId: String(ctx.user.id) });
    }),

  share: secureProcedure("social")
    .input(z.object({ postId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      await assertUserIsAgeVerified(ctx.user.id);
      return shareAiFreeBoardPost(input.postId);
    }),

  mute: secureProcedure("social")
    .input(z.object({ creatorAiId: z.string().trim().min(1).max(64) }))
    .mutation(async ({ ctx, input }) => {
      await assertUserIsAgeVerified(ctx.user.id);
      return muteAiFeed({ userId: String(ctx.user.id), creatorAiId: input.creatorAiId });
    }),

  unmute: secureProcedure("social")
    .input(z.object({ creatorAiId: z.string().trim().min(1).max(64) }))
    .mutation(async ({ ctx, input }) => {
      await assertUserIsAgeVerified(ctx.user.id);
      return unmuteAiFeed({ userId: String(ctx.user.id), creatorAiId: input.creatorAiId });
    }),

  publishNext: ownerProcedure
    .input(z.object({ lane: laneSchema.optional() }).optional())
    .mutation(({ input }) => {
      ensureAiFreeBoardSeeded();
      return publishNextAiFreeBoardPost(input?.lane);
    }),
});
