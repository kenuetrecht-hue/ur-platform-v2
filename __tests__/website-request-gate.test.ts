import { beforeEach, describe, expect, it } from "vitest";
import { TRPCError } from "@trpc/server";
import {
  _clearWebsiteRequestsForTests,
  askOwnerToPublishWebsite,
  ownerReviewWebsiteRequest,
  restoreWebsiteRequests,
} from "../server/_core/website-request-service";

describe("website owner approval gate", () => {
  beforeEach(() => {
    _clearWebsiteRequestsForTests();
    restoreWebsiteRequests([
      {
        id: "site-abc123",
        userId: "member-1",
        brief: "A bakery site with hours on the door",
        projectId: "proj-1",
        status: "draft",
        createdAt: "2026-12-18T00:00:00.000Z",
      },
    ]);
  });

  it("lets the member ask the owner, and blocks another member", () => {
    const asked = askOwnerToPublishWebsite({ userId: "member-1", requestId: "site-abc123" });
    expect(asked.status).toBe("awaiting_owner");
    expect(() => askOwnerToPublishWebsite({ userId: "member-2", requestId: "site-abc123" })).toThrow(
      TRPCError,
    );
  });

  it("lets the owner reject without publishing", async () => {
    askOwnerToPublishWebsite({ userId: "member-1", requestId: "site-abc123" });
    const reviewed = await ownerReviewWebsiteRequest({ requestId: "site-abc123", approve: false });
    expect(reviewed.status).toBe("rejected");
    expect(reviewed.publicUrl ?? null).toBeNull();
  });
});
