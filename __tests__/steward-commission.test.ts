import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import {
  detectStewardWorkTargets,
  isStewardCommissionRequest,
  publicStewardCommission,
  runStewardCommission,
  _resetStewardCommissionsForTests,
  _setStewardCommissionGeneratorForTests,
} from "../server/_core/steward-commission-service";

describe("Steward commissions other AIs", () => {
  afterEach(() => {
    _resetStewardCommissionsForTests();
  });

  it("routes songs, ebooks, audiobooks, and video scripts to the right specialists", () => {
    expect(detectStewardWorkTargets("Have the songwriter write songs for UR")).toEqual([
      { kind: "song", specialistId: "ai-songwriter-001" },
    ]);
    expect(detectStewardWorkTargets("Ask the ebook writer for an educational book")).toEqual([
      { kind: "ebook", specialistId: "ai-author-001" },
    ]);
    expect(detectStewardWorkTargets("Produce an audiobook narration")).toEqual([
      { kind: "audiobook_script", specialistId: "ai-author-001" },
    ]);
    expect(detectStewardWorkTargets("Put on educational videos for the platform")).toEqual([
      { kind: "video_script", specialistId: "ai-content-helper-001" },
    ]);
    expect(detectStewardWorkTargets("draw me up a little anthem to bring people to the website")).toEqual([
      { kind: "song", specialistId: "ai-songwriter-001" },
    ]);
    expect(detectStewardWorkTargets("Have Author Muse write the welcome page story")).toEqual([
      { kind: "ebook", specialistId: "ai-author-001" },
    ]);
    expect(isStewardCommissionRequest("How is the weather?")).toBe(false);
  });

  it("lets the owner commission a specialist and saves the draft", async () => {
    _setStewardCommissionGeneratorForTests(async () => ({
      reply: "TITLE: UR Rise\nVerse 1: We build the hive...",
      model: "test",
    }));
    const jobs = await runStewardCommission({
      brief: "Have Songwriter AI write a UR Platform anthem",
      ownerUserId: "owner-1",
      isPlatformOwner: true,
    });
    expect(jobs).toHaveLength(1);
    expect(jobs[0]?.specialistId).toBe("ai-songwriter-001");
    expect(jobs[0]?.title).toBe("UR Rise");
    expect(jobs[0]?.status).toBe("ready");
    expect(publicStewardCommission(jobs[0]!).body).toContain("We build the hive");
  });

  it("shows the specialist draft on the Assign screen", () => {
    const panel = readFileSync("components/office-agent-desk.tsx", "utf8");
    const route = readFileSync("server/routers/platform-ops-router.ts", "utf8");
    expect(panel).toContain("assignStewardWork");
    expect(panel).not.toContain("aiCreators.sendMessage");
    expect(panel).toContain("Your assignment is still in the box");
    expect(panel).toContain("job.body");
    expect(panel).toContain('accessibilityLabel="Copy"');
    expect(panel).toContain("navigator.clipboard.writeText");
    expect(route).toContain("assignStewardWork");
    expect(route).toContain("runStewardCommission");
  });

  it("blocks anyone who is not the platform owner", async () => {
    await expect(
      runStewardCommission({
        brief: "Have the songwriter write songs",
        ownerUserId: "member-1",
        isPlatformOwner: false,
      }),
    ).rejects.toThrow(/platform owner/);
  });
});
