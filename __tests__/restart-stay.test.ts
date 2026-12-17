import { beforeEach, describe, expect, it } from "vitest";
import {
  getAccessStatus,
  grantFreeAccessByOwner,
  listAccessGrants,
  restoreAccessGrants,
  revokeAccessGrant,
} from "../server/_core/access-entitlements";
import {
  _clearAiSubscriptionsForTests,
  hasActiveAiSubscription,
  listUserAiSubscriptions,
  purchaseAiSubscription,
  restoreAiSubscriptions,
} from "../server/_core/ai-subscription-service";

describe("restart stay", () => {
  beforeEach(() => {
    restoreAccessGrants([]);
    _clearAiSubscriptionsForTests();
  });

  it("brings the free-texting emails back after the list is cleared", () => {
    grantFreeAccessByOwner({ userEmail: "Friend@Example.com", reason: "family" });
    const saved = listAccessGrants(true);
    restoreAccessGrants([]);
    expect(getAccessStatus({ email: "friend@example.com", isPlatformOwner: false }).hasAiAccess).toBe(false);

    restoreAccessGrants(saved);
    const status = getAccessStatus({ email: "friend@example.com", isPlatformOwner: false });
    expect(status.hasAiAccess).toBe(true);
    expect(status.source).toBe("owner_grant");
    expect(listAccessGrants().map((grant) => grant.userEmail)).toContain("friend@example.com");
  });

  it("does not bring back a free-texting email after it was taken away", () => {
    const grant = grantFreeAccessByOwner({ userEmail: "gone@example.com" });
    revokeAccessGrant(grant.id);
    const saved = listAccessGrants(true);
    restoreAccessGrants([]);
    restoreAccessGrants(saved);
    expect(getAccessStatus({ email: "gone@example.com", isPlatformOwner: false }).hasAiAccess).toBe(false);
  });

  it("brings a paid text pass back after the memory copy is cleared", () => {
    const bought = purchaseAiSubscription({
      userId: "user-stay",
      userEmail: "payer@example.com",
      creatorId: "ai-wellness-001",
      plan: "week",
      billingStateCode: "FL",
      source: "stripe",
    });
    const saved = listUserAiSubscriptions("user-stay");
    _clearAiSubscriptionsForTests();
    expect(hasActiveAiSubscription("user-stay", "payer@example.com", "ai-wellness-001")).toBe(false);

    restoreAiSubscriptions(saved);
    expect(hasActiveAiSubscription("user-stay", "payer@example.com", "ai-coder-001")).toBe(true);
    expect(listUserAiSubscriptions("user-stay")[0]?.id).toBe(bought.id);
  });
});
