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
      lookupEmail: async () => ({ id: 42, email: "member@example.com" }),
    });
    expect(saved.held).toBe(true);
    expect(saved.message).toMatch(/stopped that account/i);
    expect(isMemberHeld("42")).toBe(true);
    expect(() => assertMemberCanPublish("42")).toThrow(/stopped/i);
    expect(listSafetyReportsForTests()).toHaveLength(1);
  });

  it("does not ask for a picture when a child is involved", async () => {
    const saved = await fileMemberSafetyReport({
      reason: "child",
      who: "bad@example.com",
      note: "I will not describe the file",
      page: "/welcome",
      reporterUserId: null,
      lookupEmail: async () => ({ id: 7, email: "bad@example.com" }),
    });
    expect(saved.message).toMatch(/report\.cybertip\.org/i);
    expect(saved.message).toMatch(/Do not send the picture/i);
    expect(isMemberHeld("7")).toBe(true);
  });

  it("saves a report when the account cannot be found", async () => {
    const saved = await fileMemberSafetyReport({
      reason: "nudity",
      who: "missing@example.com",
      note: "",
      page: "/",
      reporterUserId: null,
      lookupEmail: async () => undefined,
    });
    expect(saved.held).toBe(false);
    expect(saved.message).toMatch(/account email/i);
  });
});
