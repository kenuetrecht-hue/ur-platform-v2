import { CONVERSATION_END_OFFER_LINE } from "../../lib/platform-disclosure-copy";
import { notifyAiChatThreadUpdated } from "./ai-chat-realtime-ws";
import { appendAiChatTurns, listAiChatMessages } from "./ai-chat-persistence-service";

/** Saves the profit notice once, as the last line of this member's thread. */
export async function appendConversationEndNotice(params: {
  userId: number;
  creatorId: string;
}): Promise<{ added: boolean; line: string }> {
  const thread = await listAiChatMessages({
    userId: params.userId,
    creatorId: params.creatorId,
    limit: 40,
  });
  const messages = thread?.messages ?? [];
  if (!messages.some((message) => message.role === "user")) {
    return { added: false, line: CONVERSATION_END_OFFER_LINE };
  }
  const last = messages[messages.length - 1];
  if (last?.content.includes(CONVERSATION_END_OFFER_LINE)) {
    return { added: false, line: CONVERSATION_END_OFFER_LINE };
  }

  const saved = await appendAiChatTurns({
    userId: params.userId,
    creatorId: params.creatorId,
    turns: [{ role: "assistant", content: CONVERSATION_END_OFFER_LINE }],
  });
  notifyAiChatThreadUpdated({
    userId: params.userId,
    creatorId: params.creatorId,
    updatedAt: saved.updatedAt,
    threadId: saved.threadId,
  });
  return { added: true, line: CONVERSATION_END_OFFER_LINE };
}
