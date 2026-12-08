import { describe, expect, it, beforeEach } from "vitest";
import { linkShowsNudity, textShowsNudity } from "../lib/nudity-policy";
import {
  _resetMemberSafetyForTests,
  fileMemberSafetyReport,
  isMemberHeld,
  listSafetyInterceptsForTests,
  listSafetyReportsForTests,
  listSealedCiphertextForTests,
  listTurnoverLedgerForOwner,
  NUDITY_TURNOVER_AUTHORITY,
} from "../server/_core/member-safety-report";
import {
  assertMemberCanPublish,
  assertNoNudity,
  refuseNudityContent,
} from "../server/routers/member-safety-router";
import { TRPCError } from "@trpc/server";

describe("no nudity", () => {
  beforeEach(() => {
    _resetMemberSafetyForTests();
  });

  it("allows a bathing suit and lingerie", () => {
    expect(textShowsNudity("New black bathing suit for the beach")).toBe(false);
    expect(textShowsNudity("Lace lingerie set, fully covered")).toBe(false);
    expect(textShowsNudity("Use your naked eye to read the gauge")).toBe(false);
  });

  it("blocks nudity and adult-site links", () => {
    expect(textShowsNudity("sending nudes tonight")).toBe(true);
    expect(textShowsNudity("topless photo")).toBe(true);
    expect(linkShowsNudity("https://www.pornhub.com/view")).toBe(true);
    expect(linkShowsNudity("https://urplatform.llc/learn")).toBe(false);
    expect(() => assertNoNudity(["hello", "https://onlyfans.com/someone"])).toThrow(TRPCError);
  });

  it("saves a nudity report and stops that account", async () => {
    const saved = await fileMemberSafetyReport({
      reason: "nudity",
      who: "member@example.com",
      note: "A bare photo in messages",
      page: "/social",
      reporterUserId: "9",
      reporterEmail: "reporter@example.com",
      reporterIp: "203.0.113.10",
      userAgent: "UR test",
      lookupEmail: async () => ({ id: 42, email: "member@example.com", name: "Member" }),
    });
    expect(saved.held).toBe(true);
    expect(saved.message).toMatch(/stopped that account/i);
    expect(saved).not.toHaveProperty("reporterIp");
    expect(isMemberHeld("42")).toBe(true);
    expect(() => assertMemberCanPublish("42")).toThrow(/stopped/i);
    const stored = listSafetyReportsForTests()[0];
    expect(stored?.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(stored?.page).toBe("/social");
    expect(stored?.reporterUserId).toBe("9");
    expect(stored?.reporterEmail).toBe("reporter@example.com");
    expect(stored?.reporterIp).toBe("203.0.113.10");
    expect(stored?.userAgent).toBe("UR test");
    expect(stored?.who).toBe("member@example.com");
    expect(stored?.heldUserId).toBe("42");
    expect(stored?.accusedEmail).toBe("member@example.com");
    expect(stored?.accusedName).toBe("Member");
    expect(stored?.held).toBe(true);
    expect(stored?.note).toMatch(/bare photo/);
  });

  it("does not ask for a picture when a child is involved", async () => {
    const saved = await fileMemberSafetyReport({
      reason: "child",
      who: "bad@example.com",
      note: "I will not describe the file",
      page: "/welcome",
      reporterUserId: null,
      reporterEmail: null,
      reporterIp: "198.51.100.4",
      userAgent: "UR test",
      lookupEmail: async () => ({ id: 7, email: "bad@example.com", name: null }),
    });
    expect(saved.message).toMatch(/report\.cybertip\.org/i);
    expect(saved.message).toMatch(/Do not send the picture/i);
    expect(saved).not.toHaveProperty("note");
    expect(isMemberHeld("7")).toBe(true);
    const ledger = listTurnoverLedgerForOwner();
    expect(ledger).toHaveLength(1);
    expect(ledger[0]?.authority).toMatch(/National Center for Missing & Exploited Children/);
    expect(ledger[0]?.status).toBe("queued");
    expect(ledger[0]?.turnedOverAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(ledger[0]).not.toHaveProperty("contentType");
    expect(JSON.stringify(ledger[0])).not.toMatch(/Nudity|Child sexual exploitation/);
    expect(ledger[0]?.senderEmail).toBe("bad@example.com");
    expect(ledger[0]).not.toHaveProperty("image");
    expect(JSON.stringify(ledger[0])).not.toMatch(/picture|note|body/i);
  });

  it("saves a report when the account cannot be found", async () => {
    const saved = await fileMemberSafetyReport({
      reason: "nudity",
      who: "missing@example.com",
      note: "",
      page: "/",
      reporterUserId: null,
      reporterEmail: null,
      reporterIp: "198.51.100.8",
      userAgent: "",
      lookupEmail: async () => undefined,
    });
    expect(saved.held).toBe(false);
    expect(saved.message).toMatch(/account email/i);
  });

  it("records the sender and the recipient when a direct message is blocked", async () => {
    let delivered = false;
    await expect(
      (async () => {
        await refuseNudityContent({
          parts: ["sending nudes tonight"],
          channel: "direct_message",
          senderUserId: "9",
          senderEmail: "sender@example.com",
          senderName: "Sender",
          senderIp: "203.0.113.10",
          userAgent: "UR test",
          senderIsOwner: false,
          receiverUserId: "55",
          lookupReceiver: async () => ({ id: "55", email: "recv@example.com", name: "Recv" }),
        });
        delivered = true;
      })(),
    ).rejects.toBeInstanceOf(TRPCError);
    expect(delivered).toBe(false);
    const rows = listSafetyInterceptsForTests();
    expect(rows).toHaveLength(1);
    const row = rows[0];
    expect(row?.senderUserId).toBe("9");
    expect(row?.senderEmail).toBe("sender@example.com");
    expect(row?.senderName).toBe("Sender");
    expect(row?.senderIp).toBe("203.0.113.10");
    expect(row?.userAgent).toBe("UR test");
    expect(row?.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(row?.receiverUserId).toBe("55");
    expect(row?.receiverEmail).toBe("recv@example.com");
    expect(row?.channel).toBe("direct_message");
    expect(row?.reason).toBe("nudity");
    expect(row?.senderHeld).toBe(true);
    expect(isMemberHeld("9")).toBe(true);
    expect(isMemberHeld("55")).toBe(false);
    expect(JSON.stringify(row)).not.toMatch(/nudes/);
    expect(row).not.toHaveProperty("image");
    const ledger = listTurnoverLedgerForOwner();
    expect(ledger).toHaveLength(1);
    expect(ledger[0]?.senderEmail).toBe("sender@example.com");
    expect(ledger[0]?.receiverEmail).toBe("recv@example.com");
    expect(ledger[0]?.senderName).toBe("Sender");
    expect(ledger[0]?.receiverName).toBe("Recv");
    expect(ledger[0]?.turnedOverAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(ledger[0]?.authority).toBe(NUDITY_TURNOVER_AUTHORITY);
    expect(ledger[0]?.status).toBe("queued");
    expect(ledger[0]).not.toHaveProperty("contentType");
    expect(ledger[0]).not.toHaveProperty("image");
    expect(JSON.stringify(ledger[0])).not.toMatch(/Nudity|nudes/);
    expect(listSealedCiphertextForTests()).toHaveLength(0);
  });

  it("records a public post with no single receiver", async () => {
    await expect(
      refuseNudityContent({
        parts: ["topless photo"],
        channel: "post",
        senderUserId: "3",
        senderEmail: "poster@example.com",
        senderName: "Poster",
        senderIp: "203.0.113.20",
        userAgent: "UR test",
        senderIsOwner: false,
      }),
    ).rejects.toBeInstanceOf(TRPCError);
    const row = listSafetyInterceptsForTests()[0];
    expect(row?.senderUserId).toBe("3");
    expect(row?.senderEmail).toBe("poster@example.com");
    expect(row?.audience).toBe("no single receiver");
    expect(row?.receiverUserId).toBeNull();
    expect(row?.receiverEmail).toBeNull();
    expect(row?.channel).toBe("post");
    const ledger = listTurnoverLedgerForOwner();
    expect(ledger).toHaveLength(1);
    expect(ledger[0]?.senderEmail).toBe("poster@example.com");
    expect(ledger[0]?.receiverName).toBe("");
    expect(ledger[0]?.receiverEmail).toBe("");
    expect(ledger[0]?.turnedOverAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(ledger[0]).not.toHaveProperty("image");
  });

  it("does not store a picture when the site catches child harm", async () => {
    const picture = "https://evil.example/illegal-picture.jpg";
    let caught: unknown;
    try {
      await refuseNudityContent({
        parts: [`child sexual abuse ${picture}`],
        channel: "direct_message",
        senderUserId: "8",
        senderEmail: "sender@example.com",
        senderName: "Sender",
        senderIp: "198.51.100.9",
        userAgent: "UR test",
        senderIsOwner: false,
        receiverUserId: "4",
        lookupReceiver: async () => ({ id: "4", email: "other@example.com", name: "Other" }),
      });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(TRPCError);
    expect((caught as TRPCError).message).toMatch(/report\.cybertip\.org/i);
    expect((caught as TRPCError).message).toMatch(/Do not send the picture/i);
    const row = listSafetyInterceptsForTests()[0];
    expect(row?.reason).toBe("child");
    expect(row?.senderUserId).toBe("8");
    expect(row?.receiverUserId).toBe("4");
    const saved = JSON.stringify(row);
    expect(saved).not.toContain(picture);
    expect(saved).not.toContain("illegal-picture");
    expect(row).not.toHaveProperty("image");
    expect(row).not.toHaveProperty("note");
    const ledger = listTurnoverLedgerForOwner()[0];
    expect(ledger?.authority).toMatch(/National Center for Missing & Exploited Children/);
    expect(ledger).not.toHaveProperty("contentType");
    expect(JSON.stringify(ledger)).not.toContain(picture);
    expect(JSON.stringify(ledger)).not.toMatch(/Child sexual exploitation/);
    expect(ledger).not.toHaveProperty("image");
  });

  it("seals the content label so the owner ledger cannot show it", async () => {
    const previous = process.env.SAFETY_SEAL_KEY;
    process.env.SAFETY_SEAL_KEY = "ab".repeat(32);
    try {
      await expect(
        refuseNudityContent({
          parts: ["sending nudes tonight"],
          channel: "direct_message",
          senderUserId: "9",
          senderEmail: "sender@example.com",
          senderName: "Sender",
          senderIp: "203.0.113.10",
          userAgent: "UR test",
          senderIsOwner: false,
          receiverUserId: "55",
          lookupReceiver: async () => ({ id: "55", email: "recv@example.com", name: "Recv" }),
        }),
      ).rejects.toBeInstanceOf(TRPCError);
      const owner = listTurnoverLedgerForOwner()[0];
      expect(JSON.stringify(owner)).not.toMatch(/Nudity|nudes/);
      const sealed = listSealedCiphertextForTests();
      expect(sealed).toHaveLength(1);
      expect(sealed[0]).not.toMatch(/Nudity|nudes|Child sexual exploitation/);
    } finally {
      if (previous === undefined) delete process.env.SAFETY_SEAL_KEY;
      else process.env.SAFETY_SEAL_KEY = previous;
    }
  });
});
