import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { ownerProcedure, router, secureCheckoutProcedure, secureProcedure } from "../_core/trpc";
import { assertSectionEnabledForRequest } from "../_core/platform-section-guard";
import { assertAiEntitled } from "../_core/access-entitlements";
import { sanitizeUserText } from "../_core/input-sanitize";
import { mapServiceErrorToTrpc } from "../_core/service-errors";
import { billingStateSchema } from "../../lib/billing-state-schema";
import { acceptedNoRefundSchema, assertAndRecordNoRefundAck } from "../_core/conduct-ledger-service";
import {
  assertPaymentChannelAllowed,
  assertSimulatedPurchaseAllowed,
  paymentChannelNote,
} from "../_core/payment-channel-guard";
import { redirectToLiveCheckout } from "../_core/platform-checkout";
import { GAME_IDEA_MAX } from "../../lib/match3-game-spec";
import {
  GAME_EXTRA_MOVES_CENTS,
  GAME_EXTRA_MOVES_COUNT,
  extraMovesLabel,
} from "../../lib/games-pricing";
import { serializeGamePack } from "../../lib/game-pack";
import {
  assertCanPlayGames,
  claimExtraMoves,
  getGamesAccess,
  grantExtraMoves,
} from "../_core/games-access-service";
import {
  buildWeeklyReview,
  getPublicOrOwnedGame,
  getWeeklySlot,
  listMemberDrafts,
  listPublicGames,
  publishOwnerSpec,
  publishWeeklyReview,
  saveMemberDraft,
} from "../_core/games-catalog-service";
import { buildPlayableSpecFromIdea } from "../_core/game-forge-spec-service";
import {
  askOwnerToPublishWebsite,
  createWebsiteDraftForPerson,
  listWebsiteRequestsForOwner,
  listWebsiteRequestsForUser,
  ownerReviewWebsiteRequest,
} from "../_core/website-request-service";
import {
  approveNextPublicGame,
  dismissWaitingGameIdea,
  getGameBuildControl,
  queueWaitingGameIdea,
  setGameBuildingEnabled,
} from "../_core/game-build-control-service";
import {
  getTableGamesUi,
  loadOrStartTableGame,
  loadTableGameForViewer,
  playTableGameAction,
  saveTableGamesUi,
  saveTableGameView,
} from "../_core/table-games-service";
import {
  acceptTableInvite,
  assertCanSeeTable,
  declineTableInvite,
  inviteFriendToTable,
  listInviteFriends,
  listInvitesForUser,
  viewForUser,
} from "../_core/table-invite-service";
import {
  gamesPageTabSchema,
  tableGameActionSchema,
  tableGameIdSchema,
  tableViewSchema,
} from "../../lib/table-games/save-schema";
import { TABLE_GAME_RULES } from "../../lib/table-games/rules";
import {
  FREE_TABLE_AVATARS,
  TABLE_AVATAR_PRICE_CENTS,
  tableAvatarPriceLabel,
} from "../../lib/table-games/avatars";
import {
  generateShopAvatarsForOwner,
  getSeatLook,
  grantBoughtTableAvatar,
  listOwnedAvatars,
  listShopAvatars,
  saveOwnSeatLook,
  seatLookView,
} from "../_core/table-seat-look-service";

const clientPlatformSchema = z.enum(["web", "native"]);
const SITE_BRIEF_MAX = 400;

function gamesGate(isPlatformOwner: boolean): void {
  assertSectionEnabledForRequest("games", isPlatformOwner);
}

export const gamesRouter = router({
  catalog: secureProcedure("games").query(({ ctx }) => {
    gamesGate(ctx.isPlatformOwner);
    const access = getGamesAccess({
      userId: String(ctx.user.id),
      email: ctx.user.email,
      isPlatformOwner: ctx.isPlatformOwner,
    });
    return {
      games: listPublicGames(),
      drafts: access.canPlay ? listMemberDrafts(String(ctx.user.id)) : [],
      access,
      weekly: ctx.isPlatformOwner ? getWeeklySlot() : null,
      buildControl: ctx.isPlatformOwner ? getGameBuildControl() : null,
    };
  }),

  buildControl: ownerProcedure.query(() => getGameBuildControl()),

  setBuildingEnabled: ownerProcedure
    .input(z.object({ enabled: z.boolean() }))
    .mutation(({ input }) => setGameBuildingEnabled(input.enabled)),

  approveNextGame: ownerProcedure.mutation(() => approveNextPublicGame()),

  queueGameIdea: ownerProcedure
    .input(z.object({ idea: z.string().trim().min(8).max(GAME_IDEA_MAX) }))
    .mutation(({ input }) => queueWaitingGameIdea(input.idea)),

  dismissWaitingIdea: ownerProcedure
    .input(z.object({ id: z.string().trim().min(4).max(64) }))
    .mutation(({ input }) => dismissWaitingGameIdea(input.id)),

  getPack: secureProcedure("games")
    .input(z.object({ gameId: z.string().trim().min(3).max(64) }))
    .query(({ ctx, input }) => {
      gamesGate(ctx.isPlatformOwner);
      assertCanPlayGames({
        userId: String(ctx.user.id),
        email: ctx.user.email,
        isPlatformOwner: ctx.isPlatformOwner,
      });
      const spec = getPublicOrOwnedGame({
        gameId: input.gameId,
        userId: String(ctx.user.id),
        isPlatformOwner: ctx.isPlatformOwner,
      });
      return { spec, packJson: serializeGamePack(spec) };
    }),

  play: secureProcedure("games")
    .input(z.object({ gameId: z.string().trim().min(3).max(64) }))
    .query(({ ctx, input }) => {
      gamesGate(ctx.isPlatformOwner);
      const access = assertCanPlayGames({
        userId: String(ctx.user.id),
        email: ctx.user.email,
        isPlatformOwner: ctx.isPlatformOwner,
      });
      const spec = getPublicOrOwnedGame({
        gameId: input.gameId,
        userId: String(ctx.user.id),
        isPlatformOwner: ctx.isPlatformOwner,
      });
      return { spec, extraMoves: access.extraMoves };
    }),

  buildPrivate: secureProcedure("games")
    .input(z.object({ idea: z.string().trim().min(8).max(GAME_IDEA_MAX) }))
    .mutation(async ({ ctx, input }) => {
      gamesGate(ctx.isPlatformOwner);
      assertCanPlayGames({
        userId: String(ctx.user.id),
        email: ctx.user.email,
        isPlatformOwner: ctx.isPlatformOwner,
      });
      try {
        const spec = await buildPlayableSpecFromIdea({
          idea: input.idea,
          origin: "member",
          isPlatformOwner: ctx.isPlatformOwner,
        });
        return saveMemberDraft({ userId: String(ctx.user.id), spec });
      } catch (error) {
        mapServiceErrorToTrpc(error);
      }
    }),

  buildThisWeek: ownerProcedure
    .input(z.object({ idea: z.string().trim().min(8).max(GAME_IDEA_MAX) }))
    .mutation(async ({ ctx, input }) => {
      gamesGate(true);
      try {
        const ready = getGameBuildControl();
        if (!ready.buildingEnabled || !ready.approvedNext) {
          const control = queueWaitingGameIdea(input.idea);
          return {
            queued: true as const,
            control,
            message:
              "Saved in Waiting. Turn building on and approve the next game, then build. The trial stays playable.",
          };
        }
        const built = await buildWeeklyReview({
          ownerUserId: String(ctx.user.id),
          idea: input.idea,
        });
        return { queued: false as const, ...built, control: getGameBuildControl() };
      } catch (error) {
        mapServiceErrorToTrpc(error);
      }
    }),

  publishThisWeek: ownerProcedure.mutation(({ ctx }) => {
    gamesGate(true);
    return publishWeeklyReview({ ownerUserId: String(ctx.user.id) });
  }),

  publishSpec: ownerProcedure
    .input(z.object({ specJson: z.string().trim().min(8).max(4000) }))
    .mutation(({ ctx, input }) => {
      gamesGate(true);
      let raw: unknown;
      try {
        raw = JSON.parse(input.specJson);
      } catch {
        throw new TRPCError({ code: "BAD_REQUEST", message: "That spec could not be read." });
      }
      return publishOwnerSpec({
        ownerUserId: String(ctx.user.id),
        spec: raw as Parameters<typeof publishOwnerSpec>[0]["spec"],
      });
    }),

  buyExtraMoves: secureCheckoutProcedure("games")
    .input(
      z.object({
        stateCode: billingStateSchema,
        clientPlatform: clientPlatformSchema,
        acceptedNoRefund: acceptedNoRefundSchema,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      gamesGate(ctx.isPlatformOwner);
      assertCanPlayGames({
        userId: String(ctx.user.id),
        email: ctx.user.email,
        isPlatformOwner: ctx.isPlatformOwner,
      });
      try {
        const userId = String(ctx.user.id);
        const priceCents = GAME_EXTRA_MOVES_CENTS;
        if (ctx.isPlatformOwner) {
          const extraMoves = grantExtraMoves(userId);
          return {
            ok: true as const,
            complimentary: true,
            extraMoves,
            message: "Owner complimentary extra moves. No card charged.",
          };
        }
        const liveCheckout = await redirectToLiveCheckout({
          userId,
          userEmail: ctx.user.email ?? "",
          productName: extraMovesLabel(),
          description: `${GAME_EXTRA_MOVES_COUNT} extra moves for UR Glow. Same $1 website checkout already on UR.`,
          priceCents,
          billingStateCode: input.stateCode,
          successPath: "/games?paid=1",
          cancelPath: "/games?paid=0",
          metadata: {
            kind: "game_extra_moves",
            priceCents: String(priceCents),
          },
        });
        if (liveCheckout) return { ok: true as const, ...liveCheckout };
        assertSimulatedPurchaseAllowed();
        assertPaymentChannelAllowed({
          subtotalCents: priceCents,
          clientPlatform: input.clientPlatform,
        });
        assertAndRecordNoRefundAck({
          userId,
          userEmail: ctx.user.email ?? undefined,
          sku: "game.extra_moves",
          amountCents: priceCents,
          acceptedNoRefund: true,
          ipAddress: ctx.ip,
        });
        const extraMoves = grantExtraMoves(userId);
        return {
          ok: true as const,
          complimentary: false,
          extraMoves,
          message: `${extraMovesLabel()} added.`,
          paymentChannel: paymentChannelNote(priceCents),
        };
      } catch (error) {
        mapServiceErrorToTrpc(error);
      }
    }),

  useExtraMoves: secureProcedure("games").mutation(({ ctx }) => {
    gamesGate(ctx.isPlatformOwner);
    assertCanPlayGames({
      userId: String(ctx.user.id),
      email: ctx.user.email,
      isPlatformOwner: ctx.isPlatformOwner,
    });
    const added = claimExtraMoves(String(ctx.user.id));
    return { added };
  }),

  requestWebsite: secureProcedure("games")
    .input(z.object({ brief: z.string().trim().min(12).max(SITE_BRIEF_MAX) }))
    .mutation(async ({ ctx, input }) => {
      assertSectionEnabledForRequest("forge_sandbox", ctx.isPlatformOwner);
      assertAiEntitled({
        userId: ctx.user.id,
        email: ctx.user.email,
        isPlatformOwner: ctx.isPlatformOwner,
        feature: "ai_sandbox",
        creatorId: "ai-coder-001",
      });
      try {
        return await createWebsiteDraftForPerson({
          userId: String(ctx.user.id),
          isPlatformOwner: ctx.isPlatformOwner,
          brief: sanitizeUserText(input.brief, SITE_BRIEF_MAX),
        });
      } catch (error) {
        mapServiceErrorToTrpc(error);
      }
    }),

  myWebsiteRequests: secureProcedure("games").query(({ ctx }) => {
    return listWebsiteRequestsForUser(String(ctx.user.id));
  }),

  askOwnerToPublishWebsite: secureProcedure("games")
    .input(z.object({ requestId: z.string().trim().min(6).max(64) }))
    .mutation(({ ctx, input }) =>
      askOwnerToPublishWebsite({ userId: String(ctx.user.id), requestId: input.requestId }),
    ),

  listWebsiteRequests: ownerProcedure.query(() => listWebsiteRequestsForOwner()),

  reviewWebsiteRequest: ownerProcedure
    .input(z.object({ requestId: z.string().trim().min(6).max(64), approve: z.boolean() }))
    .mutation(({ input }) => ownerReviewWebsiteRequest(input)),

  tableSession: secureProcedure("games").query(({ ctx }) => {
    gamesGate(ctx.isPlatformOwner);
    assertCanPlayGames({
      userId: String(ctx.user.id),
      email: ctx.user.email,
      isPlatformOwner: ctx.isPlatformOwner,
    });
    return getTableGamesUi(String(ctx.user.id));
  }),

  saveTableTab: secureProcedure("games")
    .input(z.object({ selectedTab: gamesPageTabSchema }))
    .mutation(({ ctx, input }) => {
      gamesGate(ctx.isPlatformOwner);
      assertCanPlayGames({
        userId: String(ctx.user.id),
        email: ctx.user.email,
        isPlatformOwner: ctx.isPlatformOwner,
      });
      return saveTableGamesUi(String(ctx.user.id), input.selectedTab);
    }),

  loadTableGame: secureProcedure("games")
    .input(z.object({ gameId: tableGameIdSchema }))
    .query(({ ctx, input }) => {
      gamesGate(ctx.isPlatformOwner);
      assertCanPlayGames({
        userId: String(ctx.user.id),
        email: ctx.user.email,
        isPlatformOwner: ctx.isPlatformOwner,
      });
      const saved = loadTableGameForViewer(String(ctx.user.id), input.gameId);
      return {
        gameId: input.gameId,
        tableId: saved.tableId,
        mySeat: saved.mySeat,
        seats: saved.seats,
        state: saved.state,
        viewTab: saved.viewTab,
        rules: TABLE_GAME_RULES[input.gameId],
        invites: listInvitesForUser(String(ctx.user.id))
          .filter((row) => row.gameId === input.gameId)
          .map((row) => ({ ...row, incoming: row.toUserId === String(ctx.user.id) })),
        friends: listInviteFriends(String(ctx.user.id)),
        updatedAt: saved.updatedAt,
      };
    }),

  saveTableView: secureProcedure("games")
    .input(z.object({ gameId: tableGameIdSchema, viewTab: tableViewSchema }))
    .mutation(({ ctx, input }) => {
      gamesGate(ctx.isPlatformOwner);
      assertCanPlayGames({
        userId: String(ctx.user.id),
        email: ctx.user.email,
        isPlatformOwner: ctx.isPlatformOwner,
      });
      const saved = saveTableGameView(String(ctx.user.id), input.gameId, input.viewTab);
      return { gameId: input.gameId, viewTab: saved.viewTab, updatedAt: saved.updatedAt };
    }),

  playTableGame: secureProcedure("games")
    .input(z.object({ gameId: tableGameIdSchema, action: tableGameActionSchema }))
    .mutation(({ ctx, input }) => {
      gamesGate(ctx.isPlatformOwner);
      assertCanPlayGames({
        userId: String(ctx.user.id),
        email: ctx.user.email,
        isPlatformOwner: ctx.isPlatformOwner,
      });
      const saved = playTableGameAction(String(ctx.user.id), input.gameId, input.action);
      const view = loadTableGameForViewer(String(ctx.user.id), input.gameId);
      return {
        gameId: input.gameId,
        tableId: view.tableId,
        mySeat: view.mySeat,
        seats: view.seats,
        state: view.state,
        viewTab: saved.viewTab,
        rules: TABLE_GAME_RULES[input.gameId],
        invites: listInvitesForUser(String(ctx.user.id))
          .filter((row) => row.gameId === input.gameId)
          .map((row) => ({ ...row, incoming: row.toUserId === String(ctx.user.id) })),
        friends: listInviteFriends(String(ctx.user.id)),
        updatedAt: saved.updatedAt,
      };
    }),

  inviteTableFriend: secureProcedure("games")
    .input(z.object({ gameId: tableGameIdSchema, friendUserId: z.string().trim().min(1).max(128) }))
    .mutation(({ ctx, input }) => {
      gamesGate(ctx.isPlatformOwner);
      assertCanPlayGames({
        userId: String(ctx.user.id),
        email: ctx.user.email,
        isPlatformOwner: ctx.isPlatformOwner,
      });
      const userId = String(ctx.user.id);
      const current = loadOrStartTableGame(userId, input.gameId);
      const result = inviteFriendToTable({
        userId,
        userName: sanitizeUserText(ctx.user.name || ctx.user.email || "Player", 80),
        gameId: input.gameId,
        friendUserId: sanitizeUserText(input.friendUserId, 128),
        state: current.state,
        viewTab: current.viewTab,
      });
      return { invite: result.invite, tableId: result.table.id };
    }),

  acceptTableInvite: secureProcedure("games")
    .input(z.object({ inviteId: z.string().trim().min(8).max(64) }))
    .mutation(({ ctx, input }) => {
      gamesGate(ctx.isPlatformOwner);
      assertCanPlayGames({
        userId: String(ctx.user.id),
        email: ctx.user.email,
        isPlatformOwner: ctx.isPlatformOwner,
      });
      const table = acceptTableInvite(
        String(ctx.user.id),
        input.inviteId,
        sanitizeUserText(ctx.user.name || ctx.user.email || "Friend", 80),
      );
      return viewForUser(table, String(ctx.user.id));
    }),

  declineTableInvite: secureProcedure("games")
    .input(z.object({ inviteId: z.string().trim().min(8).max(64) }))
    .mutation(({ ctx, input }) => {
      gamesGate(ctx.isPlatformOwner);
      assertCanPlayGames({
        userId: String(ctx.user.id),
        email: ctx.user.email,
        isPlatformOwner: ctx.isPlatformOwner,
      });
      return declineTableInvite(String(ctx.user.id), input.inviteId);
    }),

  loadSharedTable: secureProcedure("games")
    .input(z.object({ tableId: z.string().trim().min(8).max(64) }))
    .query(({ ctx, input }) => {
      gamesGate(ctx.isPlatformOwner);
      assertCanPlayGames({
        userId: String(ctx.user.id),
        email: ctx.user.email,
        isPlatformOwner: ctx.isPlatformOwner,
      });
      const table = assertCanSeeTable(String(ctx.user.id), input.tableId);
      return viewForUser(table, String(ctx.user.id));
    }),

  tableSeatLook: secureProcedure("games").query(({ ctx }) => {
    gamesGate(ctx.isPlatformOwner);
    assertCanPlayGames({
      userId: String(ctx.user.id),
      email: ctx.user.email,
      isPlatformOwner: ctx.isPlatformOwner,
    });
    const userId = String(ctx.user.id);
    const look = getSeatLook(userId);
    return {
      look,
      view: seatLookView(userId),
      needsPick: !look.chosen,
      freeAvatars: FREE_TABLE_AVATARS,
      shop: listShopAvatars(),
      owned: listOwnedAvatars(userId),
      priceCents: TABLE_AVATAR_PRICE_CENTS,
      priceLabel: tableAvatarPriceLabel(),
    };
  }),

  saveTableSeatLook: secureProcedure("games")
    .input(
      z.object({
        kind: z.enum(["photo", "free", "shop"]),
        photoUrl: z.string().trim().max(400).optional(),
        avatarId: z.string().trim().max(64).optional(),
      }),
    )
    .mutation(({ ctx, input }) => {
      gamesGate(ctx.isPlatformOwner);
      assertCanPlayGames({
        userId: String(ctx.user.id),
        email: ctx.user.email,
        isPlatformOwner: ctx.isPlatformOwner,
      });
      return saveOwnSeatLook(String(ctx.user.id), input);
    }),

  buyTableAvatar: secureCheckoutProcedure("games")
    .input(
      z.object({
        avatarId: z.string().trim().min(1).max(64),
        stateCode: billingStateSchema,
        clientPlatform: clientPlatformSchema,
        acceptedNoRefund: acceptedNoRefundSchema,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      gamesGate(ctx.isPlatformOwner);
      assertCanPlayGames({
        userId: String(ctx.user.id),
        email: ctx.user.email,
        isPlatformOwner: ctx.isPlatformOwner,
      });
      try {
        const userId = String(ctx.user.id);
        const listed = listShopAvatars().find((row) => row.id === input.avatarId);
        if (!listed) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "That shop avatar is not for sale now." });
        }
        if (ctx.isPlatformOwner) {
          const owned = grantBoughtTableAvatar(userId, listed.id);
          saveOwnSeatLook(userId, { kind: "shop", avatarId: listed.id });
          return { ok: true as const, complimentary: true, owned, message: "Owner complimentary table avatar." };
        }
        const liveCheckout = await redirectToLiveCheckout({
          userId,
          userEmail: ctx.user.email ?? "",
          productName: listed.name,
          description: `UR table avatar. Same $1 website checkout as extra UR Glow moves.`,
          priceCents: TABLE_AVATAR_PRICE_CENTS,
          billingStateCode: input.stateCode,
          successPath: "/games?paid=1",
          cancelPath: "/games?paid=0",
          metadata: {
            kind: "table_avatar",
            avatarId: listed.id,
            priceCents: String(TABLE_AVATAR_PRICE_CENTS),
          },
        });
        if (liveCheckout) return { ok: true as const, ...liveCheckout };
        assertSimulatedPurchaseAllowed();
        assertPaymentChannelAllowed({
          subtotalCents: TABLE_AVATAR_PRICE_CENTS,
          clientPlatform: input.clientPlatform,
        });
        assertAndRecordNoRefundAck({
          userId,
          userEmail: ctx.user.email ?? undefined,
          sku: "game.table_avatar",
          amountCents: TABLE_AVATAR_PRICE_CENTS,
          acceptedNoRefund: true,
          ipAddress: ctx.ip,
        });
        const owned = grantBoughtTableAvatar(userId, listed.id);
        saveOwnSeatLook(userId, { kind: "shop", avatarId: listed.id });
        return {
          ok: true as const,
          complimentary: false,
          owned,
          message: `${listed.name} is yours.`,
          paymentChannel: paymentChannelNote(TABLE_AVATAR_PRICE_CENTS),
        };
      } catch (error) {
        mapServiceErrorToTrpc(error);
      }
    }),

  generateTableAvatars: ownerProcedure.mutation(async () => {
    try {
      const shop = await generateShopAvatarsForOwner();
      return { shop, message: "A new table avatar set is in the shop." };
    } catch (error) {
      mapServiceErrorToTrpc(error);
    }
  }),

  tableAvatarShop: ownerProcedure.query(() => ({
    shop: listShopAvatars(),
    priceCents: TABLE_AVATAR_PRICE_CENTS,
    priceLabel: tableAvatarPriceLabel(),
  })),
});
