import { readFileSync } from "node:fs";
import { describe, it, expect, beforeEach } from "vitest";
import {
  appendAiChatTurns,
  clearAiChatThread,
  getOrCreateAiChatThread,
  listAiChatMessages,
  loadAiChatHistoryForModel,
  _resetAiChatPersistenceForTests,
} from "../server/_core/ai-chat-persistence-service";

describe("ai-chat-persistence-service (in-memory fallback)", () => {
  beforeEach(() => {
    _resetAiChatPersistenceForTests();
  });

  it("creates a thread per user + creator pair", async () => {
    const first = await getOrCreateAiChatThread({ userId: 42, creatorId: "contentmate" });
    const second = await getOrCreateAiChatThread({ userId: 42, creatorId: "contentmate" });
    expect(second.threadId).toBe(first.threadId);
  });

  it("persists and loads chat turns for cross-device sync", async () => {
    await appendAiChatTurns({
      userId: 7,
      creatorId: "ai-coder-001",
      turns: [
        { role: "user", content: "Hello from app" },
        { role: "assistant", content: "Hello from server" },
      ],
    });

    const thread = await listAiChatMessages({ userId: 7, creatorId: "ai-coder-001" });
    expect(thread?.messages).toHaveLength(2);
    expect(thread?.messages[0]?.role).toBe("user");
    expect(thread?.messages[1]?.content).toBe("Hello from server");

    const history = await loadAiChatHistoryForModel({
      userId: 7,
      creatorId: "ai-coder-001",
      maxTurns: 10,
    });
    expect(history).toEqual([
      { role: "user", content: "Hello from app" },
      { role: "assistant", content: "Hello from server" },
    ]);
  });

  it("returns incremental updates after since timestamp", async () => {
    await appendAiChatTurns({
      userId: 9,
      creatorId: "linguamate",
      turns: [{ role: "user", content: "Hola" }, { role: "assistant", content: "¡Hola!" }],
    });

    const full = await listAiChatMessages({ userId: 9, creatorId: "linguamate" });
    const since = full!.messages[full!.messages.length - 1]!.createdAt;

    await new Promise((resolve) => setTimeout(resolve, 5));

    await appendAiChatTurns({
      userId: 9,
      creatorId: "linguamate",
      turns: [{ role: "user", content: "Gracias" }, { role: "assistant", content: "De nada" }],
    });

    const delta = await listAiChatMessages({
      userId: 9,
      creatorId: "linguamate",
      since: new Date(since),
    });
    expect(delta?.messages.length).toBeGreaterThanOrEqual(2);
    expect(delta?.messages.some((m) => m.content === "Gracias")).toBe(true);
  });

  it("isolates threads by creator for the same user", async () => {
    await appendAiChatTurns({
      userId: 3,
      creatorId: "contentmate",
      turns: [{ role: "user", content: "Write a caption" }, { role: "assistant", content: "Done" }],
    });
    await appendAiChatTurns({
      userId: 3,
      creatorId: "ai-coder-001",
      turns: [{ role: "user", content: "Fix my bug" }, { role: "assistant", content: "Sure" }],
    });

    const contentmate = await listAiChatMessages({ userId: 3, creatorId: "contentmate" });
    const coder = await listAiChatMessages({ userId: 3, creatorId: "ai-coder-001" });
    expect(contentmate?.messages[0]?.content).toBe("Write a caption");
    expect(coder?.messages[0]?.content).toBe("Fix my bug");
  });

  it("keeps the newest turns when a thread is longer than the load window", async () => {
    const turns = Array.from({ length: 45 }, (_, index) => ({
      role: (index % 2 === 0 ? "user" : "assistant") as "user" | "assistant",
      content: `turn-${index}`,
    }));
    await appendAiChatTurns({
      userId: 11,
      creatorId: "business-steward",
      turns,
    });

    const thread = await listAiChatMessages({ userId: 11, creatorId: "business-steward" });
    expect(thread?.messages[0]?.content).toBe("turn-5");
    expect(thread?.messages.at(-1)?.content).toBe("turn-44");
    expect(thread?.messages.some((message) => message.content === "turn-0")).toBe(false);

    const source = readFileSync("server/_core/ai-chat-persistence-service.ts", "utf8");
    expect(source).toContain("desc(aiChatMessages.createdAt)");
  });

  it("keeps a long spoken reply so it can be read again later", async () => {
    const spoken = `Repost this. ${"word ".repeat(1200)}`.trim();
    expect(spoken.length).toBeGreaterThan(4000);

    await appendAiChatTurns({
      userId: 15,
      creatorId: "platform-business-steward-ai",
      turns: [
        { role: "user", content: "What should I post?" },
        { role: "assistant", content: spoken },
      ],
    });

    const thread = await listAiChatMessages({ userId: 15, creatorId: "platform-business-steward-ai" });
    expect(thread?.messages.at(-1)?.content).toBe(spoken);
  });

  it("clears one person's thread and leaves the other person's chat alone", async () => {
    await appendAiChatTurns({
      userId: 7,
      creatorId: "ai-robotics-001",
      turns: [
        { role: "user", content: "Teach me the basics" },
        { role: "assistant", content: "Start with safety." },
      ],
    });
    await appendAiChatTurns({
      userId: 8,
      creatorId: "ai-robotics-001",
      turns: [{ role: "user", content: "Leave mine" }, { role: "assistant", content: "Still here" }],
    });

    const cleared = await clearAiChatThread({ userId: 7, creatorId: "ai-robotics-001" });
    expect(cleared.cleared).toBe(true);
    const mine = await listAiChatMessages({ userId: 7, creatorId: "ai-robotics-001" });
    const theirs = await listAiChatMessages({ userId: 8, creatorId: "ai-robotics-001" });
    expect(mine?.messages).toHaveLength(0);
    expect(theirs?.messages[0]?.content).toBe("Leave mine");
  });
});
