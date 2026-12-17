import { TRPCError } from "@trpc/server";
import { assertNoAiTakeoverInMessage } from "./ai-control";
import { assertMissionUseAllowed } from "./ai-mission-use";
import {
  buildCreatorSystemPrompt,
  getCreatorAi,
  isCreatorAiId,
  isPlatformAiRole,
} from "./ai-creator-registry";
import { assertUserCanUseAi, enforceAiGuardrails } from "./ai-guardrails";
import { assertUserIsAgeVerified } from "./age-kyc-service";
import { assertConductAccepted } from "./conduct-ledger-service";
import {
  assertNotUnderWorldReview,
  getNativeLanguage,
  recordAndMonitorCommunication,
} from "./world-monitor-service";
import {
  assertMessageWithinAiRole,
  sanitizeAiReplyForRole,
} from "./ai-roles";
import { sanitizeChatAttachments, type SanitizedChatAttachment } from "./chat-attachment-service";
import { withChatVisionInstruction } from "./chat-vision-prompt";
import { getHiveCapabilities, shouldRunWebSearch } from "./ai-hive-capabilities";
import { type ChatSearchCitation } from "../../lib/chat-attachment-types";
import { reviewChatUpload } from "./chat-upload-safety";
import { VISION_UPLOAD_MESSAGE_UNITS } from "../../lib/usage-caps-catalog";
import {
  buildHiveEnhancedSystemPrompt,
  isComplexHiveProblem,
  recordHiveInteraction,
  runHiveConsultation,
} from "./ai-hive-orchestrator";
import { recordUserActivity } from "./daily-engagement-service";
import { recordAiChatForOwnerCommandCenter } from "./owner-command-center-service";
import { buildCoderLearningContext, hydrateCoderLearning } from "./coder-learning-bridge";
import { buildGameLearningContext, hydrateGameLearning } from "./game-dev-learning-bridge";
import {
  generateGoogleChatReply,
  isGoogleCloudAiConfigured,
  type GoogleChatTurn,
} from "./google-ai";
import { AI_CHAT_HISTORY_CONTENT_MAX, AI_CHAT_MEMBER_HISTORY_CONTENT_MAX, AI_CHAT_MEMBER_HISTORY_TURNS, AI_CHAT_MEMBER_MESSAGE_MAX, AI_CHAT_OWNER_HISTORY_TURNS, AI_CHAT_OWNER_MESSAGE_MAX } from "../../lib/ai-chat-limits";
import { isConversationEnding, shapeSpecialistReply } from "../../lib/spoken-reply";
import { sanitizeChatHistory, sanitizeUserText } from "./input-sanitize";
import { mapServiceErrorToTrpc } from "./service-errors";
import { resolveAiReplyOrFallback } from "../../lib/ai-empty-reply";
import { guardUnsourcedNewsReply } from "../../lib/ai-factuality";
import {
  buildLandingDemoPromptAppend,
  LANDING_DEMO_MESSAGE_MAX,
  LANDING_DEMO_REPLY_MAX,
  truncateLandingDemoReply,
} from "../../lib/landing-demo-policy";
import { isOwnerOnlyPlatformAi, canChatOwnerOpsAi } from "./platform-ops-ai";
import {
  isApplySitePatchCommand,
  isOwnerSiteEngineer,
  isOwnerSiteRepairRequest,
  parseSitePatches,
} from "../../lib/owner-site-repair";
import {
  isMemberBuilder,
  isMemberBuildRequest,
} from "../../lib/member-builder";
import { promptForMemberBuild, saveMemberBuild } from "./member-builder-service";
import { assertAiEntitled } from "./access-entitlements";
import { canUseFreeTaste, FREE_TASTE_MAX_INPUT_CHARS, FREE_TASTE_MAX_OUTPUT_TOKENS, FREE_TASTE_SHORT_REPLY_RULE } from "../../lib/free-taste-policy";
import { claimFreeTaste } from "./free-taste-service";
import { assertAndConsumeAiUsage, getAiUsageStatus } from "./ai-usage-meter";
import { tryConsumeCredit } from "./usage-credits-service";
import {
  assertAndConsumeStewardAdBudget,
  assertStewardAdBudgetAffordable,
} from "./steward-ad-budget-service";
import { assertOwnerChatAllowed, recordOwnerChat } from "./owner-ops-auto-speak-service";
import type { StewardAdAction } from "../../lib/steward-ad-budget";
import { BUSINESS_STEWARD_AI_ID } from "../../lib/steward-ad-budget";
import {
  formatStewardCommissionForPrompt,
  isStewardCommissionRequest,
  runStewardCommission,
  type StewardCommissionJob,
} from "./steward-commission-service";
import {
  formatOwnerPriceCommandReply,
  looksLikeOwnerPriceCommand,
  tryApplyOwnerPriceCommand,
} from "./owner-price-catalog-service";
import { tryApplyWorldDirectorCommand } from "./ur-world-locker-service";
import { tryApplyLookFundOwnerCommand } from "./ur-world-look-fund-service";
import { isOwnerProtectionScanRequest } from "../../lib/owner-audit-clearance";
import {
  createOpsIncident,
  inferIncidentFromOpsChat,
  runPlatformHealthScan,
} from "./platform-ops-service";
import { processPitchConsentFlow } from "./ai-pitch-consent-service";
import {
  isAffiliateOnlyAi,
  canChatAffiliateAssociate,
} from "./affiliate-associate-ai";
import {
  STORE_MANAGER_AI_ID,
  canUseStoreManagerAi,
  buildStoreManagerContext,
} from "./commerce-catalog-service";
import { formatTrendSignalsForStoreManager } from "./commerce-trend-signals-service";
import { getAffiliateProfile } from "./partner-program-service";
import { applyOfficeAgentChatAction } from "./office-agent-service";
import {
  BLUEPRINT_READER_AI_ID,
  buildBlueprintReaderContextForChat,
} from "./blueprint-reading-service";

export type AiChatContext = {
  userId: string | number;
  isPlatformOwner: boolean;
  userEmail?: string | null;
  userName?: string | null;
  /** Staff with chat_ops_ai from administration dashboard */
  canChatOwnerOps?: boolean;
  /** Homepage one-shot demo — entitlement/usage skipped; guardrails remain */
  landingDemo?: boolean;
};

export async function handleCreatorAiChat(params: {
  creatorId: string;
  message: string;
  history?: GoogleChatTurn[];
  ctx: AiChatContext;
  useHiveConsult?: boolean;
  attachments?: SanitizedChatAttachment[];
}): Promise<{
  reply: string;
  model: string;
  creatorId: string;
  creatorName: string;
  hiveConsulted?: Array<{ id: string; name: string }>;
  searchResults?: ChatSearchCitation[];
  attachmentsAnalyzed?: number;
  opsIncidentId?: string;
  pitchConsentRequest?: boolean;
  pitchAccepted?: boolean;
  pitchDeclined?: boolean;
  commissionedWorks?: Array<{
    id: string;
    specialistName: string;
    kind: string;
    title: string;
    status: string;
  }>;
}> {
  if (
    params.ctx.isPlatformOwner &&
    !params.ctx.landingDemo &&
    params.creatorId === "contentmate"
  ) {
    params = { ...params, creatorId: BUSINESS_STEWARD_AI_ID };
  }

  const stewardPriceCommand =
    params.creatorId === BUSINESS_STEWARD_AI_ID &&
    params.ctx.isPlatformOwner &&
    !params.ctx.landingDemo &&
    looksLikeOwnerPriceCommand(params.message);

  if (!stewardPriceCommand && !isGoogleCloudAiConfigured()) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "This feature is not available right now.",
    });
  }

  if (!isCreatorAiId(params.creatorId)) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "That AI assistant is not available.",
    });
  }

  const def = getCreatorAi(params.creatorId)!;
  const userId = String(params.ctx.userId);

  if (params.creatorId === "ai-coder-001") {
    await hydrateCoderLearning(userId);
  }
  if (params.creatorId === "ai-game-dev-001") {
    await hydrateGameLearning(userId);
  }

  if (!params.ctx.landingDemo) {
    if (
      isOwnerOnlyPlatformAi(params.creatorId) &&
      !canChatOwnerOpsAi({
        isPlatformOwner: params.ctx.isPlatformOwner,
        canChatOwnerOps: params.ctx.canChatOwnerOps,
      })
    ) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "Owner operations AIs are restricted to the Administration Dashboard.",
      });
    }

    if (
      params.creatorId === "platform-business-steward-ai" &&
      !params.ctx.isPlatformOwner
    ) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "Business Steward AI is private to the platform owner.",
      });
    }

    if (isAffiliateOnlyAi(params.creatorId)) {
      const enrolled = Boolean(getAffiliateProfile(userId));
      if (
        !canChatAffiliateAssociate({
          isPlatformOwner: params.ctx.isPlatformOwner,
          isEnrolledAffiliate: enrolled,
        })
      ) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Associate AI is available on the Affiliate Dashboard after you join the affiliate program.",
        });
      }
    } else if (params.creatorId === STORE_MANAGER_AI_ID) {
      if (
        !canUseStoreManagerAi({
          userId,
          isPlatformOwner: params.ctx.isPlatformOwner,
        })
      ) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message:
            "Store Manager AI is available to the platform owner and enrolled content creators with a merch store.",
        });
      }
      assertAiEntitled({
        userId: params.ctx.userId,
        email: params.ctx.userEmail,
        isPlatformOwner: params.ctx.isPlatformOwner,
        feature: "ai_chat",
        creatorId: params.creatorId,
      });
    } else {
      assertAiEntitled({
        userId: params.ctx.userId,
        email: params.ctx.userEmail,
        isPlatformOwner: params.ctx.isPlatformOwner,
        feature: "ai_chat",
        creatorId: params.creatorId,
      });
    }
  }

  try {
    if (!params.ctx.landingDemo) {
      await assertUserIsAgeVerified(params.ctx.userId);
      assertConductAccepted({
        userId,
        isPlatformOwner: params.ctx.isPlatformOwner,
      });
      assertNotUnderWorldReview({
        userId,
        isPlatformOwner: params.ctx.isPlatformOwner,
      });
    }
    assertUserCanUseAi(userId, params.ctx.isPlatformOwner);

    const message = sanitizeUserText(
      params.message,
      params.ctx.landingDemo
        ? LANDING_DEMO_MESSAGE_MAX
        : params.ctx.isPlatformOwner
          ? AI_CHAT_OWNER_MESSAGE_MAX
          : AI_CHAT_MEMBER_MESSAGE_MAX,
    );
    assertNoAiTakeoverInMessage(message, params.ctx.isPlatformOwner);
    assertMissionUseAllowed(message, params.ctx.isPlatformOwner);

    if (isPlatformAiRole(params.creatorId)) {
      assertMessageWithinAiRole(message, params.creatorId, params.ctx.isPlatformOwner);
    } else {
      assertMessageWithinAiRole(message, params.creatorId, params.ctx.isPlatformOwner, def.name);
    }

    if (
      params.creatorId === BUSINESS_STEWARD_AI_ID &&
      params.ctx.isPlatformOwner &&
      !params.ctx.landingDemo
    ) {
      const priceChange = await tryApplyOwnerPriceCommand(message);
      if (priceChange) {
        return {
          reply: formatOwnerPriceCommandReply(priceChange),
          model: "owner-price-catalog",
          creatorId: def.id,
          creatorName: def.name,
        };
      }
      const lookFund = tryApplyLookFundOwnerCommand(message);
      if (lookFund) {
        return {
          reply: lookFund,
          model: "ur-world-look-receipt",
          creatorId: def.id,
          creatorName: def.name,
        };
      }
    }

    if (
      isOwnerSiteEngineer(params.creatorId) &&
      params.ctx.isPlatformOwner &&
      !params.ctx.landingDemo &&
      isApplySitePatchCommand(message)
    ) {
      const reply = await applyStagedSitePatches({
        ownerUserId: userId,
        isPlatformOwner: true,
      });
      return {
        reply,
        model: "owner-site-repair",
        creatorId: def.id,
        creatorName: def.name,
      };
    }

    if (
      params.creatorId === "platform-world-director-ai" &&
      params.ctx.isPlatformOwner &&
      !params.ctx.landingDemo
    ) {
      const worldCmd = await tryApplyWorldDirectorCommand(message, { ownerUserId: userId });
      if (worldCmd) {
        return {
          reply: worldCmd,
          model: "ur-world-catalog",
          creatorId: def.id,
          creatorName: def.name,
        };
      }
    }

    if (!params.ctx.landingDemo) {
      const { flag } = await recordAndMonitorCommunication({
        channel: "ai_chat",
        userId,
        userEmail: params.ctx.userEmail ?? undefined,
        peerId: params.creatorId,
        original: message,
        isPlatformOwner: params.ctx.isPlatformOwner,
      });
      if (flag) {
        return {
          reply: flag.memberWarning,
          model: "world-director-monitor",
          creatorId: def.id,
          creatorName: def.name,
        };
      }
    }

    const history = sanitizeChatHistory(
      params.history ?? [],
      params.ctx.isPlatformOwner ? AI_CHAT_OWNER_HISTORY_TURNS : AI_CHAT_MEMBER_HISTORY_TURNS,
      params.ctx.isPlatformOwner ? AI_CHAT_HISTORY_CONTENT_MAX : AI_CHAT_MEMBER_HISTORY_CONTENT_MAX,
    );
    const nativeReplyLanguage =
      params.ctx.isPlatformOwner || params.ctx.landingDemo
        ? undefined
        : getNativeLanguage(userId);

    const caps = getHiveCapabilities(params.creatorId);
    const attachments = params.attachments ?? [];

    const reviewed = reviewChatUpload({
      message,
      attachments,
      userId,
      userEmail: params.ctx.userEmail,
      userName: params.ctx.userName,
      skipRecord: params.ctx.landingDemo,
    });
    if (reviewed.blockedReply) {
      return {
        reply: reviewed.blockedReply,
        model: "upload-safety",
        creatorId: def.id,
        creatorName: def.name,
      };
    }
    const visionAttachments = reviewed.modelAttachments.map((file) => ({
      mimeType: file.mimeType,
      base64: file.base64,
    }));
    const modelMessage = reviewed.modelMessage;

    const shouldCommission =
      params.creatorId === BUSINESS_STEWARD_AI_ID &&
      params.ctx.isPlatformOwner &&
      !params.ctx.landingDemo &&
      isStewardCommissionRequest(message);

    let commissionedJobs: StewardCommissionJob[] = [];
    if (shouldCommission) {
      commissionedJobs = await runStewardCommission({
        brief: message,
        ownerUserId: userId,
        isPlatformOwner: true,
      });
    }

    let freeTaste = false;
    if (
      !params.ctx.landingDemo &&
      !params.ctx.isPlatformOwner &&
      !isAffiliateOnlyAi(params.creatorId) &&
      canUseFreeTaste(params.creatorId) &&
      getAiUsageStatus({
        userId,
        email: params.ctx.userEmail,
        creatorId: params.creatorId,
        isPlatformOwner: false,
      }).source === "none"
    ) {
      if (attachments.length > 0 || params.useHiveConsult === true) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Photos and multi-AI chats need a text pass. Free messages are short text only.",
        });
      }
      if (message.length > FREE_TASTE_MAX_INPUT_CHARS) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: `A free message stays under ${FREE_TASTE_MAX_INPUT_CHARS} characters so it does not run a bill. A text pass sends a longer note.`,
        });
      }
      await claimFreeTaste(userId);
      freeTaste = true;
    }

    const useHive =
      !freeTaste &&
      !shouldCommission &&
      !params.ctx.landingDemo &&
      !isAffiliateOnlyAi(params.creatorId) &&
      (params.useHiveConsult === true || isComplexHiveProblem(message));

    if (!params.ctx.landingDemo) {
      const stewardActions: StewardAdAction[] = ["chat"];
      for (let i = 0; i < attachments.length; i++) {
        stewardActions.push("vision");
      }
      if (useHive) stewardActions.push("hive");
      if (shouldRunWebSearch(message, caps, params.creatorId)) {
        stewardActions.push("search");
      }
      assertStewardAdBudgetAffordable({
        creatorId: params.creatorId,
        actions: stewardActions,
      });
      assertAndConsumeStewardAdBudget({
        creatorId: params.creatorId,
        actions: stewardActions.filter((a) => a !== "search"),
      });
    }

    const meterOwnerChat = params.ctx.isPlatformOwner && !params.ctx.landingDemo;
    if (meterOwnerChat) {
      assertOwnerChatAllowed();
    }

    if (
      !params.ctx.landingDemo &&
      !params.ctx.isPlatformOwner &&
      !isAffiliateOnlyAi(params.creatorId)
    ) {
      // Usage is consumed only after a successful AI reply — failed requests are not billed.
    }

    let rawReply: string;
    let model: string;
    let hiveConsulted: Array<{ id: string; name: string }> | undefined;
    let hivePeerInsights: Array<{ id: string; name: string; insight?: string }> | undefined;
    let searchResults: ChatSearchCitation[] | undefined;

    if (useHive) {
      const hiveResult = await runHiveConsultation({
        creatorId: params.creatorId,
        message: modelMessage,
        userId,
        history,
        attachments: visionAttachments,
        responseLanguage: nativeReplyLanguage,
      });
      rawReply = resolveAiReplyOrFallback(hiveResult.reply, def.name);
      model = hiveResult.model;
      hivePeerInsights = hiveResult.consultedPeers.map((p) => ({
        id: p.id,
        name: p.name,
        insight: p.insight,
      }));
      hiveConsulted = hivePeerInsights.map((p) => ({
        id: p.id,
        name: p.name,
      }));
      searchResults = hiveResult.searchResults.map((s) => ({
        title: s.title,
        description: s.description,
        url: s.url,
        source: s.source,
      }));
    } else {
      let basePrompt = buildCreatorSystemPrompt(params.creatorId);
      if (params.ctx.landingDemo) {
        basePrompt += `\n\n${buildLandingDemoPromptAppend(def.name)}`;
      } else {
        if (params.creatorId === "ai-coder-001") {
          basePrompt += `\n\n${buildCoderLearningContext(userId)}`;
        }
        if (params.creatorId === "ai-game-dev-001") {
          basePrompt += `\n\n${buildGameLearningContext(userId)}`;
        }
        if (params.creatorId === STORE_MANAGER_AI_ID) {
          basePrompt += `\n\n${buildStoreManagerContext({
            userId,
            isPlatformOwner: params.ctx.isPlatformOwner,
          })}\n\n${formatTrendSignalsForStoreManager()}`;
        }
        if (params.creatorId === BLUEPRINT_READER_AI_ID) {
          basePrompt += `\n\n${buildBlueprintReaderContextForChat(userId)}`;
        }
      }

      if (nativeReplyLanguage && nativeReplyLanguage !== "English") {
        basePrompt += `\n\n## Reply language\nThis member's native language is ${nativeReplyLanguage}. They may mix English with ${nativeReplyLanguage}. Reply entirely in ${nativeReplyLanguage}.`;
      }

      let systemPrompt: string;
      if (params.ctx.landingDemo || isAffiliateOnlyAi(params.creatorId) || freeTaste) {
        systemPrompt = basePrompt;
        if (freeTaste) {
          systemPrompt += `\n\n${FREE_TASTE_SHORT_REPLY_RULE}`;
        }
      } else {
        systemPrompt = await buildHiveEnhancedSystemPrompt({
          creatorId: params.creatorId,
          userId,
          message,
          basePrompt,
          isPlatformOwner: params.ctx.isPlatformOwner,
        }).then((r) => {
          searchResults = r.searchResults.map((s) => ({
            title: s.title,
            description: s.description,
            url: s.url,
            source: s.source,
          }));
          return r.systemPrompt;
        });
      }

      systemPrompt +=
        "\n\nAnswer the question they just asked. Give the real answer in your specialty, using the tools and knowledge of this role. Do not reply that you are online, working, or available.";

      if (commissionedJobs.length > 0) {
        systemPrompt += `\n\n${formatStewardCommissionForPrompt(commissionedJobs)}`;
        hiveConsulted = commissionedJobs.map((job) => ({
          id: job.specialistId,
          name: job.specialistName,
        }));
      }

      systemPrompt = withChatVisionInstruction(systemPrompt, visionAttachments);

      const ownerSiteRepair =
        isOwnerSiteEngineer(params.creatorId) &&
        params.ctx.isPlatformOwner &&
        !params.ctx.landingDemo &&
        isOwnerSiteRepairRequest(message);
      if (ownerSiteRepair) {
        systemPrompt += await loadOwnerRepairContext({ message }).catch(() => "");
        systemPrompt +=
          "\n\nThe owner asked for a website code change. Draft the patch block. Do not file an incident.";
      }

      const memberBuild =
        isMemberBuilder(params.creatorId) &&
        !params.ctx.landingDemo &&
        isMemberBuildRequest(message);
      if (memberBuild) {
        systemPrompt += promptForMemberBuild(params.creatorId, message);
      }

      const result = await generateGoogleChatReply({
        systemPrompt,
        history: params.ctx.landingDemo || freeTaste ? [] : history,
        message: modelMessage,
        maxOutputTokens: freeTaste
          ? FREE_TASTE_MAX_OUTPUT_TOKENS
          : params.ctx.landingDemo
            ? 80
            : ownerSiteRepair || memberBuild
              ? 8192
              : undefined,
        temperature: params.ctx.landingDemo ? 0.85 : undefined,
        thinkingLevel: ownerSiteRepair || memberBuild ? "HIGH" : undefined,
        attachments: visionAttachments.length ? visionAttachments : undefined,
        responseLanguage: nativeReplyLanguage,
      });
      rawReply = resolveAiReplyOrFallback(result.reply, def.name);
      model = result.model;
    }

    if (!params.ctx.landingDemo) {
      rawReply = applyOfficeAgentChatAction({
        userId,
        isPlatformOwner: params.ctx.isPlatformOwner,
        creatorId: params.creatorId,
        userMessage: message,
        aiReply: rawReply,
        senderEmail: params.ctx.userEmail ?? "",
        senderName: params.ctx.userName?.trim() || "UR Member",
      });
    }

    let reply = enforceAiGuardrails({
      userMessage: message,
      aiReply: rawReply,
      userId,
      isOwner: params.ctx.isPlatformOwner,
      role: isPlatformAiRole(params.creatorId) ? params.creatorId : undefined,
    });

    if (!isPlatformAiRole(params.creatorId)) {
      reply = sanitizeAiReplyForRole(reply, params.creatorId, params.ctx.isPlatformOwner, def.name);
    }
    reply = resolveAiReplyOrFallback(reply, def.name);
    if (params.creatorId === "ai-news-001" && !params.ctx.landingDemo) {
      reply = guardUnsourcedNewsReply(message, reply);
    }

    if (params.ctx.landingDemo) {
      reply = truncateLandingDemoReply(reply, LANDING_DEMO_REPLY_MAX);
    } else {
      recordHiveInteraction({
        userId,
        creatorId: params.creatorId,
        userMessage: message,
        aiReply: reply,
      });

      recordUserActivity({
        userId,
        creatorId: params.creatorId,
        activityType: "chat",
      });
    }

    let opsIncidentId: string | undefined;
    if (isOwnerOnlyPlatformAi(params.creatorId) && params.ctx.isPlatformOwner) {
      if (isOwnerProtectionScanRequest(message)) {
        const scan = await runPlatformHealthScan();
        reply += `\n\n${scan.summary}`;
        if (scan.raisedIncidentId) opsIncidentId = scan.raisedIncidentId;
      }

      const inferred = isOwnerProtectionScanRequest(message)
        ? null
        : inferIncidentFromOpsChat(params.creatorId, message, reply);
      if (inferred?.shouldFile) {
        const incident = await createOpsIncident({
          sourceAi: params.creatorId as import("./platform-ops-ai").OwnerPlatformAiId,
          severity: inferred.severity,
          category: inferred.category,
          title: inferred.title,
          problem: inferred.problem,
          proposedFix: inferred.proposedFix,
          affectedSectionId: inferred.affectedSectionId,
          sectionAction: inferred.sectionAction,
          autoIsolateSection: inferred.sectionAction !== "reopen",
          actionsTaken: ["Ops AI analyzed the report", "Owner notified immediately"],
        });
        opsIncidentId = incident.id;
        if (incident.autoIsolated && incident.affectedSectionId) {
          reply += `\n\n🛑 **Section offline:** \`${incident.affectedSectionId}\` — isolated while we investigate.\n🔔 **Incident filed** (${incident.id.slice(0, 8)}…) — review problem + fix in Owner Ops, then approve or send instructions.`;
        } else {
          reply += `\n\n🔔 **Incident filed** (${incident.id.slice(0, 8)}…) — review in Owner Ops and approve the fix plan when ready.`;
        }
      }
    }

    if (
      isOwnerSiteEngineer(params.creatorId) &&
      params.ctx.isPlatformOwner &&
      !params.ctx.landingDemo
    ) {
      const patches = parseSitePatches(reply);
      if (patches.length > 0) {
        stageSitePatches(userId, patches);
        reply +=
          "\n\nType APPLY SITE PATCH on its own to write these files. Nothing is written until you do.";
      }
    }

    if (
      isMemberBuilder(params.creatorId) &&
      !params.ctx.landingDemo &&
      isMemberBuildRequest(message)
    ) {
      const saved = await saveMemberBuild({
        creatorId: params.creatorId,
        message,
        userId,
        isPlatformOwner: params.ctx.isPlatformOwner,
        reply,
      }).catch(() => null);
      if (saved?.note) reply += saved.note;
    }

    if (!params.ctx.landingDemo) {
      void recordAiChatForOwnerCommandCenter({
        creatorId: params.creatorId,
        userId,
        userMessage: message,
        aiReply: reply,
        hivePeers: hivePeerInsights,
        incidentId: opsIncidentId,
      }).catch(() => undefined);
    }

    let pitchConsentRequest: boolean | undefined;
    let pitchAccepted: boolean | undefined;
    let pitchDeclined: boolean | undefined;

    if (
      !params.ctx.landingDemo &&
      !isOwnerOnlyPlatformAi(params.creatorId) &&
      !isAffiliateOnlyAi(params.creatorId)
    ) {
      const pitchResult = processPitchConsentFlow({
        userId,
        creatorId: params.creatorId,
        creatorName: def.name,
        userMessage: message,
        aiReply: reply,
      });
      reply = pitchResult.reply;
      pitchConsentRequest = pitchResult.pitchConsentRequest;
      pitchAccepted = pitchResult.pitchAccepted;
      pitchDeclined = pitchResult.pitchDeclined;
    }

    if (
      !freeTaste &&
      !params.ctx.landingDemo &&
      !params.ctx.isPlatformOwner &&
      !isAffiliateOnlyAi(params.creatorId)
    ) {
      let extraMessageUnits = 0;
      if (attachments.length > 0) {
        let visionCreditsUsed = 0;
        for (let i = 0; i < attachments.length; i++) {
          if (
            tryConsumeCredit({
              userId,
              productId: "images-vision",
              units: 1,
              isPlatformOwner: false,
            })
          ) {
            visionCreditsUsed++;
          }
        }
        const unpaidAttachments = attachments.length - visionCreditsUsed;
        if (unpaidAttachments > 0) {
          extraMessageUnits += unpaidAttachments * VISION_UPLOAD_MESSAGE_UNITS;
        }
      }

      const hiveCreditUsed =
        useHive &&
        tryConsumeCredit({
          userId,
          productId: "hive-consult",
          units: 1,
          isPlatformOwner: false,
        });

      assertAndConsumeAiUsage({
        userId,
        email: params.ctx.userEmail,
        creatorId: params.creatorId,
        isPlatformOwner: false,
        useHive: useHive && !hiveCreditUsed,
        isLearnMode: false,
        extraMessageUnits,
        requireConcurrentAis: useHive && !hiveCreditUsed,
      });
    }

    if (meterOwnerChat) {
      recordOwnerChat();
    }

    reply = shapeSpecialistReply(reply, def.name, {
      firstReply: !history.some((turn) => turn.role === "user"),
      ending: isConversationEnding(message),
    });

    return {
      reply,
      model,
      creatorId: def.id,
      creatorName: def.name,
      hiveConsulted,
      searchResults,
      attachmentsAnalyzed: attachments.length > 0 ? attachments.length : undefined,
      opsIncidentId,
      pitchConsentRequest,
      pitchAccepted,
      pitchDeclined,
      commissionedWorks:
        commissionedJobs.length > 0
          ? commissionedJobs.map((job) => ({
              id: job.id,
              specialistName: job.specialistName,
              kind: job.kind,
              title: job.title,
              status: job.status,
            }))
          : undefined,
    };
  } catch (error) {
    if (error instanceof TRPCError) throw error;
    mapServiceErrorToTrpc(error);
  }
}
