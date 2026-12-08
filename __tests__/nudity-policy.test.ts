import { describe, expect, it, beforeEach } from "vitest";
import { linkShowsNudity, textShowsNudity } from "../lib/nudity-policy";
import {
  _resetMemberSafetyForTests,
  fileMemberSafetyReport,
  isMemberHeld,
  listSafetyReportsForTests,
} from "../server/_core/member-safety-report";
import { assertMemberCanPublish, assertNoNudity } from "../server/routers/member-safety-router";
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
});
