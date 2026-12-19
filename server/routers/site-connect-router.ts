import { z } from "zod";
import { secureProcedure, router } from "../_core/trpc";
import {
  connectGithubPagesHost,
  disconnectGithub,
  getSiteConnectStatus,
  startGithubConnect,
} from "../_core/site-connect-service";
import {
  getNotificationChoice,
  saveMemberNotificationChoice,
} from "../_core/site-notification-choice-service";

export const siteConnectRouter = router({
  status: secureProcedure("siteConnect").query(({ ctx }) => getSiteConnectStatus(String(ctx.user.id))),

  startGithub: secureProcedure("siteConnect")
    .input(z.object({ returnTo: z.enum(["/games", "/ais"]).optional() }).optional())
    .mutation(({ ctx, input }) => startGithubConnect(String(ctx.user.id), input?.returnTo ?? "/games")),

  startHost: secureProcedure("siteConnect")
    .input(z.object({ returnTo: z.enum(["/games", "/ais"]).optional() }).optional())
    .mutation(({ ctx, input }) => {
      const userId = String(ctx.user.id);
      const status = getSiteConnectStatus(userId);
      if (!status.githubConfigured) {
        return {
          configured: false as const,
          url: null,
          needsGithub: false,
          message: "Host connection is not set up yet.",
          missingEnvNames: status.missingEnvNames,
        };
      }
      if (!status.githubConnected) {
        const github = startGithubConnect(userId, input?.returnTo ?? "/games");
        return {
          configured: github.configured,
          url: github.url,
          needsGithub: true,
          message: "Connect your own GitHub first. GitHub will ask you to sign in there.",
          missingEnvNames: github.missingEnvNames,
        };
      }
      connectGithubPagesHost(userId);
      return {
        configured: true as const,
        url: null,
        needsGithub: false,
        message: "GitHub Pages is connected on your own GitHub account.",
        missingEnvNames: [] as string[],
      };
    }),

  disconnectGithub: secureProcedure("siteConnect").mutation(({ ctx }) =>
    disconnectGithub(String(ctx.user.id)),
  ),

  notificationChoice: secureProcedure("siteConnect").query(({ ctx }) =>
    getNotificationChoice(String(ctx.user.id)),
  ),

  saveNotificationChoice: secureProcedure("siteConnect")
    .input(z.object({ choice: z.enum(["yes", "no"]) }))
    .mutation(({ ctx, input }) =>
      saveMemberNotificationChoice({ userId: String(ctx.user.id), choice: input.choice }),
    ),
});
