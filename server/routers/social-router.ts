import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { secureProcedure, securePublicProcedure, secureCheckoutProcedure, router } from "../_core/trpc";
import { assertUserIsAgeVerified } from "../_core/age-kyc-service";
import {
  getNativeLanguage,
  recordAndMonitorCommunication,
  throwIfWorldFlagged,
  translateForMember,
} from "../_core/world-monitor-service";
import { requireWorldAccess } from "./conduct-router";
import { assertMemberCanPublish, refuseNudityContent, requestUserAgent } from "./member-safety-router";
import { getUserByEmail, getUserById } from "../db";
import { isOwnerEmail } from "../_core/owner-auth";
import {
  acceptFriendRequest,
  backfillOwnerWelcomeFriends,
  ensureOwnerWelcomeFriendship,
  getSocialDashboard,
  listDirectMessages,
  listInboxMail,
  listSentMail,
  markMailRead,
  registerSocialUser,
  sendDirectMessage,
  sendFriendRequest,
  sendPlatformMail,
  setRideAlongPreference,
  subscribeToCreator,
  unsubscribeFromCreator,
} from "../_core/social-service";
import {
  awardJoinCreatorPoints,
  awardSocialPostPoints,
  redeemLoyaltyReward,
} from "../_core/loyalty-activity-service";
import { listAllTransactions, getTransactionStats } from "../_core/transaction-ledger-service";
import {
  addIceCandidate,
  createCreatorVideoCall,
  createVideoCall,
  endVideoCall,
  getVideoCallRoom,
  heartbeatVideoCall,
  joinVideoCall,
  listIncomingCalls,
  requireLiveCallParticipant,
  setVideoAnswer,
  setVideoOffer,
  toPublicVideoCall,
} from "../_core/video-call-service";
import { issueCallAccessToken, verifyCallAccessToken } from "../_core/call-access-token";
import { getOpenCreatorCallTicket, grantCreatorCallTicket } from "../_core/creator-call-ticket-service";
import {
  getContentCreatorProfile,
  getCreatorCallOffer,
} from "../_core/partner-program-service";
import { getPlatformPublicOrigin } from "../../lib/platform-urls";
import { assertPaymentChannelAllowed, assertSimulatedPurchaseAllowed } from "../_core/payment-channel-guard";
import { acceptedNoRefundSchema, assertAndRecordNoRefundAck } from "../_core/conduct-ledger-service";
import {
  getCommerceMode,
  isSimulatedCommerceMode,
  LIVE_CHECKOUT_UNAVAILABLE_NOTICE,
} from "../../lib/dev-commerce-mode";
import { createCreatorMarketplaceCheckout, settleCreatorCallOnEnd } from "../_core/stripe-checkout-service";
import { redirectToLiveCheckout } from "../_core/platform-checkout";
import {
  CREATOR_CHANNEL_CENTS,
  CREATOR_CHANNEL_PRODUCT,
  FEED_PIN_CENTS,
  FEED_PIN_KIND,
  formatSocialUsd,
} from "../../lib/social-money";
import { isStripeConnectReady } from "../_core/stripe-connect-service";
import { mapServiceErrorToTrpc } from "../_core/service-errors";
import { CREATOR_VIDEO_CALL_SKU, creatorCallPriceError } from "../../lib/creator-call-pricing";
import { getIceServersForCall } from "../_core/turn-ice-service";
import {
  callRingCallerLabel,
  isAppCallToken,
  readyCallRingPublicKey,
  recordCallNotice,
  dismissCallNotice,
  listCallNotices,
  notifyFriendsOfPost,
  ringUserForVideoCall,
  saveAppCallToken,
  saveCallRingSubscription,
} from "../_core/call-ring-service";
import {
  addPostComment,
  assertVideoPostForRating,
  assertCanPinPost,
  createFeedPost,
  deleteFeedPost,
  grantFeedPin,
  getFeed,
  getFeedStats,
  getTrendingHashtags,
  listPostComments,
  recordPostShare,
  reactToPostWithStamp,
  togglePostLike,
  upsertSocialProfile,
  getSocialProfile,
  resolveCreatorDisplayName,
} from "../_core/social-feed-service";
import {
  getMemberInterests,
  listMemberInterestChoices,
  saveMemberInterests,
} from "../_core/member-interest-service";
import { MEMBER_INTEREST_IDS } from "../../lib/member-interests";
import {
  generateSocialPostDraft,
  getSocialPostAssistantStatus,
  purchaseSocialPostAssistant,
  type PostAssistantPlan,
  type PostTone,
} from "../_core/social-post-assistant-service";
import { CONTENT_LICENSE_TYPES } from "../../lib/creator-content-protection-core";
import {
  cancelPaidChannelSubscription,
  followCreatorChannel,
  getMyCreatorAudienceStatus,
  startPaidChannelSubscription,
  unfollowCreatorChannel,
} from "../_core/creator-audience-service";
import { rateVideo } from "../_core/video-rating-service";

const createPostInputSchema = z
  .object({
    body: z.string().max(4000).default(""),
    imageUrl: z.string().max(2000).optional(),
    videoUrl: z.string().max(2000).optional(),
    linkUrl: z.string().max(2000).optional(),
    visibility: z.enum(["public", "friends", "members"]).optional(),
    aiAssisted: z.boolean().optional(),
    contentRightsMode: z.enum(["original", "licensed_repost"]).default("original"),
    rightsConfirmed: z.literal(true, {
      errorMap: () => ({
        message: "Confirm your content rights before publishing.",
      }),
    }),
    attributionSourceName: z.string().max(80).trim().optional(),
    attributionSourceUrl: z.string().max(2000).trim().optional(),
    licenseType: z.enum(CONTENT_LICENSE_TYPES).optional(),
  })
  .superRefine((input, ctx) => {
    if (input.contentRightsMode !== "licensed_repost") return;
    if (!input.attributionSourceName || input.attributionSourceName.length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Credit the original creator or source by name.",
        path: ["attributionSourceName"],
      });
    }
    if (!input.licenseType) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Select how you are allowed to repost this content.",
        path: ["licenseType"],
      });
    }
  });

function requireEnrolledCreator(creatorUserId: string) {
  const creator = getContentCreatorProfile(creatorUserId);
  if (!creator) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "That member is not an enrolled content creator.",
    });
  }
  return creator;
}

function socialUser(ctx: { user: { id: string | number; email?: string | null; name?: string | null } }) {
  const userId = String(ctx.user.id);
  registerSocialUser({
    userId,
    email: ctx.user.email ?? "",
    displayName: ctx.user.name ?? "User",
  });
  return userId;
}

function requireCallAccess(roomId: string, token: string) {
  const payload = verifyCallAccessToken(token);
  if (!payload || payload.roomId !== roomId) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "This call link is not valid." });
  }
  return payload;
}

function ringCallee(
  room: { id: string; calleeUserId: string; callerUserId: string },
  callerName: string | null | undefined,
): void {
  const callerLabel = callRingCallerLabel(callerName ?? undefined);
  ringUserForVideoCall({
    calleeUserId: room.calleeUserId,
    roomId: room.id,
    callerLabel,
  });
  recordCallNotice({
    callerUserId: room.callerUserId,
    calleeUserId: room.calleeUserId,
    callerName: callerLabel,
    roomId: room.id,
  });
}

async function settlePublicVideoCall(room: ReturnType<typeof endVideoCall>) {
  await settleCreatorCallOnEnd({
    roomId: room.id,
    kind: room.kind,
    ticketId: room.ticketId,
    paymentIntentId: room.paymentIntentId,
    callerUserId: room.callerUserId,
    calleeUserId: room.calleeUserId,
  });
  return toPublicVideoCall(room);
}

export const socialRouter = router({
  dashboard: secureProcedure("social").query(async ({ ctx }) => {
    const userId = String(ctx.user.id);
    const email = ctx.user.email ?? "";
    const displayName = ctx.user.name ?? "User";
    registerSocialUser({ userId, email, displayName });
    if (isOwnerEmail(email)) {
      await backfillOwnerWelcomeFriends();
    } else {
      await ensureOwnerWelcomeFriendship({ userId, email, displayName });
    }
    return getSocialDashboard(userId);
  }),

  sendFriendRequest: secureProcedure("social")
    .input(z.object({ friendEmail: z.string().email() }))
    .mutation(({ ctx, input }) => {
      const userId = String(ctx.user.id);
      registerSocialUser({
        userId,
        email: ctx.user.email ?? "",
        displayName: ctx.user.name ?? "User",
      });
      return sendFriendRequest({
        fromUserId: userId,
        fromEmail: ctx.user.email ?? "",
        fromName: ctx.user.name ?? "User",
        toEmail: input.friendEmail,
      });
    }),

  acceptFriendRequest: secureProcedure("social")
    .input(z.object({ friendshipId: z.string().uuid() }))
    .mutation(({ ctx, input }) =>
      acceptFriendRequest({ userId: String(ctx.user.id), friendshipId: input.friendshipId }),
    ),

  sendMessage: secureProcedure("social")
    .input(
      z.object({
        recipientUserId: z.string().min(1),
        body: z.string().min(1).max(2000),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      requireWorldAccess(ctx);
      assertMemberCanPublish(String(ctx.user.id));
      await refuseNudityContent({
        parts: [input.body],
        channel: "direct_message",
        senderUserId: String(ctx.user.id),
        senderEmail: ctx.user.email ?? null,
        senderName: ctx.user.name ?? null,
        senderIp: ctx.ip,
        userAgent: requestUserAgent(ctx.req.headers),
        senderIsOwner: ctx.isPlatformOwner,
        receiverUserId: input.recipientUserId,
        lookupReceiver: async () => {
          const id = Number(input.recipientUserId);
          if (!Number.isInteger(id) || id < 1) return undefined;
          const user = await getUserById(id);
          if (!user) return undefined;
          return { id: String(user.id), email: user.email, name: user.name };
        },
      });
      const { flag } = await recordAndMonitorCommunication({
        channel: "direct_message",
        userId: String(ctx.user.id),
        userEmail: ctx.user.email ?? undefined,
        peerId: input.recipientUserId,
        original: input.body,
        isPlatformOwner: ctx.isPlatformOwner,
      });
      throwIfWorldFlagged(flag);
      const recipientNative = getNativeLanguage(input.recipientUserId);
      const deliveredBody =
        recipientNative !== "English"
          ? await translateForMember(input.body, recipientNative)
          : undefined;
      return sendDirectMessage({
        senderUserId: String(ctx.user.id),
        recipientUserId: input.recipientUserId,
        body: input.body,
        deliveredBody,
      });
    }),

  listMessages: secureProcedure("social")
    .input(z.object({ withUserId: z.string().min(1), limit: z.number().int().min(1).max(200).optional() }))
    .query(({ ctx, input }) =>
      listDirectMessages({
        userId: String(ctx.user.id),
        withUserId: input.withUserId,
        limit: input.limit,
      }),
    ),

  listInbox: secureProcedure("social")
    .input(z.object({ limit: z.number().int().min(1).max(100).optional() }).optional())
    .query(({ ctx, input }) => {
      socialUser(ctx);
      return listInboxMail(String(ctx.user.id), input?.limit);
    }),

  listSent: secureProcedure("social")
    .input(z.object({ limit: z.number().int().min(1).max(100).optional() }).optional())
    .query(({ ctx, input }) => {
      socialUser(ctx);
      return listSentMail(String(ctx.user.id), input?.limit);
    }),

  sendMail: secureProcedure("social")
    .input(
      z.object({
        toEmail: z.string().email(),
        subject: z.string().min(1).max(120),
        body: z.string().max(2000).default(""),
        imageUrl: z.string().max(2000).optional(),
        videoUrl: z.string().max(2000).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      requireWorldAccess(ctx);
      const userId = socialUser(ctx);
      assertMemberCanPublish(userId);
      await refuseNudityContent({
        parts: [input.subject, input.body, input.imageUrl, input.videoUrl],
        channel: "mail",
        senderUserId: userId,
        senderEmail: ctx.user.email ?? null,
        senderName: ctx.user.name ?? null,
        senderIp: ctx.ip,
        userAgent: requestUserAgent(ctx.req.headers),
        senderIsOwner: ctx.isPlatformOwner,
        receiverEmail: input.toEmail,
        lookupReceiver: async () => {
          const user = await getUserByEmail(input.toEmail);
          if (!user) return undefined;
          return { id: String(user.id), email: user.email, name: user.name };
        },
      });
      const { flag } = await recordAndMonitorCommunication({
        channel: "direct_message",
        userId,
        userEmail: ctx.user.email ?? undefined,
        original: `${input.subject}\n${input.body}`,
        isPlatformOwner: ctx.isPlatformOwner,
      });
      throwIfWorldFlagged(flag);
      return sendPlatformMail({
        senderUserId: userId,
        senderEmail: ctx.user.email ?? "",
        senderName: ctx.user.name ?? "UR Member",
        toEmail: input.toEmail,
        subject: input.subject,
        body: input.body,
        imageUrl: input.imageUrl,
        videoUrl: input.videoUrl,
      });
    }),

  markMailRead: secureProcedure("social")
    .input(z.object({ messageId: z.string().uuid() }))
    .mutation(({ ctx, input }) =>
      markMailRead({ userId: String(ctx.user.id), messageId: input.messageId }),
    ),

  subscribeCreator: secureProcedure("social")
    .input(
      z.object({
        creatorUserId: z.string().trim().min(1).max(80),
        creatorName: z.string().min(1).max(120),
        creatorSlug: z.string().max(64).optional(),
        rideAlongWithAi: z.boolean().optional(),
      }),
    )
    .mutation(({ ctx, input }) => {
      requireEnrolledCreator(input.creatorUserId);
      const sub = subscribeToCreator({
        subscriberUserId: String(ctx.user.id),
        creatorUserId: input.creatorUserId,
        creatorName: input.creatorName,
        creatorSlug: input.creatorSlug,
        rideAlongWithAi: input.rideAlongWithAi,
      });
      const loyalty = awardJoinCreatorPoints({
        userId: String(ctx.user.id),
        creatorUserId: input.creatorUserId,
        creatorName: input.creatorName,
      });
      return { ...sub, loyaltyPointsAwarded: loyalty.points };
    }),

  unsubscribeCreator: secureProcedure("social")
    .input(z.object({ creatorUserId: z.string().trim().min(1).max(80) }))
    .mutation(({ ctx, input }) =>
      unsubscribeFromCreator({
        subscriberUserId: String(ctx.user.id),
        creatorUserId: input.creatorUserId,
      }),
    ),

  followCreator: secureProcedure("social")
    .input(z.object({ creatorUserId: z.string().trim().min(1).max(80) }))
    .mutation(({ ctx, input }) => {
      const creator = requireEnrolledCreator(input.creatorUserId);
      followCreatorChannel({
        followerUserId: String(ctx.user.id),
        creatorUserId: creator.userId,
      });
      return getMyCreatorAudienceStatus({
        fanUserId: String(ctx.user.id),
        creatorUserId: creator.userId,
      });
    }),

  unfollowCreator: secureProcedure("social")
    .input(z.object({ creatorUserId: z.string().trim().min(1).max(80) }))
    .mutation(({ ctx, input }) => {
      unfollowCreatorChannel({
        followerUserId: String(ctx.user.id),
        creatorUserId: input.creatorUserId,
      });
      return getMyCreatorAudienceStatus({
        fanUserId: String(ctx.user.id),
        creatorUserId: input.creatorUserId,
      });
    }),

  subscribePaidChannel: secureCheckoutProcedure("social")
    .input(
      z.object({
        creatorUserId: z.string().trim().min(1).max(80),
        clientPlatform: z.enum(["web", "native"]),
        acceptedNoRefund: acceptedNoRefundSchema,
        billingStateCode: z.string().trim().length(2).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const creator = requireEnrolledCreator(input.creatorUserId);
      const buyerUserId = String(ctx.user.id);
      if (buyerUserId === creator.userId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "You cannot subscribe to yourself." });
      }
      assertPaymentChannelAllowed({
        subtotalCents: CREATOR_CHANNEL_CENTS,
        clientPlatform: input.clientPlatform,
      });
      assertAndRecordNoRefundAck({
        userId: buyerUserId,
        userEmail: ctx.user.email ?? undefined,
        sku: CREATOR_CHANNEL_PRODUCT,
        amountCents: CREATOR_CHANNEL_CENTS,
        acceptedNoRefund: true,
        ipAddress: ctx.ip,
      });

      if (!isSimulatedCommerceMode()) {
        if (getCommerceMode() !== "live") {
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: LIVE_CHECKOUT_UNAVAILABLE_NOTICE,
          });
        }
        const billingStateCode = input.billingStateCode?.trim().toUpperCase();
        if (!billingStateCode || billingStateCode.length !== 2) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Select your billing state so tax and the card fee go on your card.",
          });
        }
        if (!isStripeConnectReady(creator.userId)) {
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: "This creator has not connected a Stripe bank account yet.",
          });
        }
        try {
          const checkout = await createCreatorMarketplaceCheckout({
            buyerUserId,
            buyerEmail: ctx.user.email ?? "",
            creatorUserId: creator.userId,
            kind: "sale",
            subtotalCents: CREATOR_CHANNEL_CENTS,
            billingStateCode,
            productName: `Paid follow ${creator.displayName}`,
            successPath: "/messages?channel=paid",
            cancelPath: "/messages?channel=cancel",
            extraMetadata: { product: CREATOR_CHANNEL_PRODUCT },
          });
          return {
            mode: "checkout" as const,
            checkoutUrl: checkout.checkoutUrl,
            sessionId: checkout.sessionId,
            priceCents: CREATOR_CHANNEL_CENTS,
            creatorGetsCents: checkout.split.creatorCents,
            notice: `Follow stays free. This paid follow is ${formatSocialUsd(CREATOR_CHANNEL_CENTS)} for 30 days. They keep 85%. UR keeps 15%. Tax and the card fee are extra.`,
          };
        } catch (error) {
          mapServiceErrorToTrpc(error);
        }
      }

      assertSimulatedPurchaseAllowed();
      startPaidChannelSubscription({
        subscriberUserId: buyerUserId,
        creatorUserId: creator.userId,
        renew: true,
      });
      return {
        mode: "simulated" as const,
        priceCents: CREATOR_CHANNEL_CENTS,
        notice: `Practice mode. Paid follow is on for 30 days at ${formatSocialUsd(CREATOR_CHANNEL_CENTS)}.`,
        ...getMyCreatorAudienceStatus({
          fanUserId: buyerUserId,
          creatorUserId: creator.userId,
        }),
      };
    }),

  cancelPaidChannel: secureProcedure("social")
    .input(z.object({ creatorUserId: z.string().trim().min(1).max(80) }))
    .mutation(({ ctx, input }) => {
      cancelPaidChannelSubscription({
        subscriberUserId: String(ctx.user.id),
        creatorUserId: input.creatorUserId,
      });
      return getMyCreatorAudienceStatus({
        fanUserId: String(ctx.user.id),
        creatorUserId: input.creatorUserId,
      });
    }),

  creatorAudience: secureProcedure("social")
    .input(z.object({ creatorUserId: z.string().trim().min(1).max(80) }))
    .query(({ ctx, input }) =>
      getMyCreatorAudienceStatus({
        fanUserId: String(ctx.user.id),
        creatorUserId: input.creatorUserId,
      }),
    ),

  setRideAlong: secureProcedure("social")
    .input(z.object({ creatorUserId: z.string().min(1), rideAlongWithAi: z.boolean() }))
    .mutation(({ ctx, input }) =>
      setRideAlongPreference({
        subscriberUserId: String(ctx.user.id),
        creatorUserId: input.creatorUserId,
        rideAlongWithAi: input.rideAlongWithAi,
      }),
    ),

  myActivitySummary: secureProcedure("social").query(async ({ ctx }) => {
    const userId = String(ctx.user.id);
    const txStats = getTransactionStats(userId);
    const txs = listAllTransactions({ userId, limit: 10 });
    let loyaltyPoints = 0;
    try {
      const db = await import("../db");
      const record = await db.getLoyaltyPoints(ctx.user.id);
      loyaltyPoints = record?.totalPoints ?? 0;
    } catch {
      loyaltyPoints = 0;
    }
    const creatorProfile = getContentCreatorProfile(userId);
    const social = getSocialDashboard(userId);
    return {
      loyaltyPoints,
      transactionCount: txStats.totalTransactions,
      totalSpentOrEarnedCents: txStats.totalVolumeCents,
      recentTransactions: txs,
      friendCount: social.friends.length,
      subscriptionCount: social.subscriptions.length,
      subscriberCount: creatorProfile ? social.subscribers.length : 0,
      isCreator: Boolean(creatorProfile),
    };
  }),

  createVideoCall: secureProcedure("calls")
    .input(z.object({ friendUserId: z.string().trim().min(1).max(80) }))
    .mutation(async ({ ctx, input }) => {
      await assertUserIsAgeVerified(ctx.user.id);
      await ensureOwnerWelcomeFriendship({
        userId: String(ctx.user.id),
        email: ctx.user.email ?? "",
        displayName: ctx.user.name ?? "Friend",
      });
      const room = createVideoCall({
        callerUserId: String(ctx.user.id),
        calleeUserId: input.friendUserId,
        callerName: ctx.user.name ?? undefined,
      });
      ringCallee(room, ctx.user.name);
      return toPublicVideoCall(room);
    }),

  joinVideoCall: secureProcedure("calls")
    .input(z.object({ roomId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      await assertUserIsAgeVerified(ctx.user.id);
      return toPublicVideoCall(joinVideoCall({ roomId: input.roomId, userId: String(ctx.user.id) }));
    }),

  heartbeatVideoCall: secureProcedure("calls")
    .input(z.object({ roomId: z.string().uuid() }))
    .mutation(({ ctx, input }) =>
      toPublicVideoCall(heartbeatVideoCall({ roomId: input.roomId, userId: String(ctx.user.id) })),
    ),

  iceServers: secureProcedure("video")
    .input(z.object({ roomId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      requireLiveCallParticipant(input.roomId, String(ctx.user.id));
      return getIceServersForCall({ userId: String(ctx.user.id) });
    }),

  endVideoCall: secureProcedure("calls")
    .input(z.object({ roomId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const room = endVideoCall({ roomId: input.roomId, userId: String(ctx.user.id) });
      return settlePublicVideoCall(room);
    }),

  getVideoCall: secureProcedure("calls")
    .input(z.object({ roomId: z.string().uuid() }))
    .query(({ ctx, input }) => {
      const room = getVideoCallRoom(input.roomId);
      if (!room) return null;
      const userId = String(ctx.user.id);
      if (room.callerUserId !== userId && room.calleeUserId !== userId) return null;
      return toPublicVideoCall(room);
    }),

  incomingVideoCalls: secureProcedure("calls").query(({ ctx }) =>
    listIncomingCalls(String(ctx.user.id)).map(toPublicVideoCall),
  ),

  callRingPublicKey: secureProcedure("social").query(async () => ({
    publicKey: await readyCallRingPublicKey(),
  })),

  callNotices: secureProcedure("calls").query(async ({ ctx }) => listCallNotices(String(ctx.user.id))),

  dismissCallNotice: secureProcedure("calls")
    .input(z.object({ noticeId: z.string().trim().min(1).max(80) }))
    .mutation(({ ctx, input }) => {
      dismissCallNotice(String(ctx.user.id), input.noticeId);
      return { ok: true as const };
    }),

  registerCallRing: secureProcedure("social")
    .input(
      z.object({
        endpoint: z.string().trim().url().max(2000),
        keys: z.object({
          p256dh: z.string().trim().min(1).max(200),
          auth: z.string().trim().min(1).max(200),
        }),
      }),
    )
    .mutation(({ ctx, input }) => {
      if (!input.endpoint.startsWith("https://")) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Call alerts need a secure address." });
      }
      saveCallRingSubscription(String(ctx.user.id), input);
      return { ok: true as const };
    }),

  registerAppCallRing: secureProcedure("social")
    .input(z.object({ token: z.string().trim().min(20).max(200) }))
    .mutation(({ ctx, input }) => {
      if (!isAppCallToken(input.token)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "This phone cannot receive call cards yet." });
      }
      saveAppCallToken(String(ctx.user.id), input.token);
      return { ok: true as const };
    }),

  signalVideoOffer: secureProcedure("calls")
    .input(z.object({ roomId: z.string().uuid(), sdp: z.string().trim().min(1).max(50000) }))
    .mutation(async ({ ctx, input }) => {
      await assertUserIsAgeVerified(ctx.user.id);
      return toPublicVideoCall(setVideoOffer(input.roomId, String(ctx.user.id), input.sdp));
    }),

  signalVideoAnswer: secureProcedure("calls")
    .input(z.object({ roomId: z.string().uuid(), sdp: z.string().trim().min(1).max(50000) }))
    .mutation(async ({ ctx, input }) => {
      await assertUserIsAgeVerified(ctx.user.id);
      return toPublicVideoCall(setVideoAnswer(input.roomId, String(ctx.user.id), input.sdp));
    }),

  signalIceCandidate: secureProcedure("calls")
    .input(z.object({ roomId: z.string().uuid(), candidate: z.string().trim().min(1).max(8000) }))
    .mutation(async ({ ctx, input }) => {
      await assertUserIsAgeVerified(ctx.user.id);
      return toPublicVideoCall(
        addIceCandidate({
          roomId: input.roomId,
          userId: String(ctx.user.id),
          candidate: input.candidate,
        }),
      );
    }),

  creatorCallOffer: secureProcedure("social")
    .input(z.object({ creatorUserId: z.string().trim().min(1).max(80) }))
    .query(({ input }) => getCreatorCallOffer(input.creatorUserId)),

  buyCreatorCall: secureCheckoutProcedure("commerce")
    .input(
      z.object({
        creatorUserId: z.string().trim().min(1).max(80),
        clientPlatform: z.enum(["web", "native"]),
        acceptedNoRefund: acceptedNoRefundSchema,
        billingStateCode: z.string().trim().length(2).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await assertUserIsAgeVerified(ctx.user.id);
      const callerUserId = String(ctx.user.id);
      if (callerUserId === input.creatorUserId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "You cannot buy a call with yourself." });
      }
      const offer = getCreatorCallOffer(input.creatorUserId);
      if (!offer.enrolled || offer.priceCents == null) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "This creator has not set a 1-to-1 call price yet.",
        });
      }
      const priceError = creatorCallPriceError(offer.priceCents);
      if (priceError) {
        throw new TRPCError({ code: "BAD_REQUEST", message: priceError });
      }
      assertPaymentChannelAllowed({
        subtotalCents: offer.priceCents,
        clientPlatform: input.clientPlatform,
      });
      assertAndRecordNoRefundAck({
        userId: callerUserId,
        userEmail: ctx.user.email ?? undefined,
        sku: CREATOR_VIDEO_CALL_SKU,
        amountCents: offer.priceCents,
        acceptedNoRefund: true,
        ipAddress: ctx.ip,
      });

      const existing = getOpenCreatorCallTicket({
        buyerUserId: callerUserId,
        creatorUserId: input.creatorUserId,
      });
      if (existing) {
        const room = createCreatorVideoCall({
          callerUserId,
          creatorUserId: input.creatorUserId,
          callerName: ctx.user.name ?? undefined,
        });
        ringCallee(room, ctx.user.name);
        return {
          mode: "ready" as const,
          roomId: room.id,
          priceCents: offer.priceCents,
            notice: "Your card hold is ready. Connecting now.",
        };
      }

      if (!isSimulatedCommerceMode()) {
        if (getCommerceMode() !== "live") {
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: LIVE_CHECKOUT_UNAVAILABLE_NOTICE,
          });
        }
        const billingStateCode = input.billingStateCode?.trim().toUpperCase();
        if (!billingStateCode || billingStateCode.length !== 2) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Select your billing state so tax and the card fee go on your card.",
          });
        }
        if (!isStripeConnectReady(input.creatorUserId)) {
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: "This creator has not connected a Stripe bank account yet.",
          });
        }
        try {
          const checkout = await createCreatorMarketplaceCheckout({
            buyerUserId: callerUserId,
            buyerEmail: ctx.user.email ?? "",
            creatorUserId: input.creatorUserId,
            kind: "sale",
            subtotalCents: offer.priceCents,
            billingStateCode,
            productName: `1-to-1 video call with ${offer.displayName ?? "creator"}`,
            successPath: `/messages?creatorCall=paid&creator=${encodeURIComponent(input.creatorUserId)}`,
            cancelPath: "/messages?creatorCall=cancel",
            extraMetadata: { sku: CREATOR_VIDEO_CALL_SKU },
            captureMethod: "manual",
          });
          return {
            mode: "checkout" as const,
            checkoutUrl: checkout.checkoutUrl,
            sessionId: checkout.sessionId,
            priceCents: offer.priceCents,
            creatorGetsCents: checkout.split.creatorCents,
            platformFeeCents: checkout.split.platformFeeCents,
            notice: `Card hold only until you both connect. Charged after the call. They keep 85%. UR keeps 15%.`,
          };
        } catch (error) {
          mapServiceErrorToTrpc(error);
        }
      }

      assertSimulatedPurchaseAllowed();
      grantCreatorCallTicket({
        buyerUserId: callerUserId,
        creatorUserId: input.creatorUserId,
        priceCents: offer.priceCents,
        sourceTransactionId: `sim-call-${Date.now()}`,
        paymentIntentId: `sim_pi_${callerUserId}_${Date.now()}`,
      });
      const room = createCreatorVideoCall({
        callerUserId,
        creatorUserId: input.creatorUserId,
        callerName: ctx.user.name ?? undefined,
      });
      ringCallee(room, ctx.user.name);
      return {
        mode: "simulated" as const,
        roomId: room.id,
        priceCents: offer.priceCents,
        notice: `Card hold simulated. You are charged only after you both connect, timed to the millisecond.`,
      };
    }),

  startCreatorCall: secureProcedure("calls")
    .input(z.object({ creatorUserId: z.string().trim().min(1).max(80) }))
    .mutation(async ({ ctx, input }) => {
      await assertUserIsAgeVerified(ctx.user.id);
      const room = createCreatorVideoCall({
        callerUserId: String(ctx.user.id),
        creatorUserId: input.creatorUserId,
        callerName: ctx.user.name ?? undefined,
      });
      ringCallee(room, ctx.user.name);
      return toPublicVideoCall(room);
    }),

  mintCallAccess: secureProcedure("calls")
    .input(z.object({ roomId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      await assertUserIsAgeVerified(ctx.user.id);
      const userId = String(ctx.user.id);
      const room = requireLiveCallParticipant(input.roomId, userId);
      try {
        const token = issueCallAccessToken({ roomId: room.id, userId });
        const origin = getPlatformPublicOrigin();
        return {
          token,
          url: `${origin}/call/${room.id}#t=${encodeURIComponent(token)}`,
        };
      } catch (error) {
        mapServiceErrorToTrpc(error);
      }
    }),

  accessGetVideoCall: securePublicProcedure("calls")
    .input(z.object({ roomId: z.string().uuid(), token: z.string().trim().min(16).max(2000) }))
    .query(({ input }) => {
      const payload = requireCallAccess(input.roomId, input.token);
      const room = getVideoCallRoom(input.roomId);
      if (!room || (room.callerUserId !== payload.userId && room.calleeUserId !== payload.userId)) {
        return null;
      }
      return { ...toPublicVideoCall(room), isCaller: room.callerUserId === payload.userId };
    }),

  accessJoinVideoCall: securePublicProcedure("calls")
    .input(z.object({ roomId: z.string().uuid(), token: z.string().trim().min(16).max(2000) }))
    .mutation(({ input }) => {
      const payload = requireCallAccess(input.roomId, input.token);
      return toPublicVideoCall(joinVideoCall({ roomId: input.roomId, userId: payload.userId }));
    }),

  accessHeartbeatVideoCall: securePublicProcedure("calls")
    .input(z.object({ roomId: z.string().uuid(), token: z.string().trim().min(16).max(2000) }))
    .mutation(({ input }) => {
      const payload = requireCallAccess(input.roomId, input.token);
      return toPublicVideoCall(heartbeatVideoCall({ roomId: input.roomId, userId: payload.userId }));
    }),

  accessIceServers: securePublicProcedure("video")
    .input(z.object({ roomId: z.string().uuid(), token: z.string().trim().min(16).max(2000) }))
    .mutation(async ({ input }) => {
      const payload = requireCallAccess(input.roomId, input.token);
      requireLiveCallParticipant(input.roomId, payload.userId);
      return getIceServersForCall({ userId: payload.userId });
    }),

  accessEndVideoCall: securePublicProcedure("calls")
    .input(z.object({ roomId: z.string().uuid(), token: z.string().trim().min(16).max(2000) }))
    .mutation(async ({ input }) => {
      const payload = requireCallAccess(input.roomId, input.token);
      const room = endVideoCall({ roomId: input.roomId, userId: payload.userId });
      return settlePublicVideoCall(room);
    }),

  accessSignalVideoOffer: securePublicProcedure("calls")
    .input(
      z.object({
        roomId: z.string().uuid(),
        token: z.string().trim().min(16).max(2000),
        sdp: z.string().trim().min(1).max(50000),
      }),
    )
    .mutation(({ input }) => {
      const payload = requireCallAccess(input.roomId, input.token);
      return toPublicVideoCall(setVideoOffer(input.roomId, payload.userId, input.sdp));
    }),

  accessSignalVideoAnswer: securePublicProcedure("calls")
    .input(
      z.object({
        roomId: z.string().uuid(),
        token: z.string().trim().min(16).max(2000),
        sdp: z.string().trim().min(1).max(50000),
      }),
    )
    .mutation(({ input }) => {
      const payload = requireCallAccess(input.roomId, input.token);
      return toPublicVideoCall(setVideoAnswer(input.roomId, payload.userId, input.sdp));
    }),

  accessSignalIceCandidate: securePublicProcedure("calls")
    .input(
      z.object({
        roomId: z.string().uuid(),
        token: z.string().trim().min(16).max(2000),
        candidate: z.string().trim().min(1).max(8000),
      }),
    )
    .mutation(({ input }) => {
      const payload = requireCallAccess(input.roomId, input.token);
      return toPublicVideoCall(
        addIceCandidate({
          roomId: input.roomId,
          userId: payload.userId,
          candidate: input.candidate,
        }),
      );
    }),

  // ── Public feed (Facebook / TikTok-style free posts) ──

  feed: secureProcedure("social")
    .input(
      z
        .object({
          sort: z.enum(["latest", "top", "friends", "forYou"]).optional(),
          hashtag: z.string().max(64).optional(),
          authorUserId: z.string().optional(),
          limit: z.number().int().min(1).max(50).optional(),
          cursor: z.string().optional(),
          publicOnly: z.boolean().optional(),
        })
        .optional(),
    )
    .query(({ ctx, input }) =>
      getFeed({
        viewerUserId: socialUser(ctx),
        sort: input?.sort ?? "forYou",
        hashtag: input?.hashtag,
        authorUserId: input?.authorUserId,
        interests: getMemberInterests(socialUser(ctx)),
        limit: input?.limit,
        cursor: input?.cursor,
        publicOnly: input?.publicOnly,
      }),
    ),

  trendingHashtags: secureProcedure("social").query(() => getTrendingHashtags()),

  interestChoices: secureProcedure("social").query(() => listMemberInterestChoices()),

  myInterests: secureProcedure("social").query(({ ctx }) => ({
    interests: getMemberInterests(socialUser(ctx)),
  })),

  saveInterests: secureProcedure("social")
    .input(
      z.object({
        interests: z.array(z.enum(MEMBER_INTEREST_IDS)).min(1).max(5),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await assertUserIsAgeVerified(ctx.user.id);
      return saveMemberInterests(socialUser(ctx), input.interests);
    }),

  feedStats: secureProcedure("social").query(({ ctx }) => getFeedStats(socialUser(ctx))),

  myProfile: secureProcedure("social").query(({ ctx }) => {
    const userId = socialUser(ctx);
    return getSocialProfile(userId);
  }),

  updateProfile: secureProcedure("social")
    .input(z.object({ bio: z.string().max(280).optional(), displayName: z.string().max(80).optional() }))
    .mutation(async ({ ctx, input }) => {
      await assertUserIsAgeVerified(ctx.user.id);
      const userId = socialUser(ctx);
      const existing = getSocialProfile(userId);
      return upsertSocialProfile({
        userId,
        email: ctx.user.email ?? "",
        displayName: input.displayName?.trim() || existing?.displayName || ctx.user.name || "User",
        bio: input.bio,
      });
    }),

  createPost: secureProcedure("social")
    .input(createPostInputSchema)
    .mutation(async ({ ctx, input }) => {
      await assertUserIsAgeVerified(ctx.user.id);
      requireWorldAccess(ctx);
      const userId = socialUser(ctx);
      assertMemberCanPublish(userId);
      await refuseNudityContent({
        parts: [input.body, input.imageUrl, input.videoUrl, input.linkUrl],
        channel: "post",
        senderUserId: userId,
        senderEmail: ctx.user.email ?? null,
        senderName: ctx.user.name ?? null,
        senderIp: ctx.ip,
        userAgent: requestUserAgent(ctx.req.headers),
        senderIsOwner: ctx.isPlatformOwner,
      });
      const { flag } = await recordAndMonitorCommunication({
        channel: "social_post",
        userId,
        userEmail: ctx.user.email ?? undefined,
        original: input.body,
        isPlatformOwner: ctx.isPlatformOwner,
      });
      throwIfWorldFlagged(flag);
      const post = createFeedPost({
        authorUserId: userId,
        authorEmail: ctx.user.email ?? "",
        authorName: resolveCreatorDisplayName(userId, ctx.user.name ?? "User"),
        body: input.body,
        imageUrl: input.imageUrl,
        videoUrl: input.videoUrl,
        linkUrl: input.linkUrl,
        visibility: input.visibility,
        aiAssisted: input.aiAssisted,
        contentRightsMode: input.contentRightsMode,
        rightsConfirmed: input.rightsConfirmed === true,
        attributionSourceName: input.attributionSourceName,
        attributionSourceUrl: input.attributionSourceUrl,
        licenseType: input.licenseType,
      });
      const loyalty = awardSocialPostPoints(socialUser(ctx));
      notifyFriendsOfPost({
        authorUserId: userId,
        authorName: post.authorName,
        visibility: post.visibility,
      });
      return { ...post, loyaltyPointsAwarded: loyalty.points };
    }),

  pinPost: secureCheckoutProcedure("social")
    .input(
      z.object({
        postId: z.string().uuid(),
        clientPlatform: z.enum(["web", "native"]),
        acceptedNoRefund: acceptedNoRefundSchema,
        billingStateCode: z.string().trim().length(2).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const buyerUserId = String(ctx.user.id);
      assertCanPinPost(input.postId, buyerUserId);
      assertPaymentChannelAllowed({
        subtotalCents: FEED_PIN_CENTS,
        clientPlatform: input.clientPlatform,
      });
      assertAndRecordNoRefundAck({
        userId: buyerUserId,
        userEmail: ctx.user.email ?? undefined,
        sku: FEED_PIN_KIND,
        amountCents: FEED_PIN_CENTS,
        acceptedNoRefund: true,
        ipAddress: ctx.ip,
      });
      if (!isSimulatedCommerceMode()) {
        const billingStateCode = input.billingStateCode?.trim().toUpperCase();
        if (!billingStateCode || billingStateCode.length !== 2) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Select your billing state so tax and the card fee go on your card.",
          });
        }
      }
      const redirect = await redirectToLiveCheckout({
        userId: buyerUserId,
        userEmail: ctx.user.email ?? "",
        productName: "Pin a post for 24 hours",
        description: "Your post stays at the top of the UR feed for 24 hours. This fee stays with UR. Tax and the card fee are extra.",
        priceCents: FEED_PIN_CENTS,
        billingStateCode: input.billingStateCode,
        successPath: "/messages?pin=paid",
        cancelPath: "/messages?pin=cancel",
        metadata: { kind: FEED_PIN_KIND, postId: input.postId },
      });
      if (redirect) return { ...redirect, priceCents: FEED_PIN_CENTS };
      assertSimulatedPurchaseAllowed();
      const pin = grantFeedPin({ postId: input.postId, buyerUserId });
      return {
        mode: "simulated" as const,
        priceCents: FEED_PIN_CENTS,
        expiresAt: pin.expiresAt,
        notice: `Pinned for 24 hours in practice mode. ${formatSocialUsd(FEED_PIN_CENTS)} stays with UR.`,
      };
    }),

  deletePost: secureProcedure("social")
    .input(z.object({ postId: z.string().uuid() }))
    .mutation(({ ctx, input }) => {
      deleteFeedPost({ postId: input.postId, userId: socialUser(ctx) });
      return { deleted: true as const };
    }),

  toggleLike: secureProcedure("social")
    .input(z.object({ postId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      await assertUserIsAgeVerified(ctx.user.id);
      return togglePostLike({ postId: input.postId, userId: socialUser(ctx) });
    }),

  reactWithStamp: secureProcedure("stamps")
    .input(
      z.object({
        postId: z.string().trim().uuid(),
        instanceId: z.string().trim().uuid(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await assertUserIsAgeVerified(ctx.user.id);
      requireWorldAccess(ctx);
      return reactToPostWithStamp({
        postId: input.postId,
        userId: socialUser(ctx),
        displayName: ctx.user.name ?? undefined,
        instanceId: input.instanceId,
      });
    }),

  addComment: secureProcedure("social")
    .input(z.object({ postId: z.string().uuid(), body: z.string().min(1).max(1000) }))
    .mutation(async ({ ctx, input }) => {
      await assertUserIsAgeVerified(ctx.user.id);
      requireWorldAccess(ctx);
      const userId = socialUser(ctx);
      const { flag } = await recordAndMonitorCommunication({
        channel: "social_post",
        userId,
        userEmail: ctx.user.email ?? undefined,
        original: input.body,
        isPlatformOwner: ctx.isPlatformOwner,
      });
      throwIfWorldFlagged(flag);
      return addPostComment({
        postId: input.postId,
        authorUserId: userId,
        authorName: resolveCreatorDisplayName(userId, ctx.user.name ?? "User"),
        body: input.body,
      });
    }),

  listComments: secureProcedure("social")
    .input(z.object({ postId: z.string().uuid(), limit: z.number().int().min(1).max(100).optional() }))
    .query(({ ctx, input }) => listPostComments(input.postId, input.limit, socialUser(ctx))),

  sharePost: secureProcedure("social")
    .input(z.object({ postId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      await assertUserIsAgeVerified(ctx.user.id);
      return recordPostShare(input.postId);
    }),

  rateVideo: secureProcedure("social")
    .input(
      z.object({
        postId: z.string().uuid(),
        stars: z.number().int().min(1).max(5),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await assertUserIsAgeVerified(ctx.user.id);
      assertVideoPostForRating(input.postId, socialUser(ctx));
      return rateVideo({
        contentId: input.postId,
        kind: "social_video",
        userId: socialUser(ctx),
        stars: input.stars,
      });
    }),

  // ── Social Post Assistant (AI subscription for basic users) ──

  postAssistantStatus: secureProcedure("social").query(({ ctx }) =>
    getSocialPostAssistantStatus(String(ctx.user.id), ctx.isPlatformOwner),
  ),

  purchasePostAssistant: secureProcedure("social")
    .input(z.object({ plan: z.enum(["day", "week", "month", "year"]) }))
    .mutation(({ ctx, input }) =>
      purchaseSocialPostAssistant({
        userId: String(ctx.user.id),
        userEmail: ctx.user.email ?? "",
        plan: input.plan as PostAssistantPlan,
      }),
    ),

  assistPostDraft: secureProcedure("social")
    .input(
      z.object({
        prompt: z.string().min(1).max(500),
        tone: z.enum(["casual", "funny", "heartfelt", "professional", "hype", "question"]).optional(),
      }),
    )
    .mutation(({ ctx, input }) =>
      generateSocialPostDraft({
        userId: String(ctx.user.id),
        userName: ctx.user.name ?? "User",
        prompt: input.prompt,
        tone: input.tone as PostTone | undefined,
        isPlatformOwner: ctx.isPlatformOwner,
      }),
    ),
});
