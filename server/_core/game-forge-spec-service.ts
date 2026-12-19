/**
 * GameForge fills a safe match-3 spec from an idea. Never returns code to execute.
 */

import { randomUUID } from "crypto";
import { TRPCError } from "@trpc/server";
import {
  GAME_IDEA_MAX,
  parseModelGameSpecJson,
  sanitizePlayableGameSpec,
  type PlayableGameOrigin,
  type PlayableGameSpec,
} from "../../lib/match3-game-spec";
import {
  specialistTitleFromIdea,
  UR_GAME_FALLBACK_DESCRIPTION,
  UR_GAME_TILE_COLORS,
} from "../../lib/ur-game-theme";
import { sanitizeUserText } from "./input-sanitize";
import { assertNoAiTakeoverInMessage } from "./ai-control";
import {
  AI_ADMINISTRATOR_CONTROL_PROMPT,
  AI_BOUNDARY_PROMPT,
} from "./multilingual-prompts";
import { generateGoogleChatReply, isGoogleCloudAiConfigured } from "./google-ai";

const GAME_FORGE_SPEC_PROMPT = `${AI_ADMINISTRATOR_CONTROL_PROMPT}

${AI_BOUNDARY_PROMPT}

You are GameForge on UR Platform. Every game must look and sound like it belongs on UR Platform.
Return JSON only. No markdown. No JavaScript. No HTML. No CSS. No file paths.
The website already has a match-3 engine. You only fill a description the engine can play.

JSON shape:
{"title":"UR Glow","description":"Match three UR tiles in gold and indigo. Short learning levels.","tileColors":["#4F46E5","#7C3AED","#FFD700","#6D28D9"],"rows":7,"cols":7,"moveLimit":22,"levelCount":5,"scoreToWin":280}

Rules:
- title max 40 characters. Must start with UR. Friendly and useful. Tie it to learning or a UR specialist subject (language, legal, music, 3D, TechBuilder, creator, kitchen, learn).
- Never Candy Crush, King, or any other company's game name or art.
- Never invent a random off-brand world (candy, soda, forest saga, ocean kingdom, castle). Stay on UR.
- Never name coins, tokens, or payment networks.
- description max 220 characters. Mention UR. No script tags, no code.
- tileColors: only these site colors: #4F46E5 #7C3AED #FFD700 #6D28D9 #F59E0B #10B981.
- rows and cols: integers 6 to 8.
- moveLimit: 8 to 40. levelCount: 1 to 8. scoreToWin: 80 to 4000.
- Do not output functions, imports, eval, or HTML.
`.trim();

function fallbackFromIdea(idea: string): Record<string, unknown> {
  const title = specialistTitleFromIdea(idea);
  return {
    title,
    description: UR_GAME_FALLBACK_DESCRIPTION,
    tileColors: [...UR_GAME_TILE_COLORS],
    rows: 7,
    cols: 7,
    moveLimit: 22,
    levelCount: 5,
    scoreToWin: 280,
  };
}

export async function buildPlayableSpecFromIdea(params: {
  idea: string;
  origin: PlayableGameOrigin;
  isPlatformOwner: boolean;
  id?: string;
}): Promise<PlayableGameSpec> {
  const idea = sanitizeUserText(params.idea, GAME_IDEA_MAX);
  if (idea.length < 8) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Type a longer game idea." });
  }
  assertNoAiTakeoverInMessage(idea, params.isPlatformOwner);

  let draft: Record<string, unknown> = fallbackFromIdea(idea);
  if (isGoogleCloudAiConfigured()) {
    try {
      const reply = await generateGoogleChatReply({
        systemPrompt: GAME_FORGE_SPEC_PROMPT,
        history: [],
        message: `Game idea: ${idea}`,
        temperature: 0.4,
        maxOutputTokens: 512,
        responseJson: true,
      });
      const parsed = parseModelGameSpecJson(reply.reply);
      if (Object.keys(parsed).length > 0) draft = parsed;
    } catch {
      draft = fallbackFromIdea(idea);
    }
  }

  return sanitizePlayableGameSpec(draft, {
    id: params.id ?? `game-${randomUUID().slice(0, 12)}`,
    origin: params.origin,
  });
}
