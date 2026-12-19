import { z } from "zod";
import { handleCreatorAiChat } from "../_core/ai-chat-handler";
import {
  isCreatorAiId,
  listCreatorsForClient,
} from "../_core/ai-creator-registry";
import { getCreatorHiveProfile } from "../_core/ai-hive-orchestrator";
import { getHiveCapabilities } from "../_core/ai-hive-capabilities";
import { assertAndConsumeStewardAdBudget } from "../_core/steward-ad-budget-service";
import { generateImage } from "../_core/imageGeneration";
import { chatAttachmentSchema, sanitizeChatAttachments } from "../_core/chat-attachment-service";
import { isOwnerOnlyPlatformAi, canChatOwnerOpsAi, canChatBusinessSteward, canChatWorldDirector } from "../_core/platform-ops-ai";
import { getAdminAccessForUser } from "../_core/admin-access-service";
import { assertAiEntitled } from "../_core/access-entitlements";
import { secureProcedure, securePublicProcedure, router, TRPCError } from "../_core/trpc";
import {
  ElevenLabsVoiceService,
  AI_PERSONA_VOICES,
  resolveCreatorVoicePersona,
} from "../elevenlabs-integration";
import { getHandoffSuggestions, buildHandoffMessage } from "../_core/ai-handoff-service";
import {
  consumePremiumMinute,
  getPremiumMediaStatus,
  hasAffiliateVoiceAccess,
  hasAiVideoTalkAccess,
  hasCreatorVoiceAccess,
} from "../_core/ai-premium-media-service";
import { assertTalkTimeAvailable, getTalkMillisecondsRemaining, secondsToBillingMs } from "../_core/ai-talk-time-tracker";
import { startMeterSession } from "../_core/ai-metering-session-service";
import { assertSectionEnabledForRequest } from "../_core/platform-section-guard";
import { AFFILIATE_ASSOCIATE_ID, isAffiliateOnlyAi } from "../_core/affiliate-associate-ai";
import {
  appendAiChatTurns,
  clearAiChatThread,
  getOrCreateAiChatThread,
  listAiChatMessages,
  loadAiChatHistoryForModel,
} from "../_core/ai-chat-persistence-service";
import { InternalServiceError, mapServiceErrorToTrpc } from "../_core/service-errors";
import {
  approveOfficeAgentBill,
  fileOfficeAgentBill,
  officeAgentStatus,
  scheduleOfficeAgentCall,
  sendOfficeAgentEmail,
} from "../_core/office-agent-service";
import { OFFICE_AGENT_DAYS, OFFICE_AGENT_PRICE_CENTS, isOfficeAgentCreator, officeAgentPriceLabel } from "../../lib/office-agent";
import { createPlatformCheckoutSession } from "../_core/stripe-checkout-service";
import { transcribeVoicePrompt } from "../_core/speech-to-prompt-service";
import { assertAndConsumeAiUsage } from "../_core/ai-usage-meter";
import { MIC_TRANSCRIBE_MESSAGE_UNITS } from "../../lib/usage-caps-catalog";
import { notifyAiChatThreadUpdated } from "../_core/ai-chat-realtime-ws";
import { appendConversationEndNotice } from "../_core/conversation-end-notice";
import { assertMemberCanPublish, refuseNudityContent, requestUserAgent } from "./member-safety-router";
import { assertUserCanUseAi } from "../_core/ai-guardrails";
import { assertNoAiTakeoverInMessage } from "../_core/ai-control";
import { assertAndConsumeCredit } from "../_core/usage-credits-service";
import { AI_CHAT_HISTORY_CONTENT_MAX, AI_CHAT_MEMBER_HISTORY_TURNS, AI_CHAT_OWNER_HISTORY_TURNS, AI_CHAT_OWNER_MESSAGE_MAX } from "../../lib/ai-chat-limits";


const chatHistorySchema = z.array(
  z.object({
    role: z.enum(["user", "assistant"]),
    content: z.string().max(AI_CHAT_HISTORY_CONTENT_MAX),
  }),
);

const creatorIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .refine(isCreatorAiId, { message: "Unknown AI assistant." });

function assertCanAccessOwnerOpsClientAi(params: {
  creatorId: string;
  isPlatformOwner: boolean;
  userId?: string;
  userEmail?: string | null;
  hideIfDenied?: boolean;
}): void {
  if (isAffiliateOnlyAi(params.creatorId)) {
    throw new TRPCError({ code: "NOT_FOUND", message: "AI assistant not found." });
  }
  if (!isOwnerOnlyPlatformAi(params.creatorId)) return;

  const deniedCode = params.hideIfDenied ? "NOT_FOUND" : "FORBIDDEN";
  const deniedMessage = params.hideIfDenied
    ? "AI assistant not found."
    : params.creatorId === "platform-business-steward-ai"
      ? "Business Steward AI is private to the platform owner."
      : params.creatorId === "platform-world-director-ai"
        ? "World Director AI is private to the platform owner."
        : "Owner operations AIs are restricted to the Administration Dashboard.";

  if (params.creatorId === "platform-business-steward-ai") {
    if (!canChatBusinessSteward({ isPlatformOwner: params.isPlatformOwner })) {
      throw new TRPCError({ code: deniedCode, message: deniedMessage });
    }
    return;
  }

  if (params.creatorId === "platform-world-director-ai") {
    if (!canChatWorldDirector({ isPlatformOwner: params.isPlatformOwner })) {
      throw new TRPCError({ code: deniedCode, message: deniedMessage });
    }
    return;
  }

  const adminAccess = getAdminAccessForUser({
    userId: params.userId,
    email: params.userEmail,
    isPlatformOwner: params.isPlatformOwner,
  });
  const allowedOpsChat = canChatOwnerOpsAi({
    isPlatformOwner: params.isPlatformOwner,
    canChatOwnerOps: adminAccess.permissions.includes("chat_ops_ai"),
  });
  if (!allowedOpsChat) {
    throw new TRPCError({ code: deniedCode, message: deniedMessage });
  }
}

export const aiCreatorChatRouter = router({
  /** Public — browsing AI specialists does not require login. Owner ops AIs are never listed. */
  list: securePublicProcedure("aiCreators").query(({ ctx }) => {
    const creators = listCreatorsForClient({ includeOwnerOps: false });
    return {
      total: creators.length,
      creators,
      isPlatformOwner: ctx.isPlatformOwner,
    };
  }),

  get: securePublicProcedure("aiCreators")
    .input(z.object({ creatorId: creatorIdSchema }))
    .query(({ input, ctx }) => {
      if (isOwnerOnlyPlatformAi(input.creatorId) || isAffiliateOnlyAi(input.creatorId)) {
        throw new TRPCError({ code: "NOT_FOUND", message: "AI assistant not found." });
      }
      const creators = listCreatorsForClient({ includeOwnerOps: false });
      const creator = creators.find((c) => c.id === input.creatorId);
      if (!creator) {
        throw new TRPCError({ code: "NOT_FOUND", message: "AI assistant not found." });
      }
      const hive = getCreatorHiveProfile(input.creatorId);
      return { ...creator, hive };
    }),

  getHiveProfile: securePublicProcedure("aiCreators")
    .input(z.object({ creatorId: creatorIdSchema }))
    .query(({ input, ctx }) => {
      assertCanAccessOwnerOpsClientAi({
        creatorId: input.creatorId,
        isPlatformOwner: ctx.isPlatformOwner,
        userId: ctx.user?.id,
        userEmail: ctx.user?.email,
        hideIfDenied: true,
      });
      const hive = getCreatorHiveProfile(input.creatorId);
      if (!hive) {
        throw new TRPCError({ code: "NOT_FOUND", message: "AI assistant not found." });
      }
      return hive;
    }),

  /** Cross-device thread — same account on web + mobile. */
  getThread: secureProcedure("aiCreators")
    .input(z.object({ creatorId: creatorIdSchema }))
    .query(async ({ input, ctx }) => {
      assertCanAccessOwnerOpsClientAi({
        creatorId: input.creatorId,
        isPlatformOwner: ctx.isPlatformOwner,
        userId: ctx.user.id,
        userEmail: ctx.user.email,
      });
      try {
        const existing = await listAiChatMessages({
          userId: ctx.user.id,
          creatorId: input.creatorId,
          limit: ctx.isPlatformOwner ? AI_CHAT_OWNER_HISTORY_TURNS : undefined,
        });
        if (existing) return existing;
        const created = await getOrCreateAiChatThread({
          userId: ctx.user.id,
          creatorId: input.creatorId,
        });
        return {
          threadId: created.threadId,
          creatorId: input.creatorId,
          updatedAt: created.updatedAt,
          messages: [],
        };
      } catch (error) {
        throw mapServiceErrorToTrpc(error);
      }
    }),

  /** Incremental sync for active chat screens (poll while online). */
  getThreadUpdates: secureProcedure("aiCreators")
    .input(
      z.object({
        creatorId: creatorIdSchema,
        since: z.string().datetime().optional(),
      }),
    )
    .query(async ({ input, ctx }) => {
      assertCanAccessOwnerOpsClientAi({
        creatorId: input.creatorId,
        isPlatformOwner: ctx.isPlatformOwner,
        userId: ctx.user.id,
        userEmail: ctx.user.email,
      });
      try {
        const sinceDate = input.since ? new Date(input.since) : undefined;
        const thread = await listAiChatMessages({
          userId: ctx.user.id,
          creatorId: input.creatorId,
          since: sinceDate,
          limit: sinceDate ? 100 : ctx.isPlatformOwner ? AI_CHAT_OWNER_HISTORY_TURNS : 40,
        });
        if (!thread) {
          const created = await getOrCreateAiChatThread({
            userId: ctx.user.id,
            creatorId: input.creatorId,
          });
          return {
            threadId: created.threadId,
            creatorId: input.creatorId,
            updatedAt: created.updatedAt,
            messages: [] as const,
          };
        }
        return thread;
      } catch (error) {
        throw mapServiceErrorToTrpc(error);
      }
    }),

  clearThread: secureProcedure("aiCreators")
    .input(z.object({ creatorId: creatorIdSchema }))
    .mutation(async ({ input, ctx }) => {
      assertCanAccessOwnerOpsClientAi({
        creatorId: input.creatorId,
        isPlatformOwner: ctx.isPlatformOwner,
        userId: ctx.user.id,
        userEmail: ctx.user.email,
      });
      assertUserCanUseAi(String(ctx.user.id), ctx.isPlatformOwner);
      try {
        return await clearAiChatThread({
          userId: ctx.user.id,
          creatorId: input.creatorId,
        });
      } catch (error) {
        throw mapServiceErrorToTrpc(error);
      }
    }),

  closeThread: secureProcedure("aiCreators")
    .input(z.object({ creatorId: creatorIdSchema }))
    .mutation(async ({ input, ctx }) => {
      assertCanAccessOwnerOpsClientAi({
        creatorId: input.creatorId,
        isPlatformOwner: ctx.isPlatformOwner,
        userId: ctx.user.id,
        userEmail: ctx.user.email,
      });
      assertUserCanUseAi(String(ctx.user.id), ctx.isPlatformOwner);
      try {
        return await appendConversationEndNotice({
          userId: ctx.user.id,
          creatorId: input.creatorId,
        });
      } catch (error) {
        throw mapServiceErrorToTrpc(error);
      }
    }),

  sendMessage: secureProcedure("aiCreators")
    .input(
      z.object({
        creatorId: creatorIdSchema,
        message: z.string().trim().min(1).max(AI_CHAT_OWNER_MESSAGE_MAX),
        history: chatHistorySchema.max(AI_CHAT_OWNER_HISTORY_TURNS).optional(),
        /** Explicitly invoke multi-AI hive consultation with peer specialists */
        useHiveConsult: z.boolean().optional(),
        /** Photos, PDFs, and text files for every assistant. */
        attachments: z.array(chatAttachmentSchema).max(2).optional(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const userId = ctx.user.id;
      assertMemberCanPublish(String(userId));
      await refuseNudityContent({
        parts: [input.message, ...(input.attachments ?? []).map((file) => file.fileName)],
        channel: "ai_chat",
        senderUserId: String(userId),
        senderEmail: ctx.user.email ?? null,
        senderName: ctx.user.name ?? null,
        senderIp: ctx.ip,
        userAgent: requestUserAgent(ctx.req.headers),
        senderIsOwner: ctx.isPlatformOwner,
      });
      assertCanAccessOwnerOpsClientAi({
        creatorId: input.creatorId,
        isPlatformOwner: ctx.isPlatformOwner,
        userId: ctx.user.id,
        userEmail: ctx.user.email,
      });
      if (!isOwnerOnlyPlatformAi(input.creatorId)) {
        assertSectionEnabledForRequest("ai_chat", ctx.isPlatformOwner);
      }

      let serverHistory = await loadAiChatHistoryForModel({
        userId: ctx.user.id,
        creatorId: input.creatorId,
        maxTurns: ctx.isPlatformOwner ? AI_CHAT_OWNER_HISTORY_TURNS : AI_CHAT_MEMBER_HISTORY_TURNS,
      });
      while (serverHistory.length > 0 && serverHistory[0]?.role === "assistant") {
        serverHistory = serverHistory.slice(1);
      }
      const history =
        serverHistory.length > 0
          ? serverHistory
          : (input.history ?? []).map((turn) => ({
              role: turn.role,
              content: turn.content,
            }));

      const attachments = sanitizeChatAttachments(input.attachments);

      const adminAccess = getAdminAccessForUser({
        userId: ctx.user.id,
        email: ctx.user.email,
        isPlatformOwner: ctx.isPlatformOwner,
      });
      const result = await handleCreatorAiChat({
        creatorId: input.creatorId,
        message: input.message,
        history,
        useHiveConsult: input.useHiveConsult,
        attachments,
        ctx: {
          userId,
          isPlatformOwner: ctx.isPlatformOwner,
          userEmail: ctx.user.email,
          userName: ctx.user.name,
          canChatOwnerOps: adminAccess.permissions.includes("chat_ops_ai"),
        },
      });

      let syncMeta: { threadId: string; updatedAt: string } | undefined;
      try {
        syncMeta = await appendAiChatTurns({
          userId: ctx.user.id,
          creatorId: input.creatorId,
          turns: [
            { role: "user", content: input.message },
            { role: "assistant", content: result.reply },
          ],
        });
      } catch (persistError) {
        console.warn("[ai-chat-sync] Failed to persist turn:", persistError);
      }

      if (syncMeta) {
        notifyAiChatThreadUpdated({
          userId: ctx.user.id,
          creatorId: input.creatorId,
          updatedAt: syncMeta.updatedAt,
          threadId: syncMeta.threadId,
        });
      }

      return {
        ...result,
        userId,
        threadId: syncMeta?.threadId,
        threadUpdatedAt: syncMeta?.updatedAt,
      };
    }),

  transcribeVoicePrompt: secureProcedure("aiCreators")
    .input(
      z.object({
        creatorId: z.string().trim().min(1).max(64),
        audioBase64: z.string().min(80).max(1_000_000),
        mimeType: z.string().trim().min(3).max(80),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      assertUserCanUseAi(String(ctx.user.id), ctx.isPlatformOwner);
      assertAndConsumeAiUsage({
        userId: String(ctx.user.id),
        email: ctx.user.email,
        creatorId: input.creatorId,
        isPlatformOwner: ctx.isPlatformOwner,
        extraMessageUnits: Math.max(0, MIC_TRANSCRIBE_MESSAGE_UNITS - 1),
      });
      try {
        return await transcribeVoicePrompt({
          audioBase64: input.audioBase64,
          mimeType: input.mimeType,
          isPlatformOwner: ctx.isPlatformOwner,
        });
      } catch (error) {
        throw mapServiceErrorToTrpc(error);
      }
    }),

  /** Generate an image via Imagen (creative specialists + ContentMate). Requires Vertex AI. */
  generateImage: secureProcedure("aiCreators")
    .input(
      z.object({
        creatorId: creatorIdSchema,
        prompt: z.string().trim().min(1).max(2000),
        aspectRatio: z.enum(["1:1", "3:4", "4:3", "9:16", "16:9"]).optional(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const caps = getHiveCapabilities(input.creatorId);
      if (!caps.imageGeneration) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Image generation is not available for this specialist.",
        });
      }

      assertAndConsumeStewardAdBudget({
        creatorId: input.creatorId,
        actions: ["image"],
      });

      assertCanAccessOwnerOpsClientAi({
        creatorId: input.creatorId,
        isPlatformOwner: ctx.isPlatformOwner,
        userId: ctx.user.id,
        userEmail: ctx.user.email,
      });

      if (!isOwnerOnlyPlatformAi(input.creatorId)) {
        assertSectionEnabledForRequest("ai_chat", ctx.isPlatformOwner);
      }
      assertAiEntitled({
        userId: ctx.user.id,
        email: ctx.user.email,
        isPlatformOwner: ctx.isPlatformOwner,
        feature: "ai_chat",
        creatorId: input.creatorId,
      });

      try {
        assertUserCanUseAi(String(ctx.user.id), ctx.isPlatformOwner);
        assertNoAiTakeoverInMessage(input.prompt, ctx.isPlatformOwner);

        const image = await generateImage({
          prompt: input.prompt,
          aspectRatio: input.aspectRatio ?? "1:1",
        });

        if (!ctx.isPlatformOwner) {
          assertAndConsumeCredit({
            userId: String(ctx.user.id),
            productId: "images-imagen",
            units: 1,
            isPlatformOwner: false,
          });
        }

        return {
          url: image.url,
          model: image.model,
          creatorId: input.creatorId,
        };
      } catch (error) {
        if (error instanceof InternalServiceError && error.message !== error.code) {
          const code =
            error.code === "RATE_LIMITED"
              ? "TOO_MANY_REQUESTS"
              : error.code === "NOT_CONFIGURED" || error.code === "INVALID_API_KEY"
                ? "PRECONDITION_FAILED"
                : "BAD_GATEWAY";
          throw new TRPCError({ code, message: error.message });
        }
        throw mapServiceErrorToTrpc(error);
      }
    }),

  /** Voice synthesis for specialists that support pair programming / read-aloud */
  synthesizeVoice: secureProcedure("aiCreators")
    .input(
      z.object({
        creatorId: creatorIdSchema,
        text: z.string().min(1).max(5000),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const userId = String(ctx.user.id);
      assertSectionEnabledForRequest("voice_talk", ctx.isPlatformOwner);

      if (input.creatorId === AFFILIATE_ASSOCIATE_ID) {
        if (!hasAffiliateVoiceAccess(userId) && !ctx.isPlatformOwner) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message:
              "Purchase an Associate AI voice pack from the Affiliate Dashboard to hear your sales assistant speak.",
          });
        }
        consumePremiumMinute({
          userId,
          kind: "affiliate_voice",
          creatorId: AFFILIATE_ASSOCIATE_ID,
          isPlatformOwner: ctx.isPlatformOwner,
        });
      } else if (input.creatorId === "contentmate") {
        if (!hasCreatorVoiceAccess(userId, "contentmate") && !ctx.isPlatformOwner) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "Purchase a ContentMate voice pack from the Creator Dashboard to hear your assistant speak.",
          });
        }
        consumePremiumMinute({
          userId,
          kind: "creator_voice",
          creatorId: "contentmate",
          isPlatformOwner: ctx.isPlatformOwner,
        });
      } else {
        assertAiEntitled({
          userId: ctx.user.id,
          email: ctx.user.email,
          isPlatformOwner: ctx.isPlatformOwner,
          feature: "ai_chat",
          creatorId: input.creatorId,
        });
        if (!ctx.isPlatformOwner) {
          assertTalkTimeAvailable(userId, 1, false);
        }
      }

      const personaKey = resolveCreatorVoicePersona(input.creatorId);

      const apiKey = process.env.ELEVENLABS_API_KEY;
      if (!apiKey) {
        return {
          success: false as const,
          error: "Voice requires ELEVENLABS_API_KEY in server environment.",
        };
      }

      const voiceConfig = AI_PERSONA_VOICES[personaKey];
      const service = new ElevenLabsVoiceService(apiKey);
      try {
        const response = await service.synthesizeVoice({
          text: input.text.slice(0, 5000),
          voiceId: voiceConfig.voiceId,
          stability: voiceConfig.stability,
          similarityBoost: voiceConfig.similarityBoost,
        });

        let meterSessionId: string | null = null;
        let millisecondsRemaining: number | null = null;
        if (
          !ctx.isPlatformOwner &&
          input.creatorId !== AFFILIATE_ASSOCIATE_ID &&
          input.creatorId !== "contentmate"
        ) {
          const durationMs = secondsToBillingMs(response.duration);
          const session = startMeterSession({
            userId,
            creatorId: input.creatorId,
            kind: "voice_playback",
            maxBillableMs: durationMs,
            source: "client_playback",
          });
          meterSessionId = session.id;
          millisecondsRemaining = getTalkMillisecondsRemaining(userId);
        }

        return {
          success: true as const,
          audioUrl: response.audioUrl,
          audioBase64: response.audioBase64,
          duration: response.duration,
          durationMs: secondsToBillingMs(response.duration),
          persona: voiceConfig.name,
          meterSessionId,
          millisecondsRemaining,
          useDeviceVoice: false as const,
          meteringNote:
            "Talk time bills only while connected and playing. Disconnect pauses billing; reconnect resumes your exact balance.",
        };
      } catch (error) {
        const raw = error instanceof Error ? error.message : "Voice unavailable";
        return {
          success: false as const,
          error: raw,
          useDeviceVoice: true as const,
        };
      }
    }),

  getHandoffs: securePublicProcedure("aiCreators")
    .input(z.object({ creatorId: creatorIdSchema }))
    .query(({ input }) => ({
      suggestions: getHandoffSuggestions(input.creatorId).filter(
        (h) => !isOwnerOnlyPlatformAi(h.targetCreatorId),
      ),
    })),

  prepareHandoff: secureProcedure("aiCreators")
    .input(
      z.object({
        fromCreatorId: creatorIdSchema,
        toCreatorId: creatorIdSchema,
        context: z.string().min(1).max(3000),
      }),
    )
    .mutation(({ input }) => ({
      prefillPrompt: buildHandoffMessage(
        input.fromCreatorId,
        input.toCreatorId,
        input.context,
      ),
      toCreatorId: input.toCreatorId,
    })),

  exportChat: secureProcedure("aiCreators")
    .input(
      z.object({
        creatorId: creatorIdSchema,
        creatorName: z.string(),
        messages: z.array(
          z.object({
            role: z.enum(["user", "ai"]),
            text: z.string().max(8000),
          }),
        ),
      }),
    )
    .mutation(({ input }) => {
      const lines = [
        `# Chat export — ${input.creatorName}`,
        `Exported: ${new Date().toISOString()}`,
        "",
        ...input.messages.map((m) => `**${m.role === "user" ? "You" : input.creatorName}:** ${m.text}`),
      ];
      return {
        markdown: lines.join("\n\n"),
        messageCount: input.messages.length,
      };
    }),

  premiumMediaStatus: secureProcedure("aiCreators").query(({ ctx }) =>
    getPremiumMediaStatus(String(ctx.user.id)),
  ),

  assertVideoTalkAccess: secureProcedure("aiCreators")
    .input(z.object({ creatorId: creatorIdSchema }))
    .mutation(({ ctx, input }) => {
      assertAiEntitled({
        userId: ctx.user.id,
        email: ctx.user.email,
        isPlatformOwner: ctx.isPlatformOwner,
        feature: "ai_chat",
        creatorId: input.creatorId,
      });
      if (!hasAiVideoTalkAccess(String(ctx.user.id), ctx.isPlatformOwner) && !ctx.isPlatformOwner) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Purchase AI talk time to start voice or video chat with this specialist.",
        });
      }
      if (!ctx.isPlatformOwner) {
        assertTalkTimeAvailable(String(ctx.user.id), 1, false);
        const balance = getTalkMillisecondsRemaining(String(ctx.user.id));
        const session = startMeterSession({
          userId: String(ctx.user.id),
          creatorId: input.creatorId,
          kind: "video_talk",
          maxBillableMs: balance,
          source: "video_session",
        });
        return {
          allowed: true as const,
          meterSessionId: session.id,
          millisecondsRemaining: balance,
        };
      }
      return { allowed: true as const, meterSessionId: null, millisecondsRemaining: null };
    }),

  officeAgentStatus: secureProcedure("aiCreators")
    .input(z.object({ creatorId: creatorIdSchema }))
    .query(({ ctx, input }) => {
      if (!isOfficeAgentCreator(input.creatorId)) {
        return { offered: false as const };
      }
      if (input.creatorId === "platform-business-steward-ai" && !ctx.isPlatformOwner) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Business Steward is the owner's desk." });
      }
      return { offered: true as const, ...officeAgentStatus(String(ctx.user.id), ctx.isPlatformOwner) };
    }),

  purchaseOfficeAgent: secureProcedure("aiCreators")
    .input(
      z.object({
        creatorId: creatorIdSchema,
        billingStateCode: z.string().trim().min(2).max(2).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (!isOfficeAgentCreator(input.creatorId)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "This assistant does not sell the Office Agent desk." });
      }
      if (ctx.isPlatformOwner) {
        return { ownerIncluded: true as const, checkoutUrl: null, priceLabel: officeAgentPriceLabel() };
      }
      try {
        const session = await createPlatformCheckoutSession({
          userId: String(ctx.user.id),
          userEmail: ctx.user.email ?? "",
          productName: "Office Agent desk",
          description: `${OFFICE_AGENT_DAYS} days. Send member email, set calls, and prepare bills you approve.`,
          priceCents: OFFICE_AGENT_PRICE_CENTS,
          billingStateCode: input.billingStateCode ?? "IN",
          successPath: "/ais",
          cancelPath: "/ais",
          metadata: { kind: "office_agent", creatorId: input.creatorId },
        });
        return { ownerIncluded: false as const, checkoutUrl: session.checkoutUrl, priceLabel: officeAgentPriceLabel() };
      } catch (error) {
        throw mapServiceErrorToTrpc(error);
      }
    }),

  officeAgentSendEmail: secureProcedure("aiCreators")
    .input(
      z.object({
        creatorId: creatorIdSchema,
        toEmail: z.string().trim().email().max(200),
        subject: z.string().trim().min(1).max(120),
        body: z.string().trim().min(1).max(2000),
      }),
    )
    .mutation(({ ctx, input }) =>
      sendOfficeAgentEmail({
        userId: String(ctx.user.id),
        isPlatformOwner: ctx.isPlatformOwner,
        creatorId: input.creatorId,
        senderEmail: ctx.user.email ?? "",
        senderName: ctx.user.name ?? "UR Member",
        toEmail: input.toEmail,
        subject: input.subject,
        body: input.body,
      }),
    ),

  officeAgentScheduleCall: secureProcedure("aiCreators")
    .input(
      z.object({
        creatorId: creatorIdSchema,
        withEmail: z.string().trim().email().max(200),
        reason: z.string().trim().min(1).max(400),
        whenLabel: z.string().trim().min(1).max(80),
      }),
    )
    .mutation(({ ctx, input }) =>
      scheduleOfficeAgentCall({
        userId: String(ctx.user.id),
        isPlatformOwner: ctx.isPlatformOwner,
        creatorId: input.creatorId,
        callerName: ctx.user.name ?? undefined,
        withEmail: input.withEmail,
        reason: input.reason,
        whenLabel: input.whenLabel,
      }),
    ),

  officeAgentFileBill: secureProcedure("aiCreators")
    .input(
      z.object({
        creatorId: creatorIdSchema,
        payee: z.string().trim().min(1).max(120),
        amountCents: z.number().int().min(50).max(10_000_000),
        dueDate: z.string().trim().min(4).max(40),
        note: z.string().trim().max(400).optional(),
      }),
    )
    .mutation(({ ctx, input }) =>
      fileOfficeAgentBill({
        userId: String(ctx.user.id),
        isPlatformOwner: ctx.isPlatformOwner,
        creatorId: input.creatorId,
        payee: input.payee,
        amountCents: input.amountCents,
        dueDate: input.dueDate,
        note: input.note,
      }),
    ),

  officeAgentApproveBill: secureProcedure("aiCreators")
    .input(
      z.object({
        creatorId: creatorIdSchema,
        billId: z.string().uuid(),
      }),
    )
    .mutation(({ ctx, input }) =>
      approveOfficeAgentBill({
        userId: String(ctx.user.id),
        isPlatformOwner: ctx.isPlatformOwner,
        creatorId: input.creatorId,
        billId: input.billId,
      }),
    ),
});
