import { describe, expect, it } from "vitest";
import {
  buildOwnerMoneySheet,
  formatSheetMoney,
  spreadCustomerPayment,
  type OwnerMoneyTxn,
} from "../lib/owner-money-sheet";

function txn(partial: Partial<OwnerMoneyTxn> & Pick<OwnerMoneyTxn, "id" | "type" | "amountCents">): OwnerMoneyTxn {
  return {
    feeCents: 0,
    netCents: partial.amountCents,
    created: 1_700_000_000,
    description: "",
    feeDetail: "",
    who: "member@example.com",
    creatorCents: null,
    platformFeeCents: null,
    priceCents: null,
    ...partial,
  };
}

describe("owner money sheet", () => {
  it("keeps 15% for the website on a sale and takes the card fee from that share", () => {
    const spread = spreadCustomerPayment(
      txn({
        id: "txn_sale",
        type: "charge",
        amountCents: 1000,
        feeCents: 59,
        netCents: 941,
        creatorCents: 850,
        platformFeeCents: 150,
        priceCents: 1000,
        feeDetail: "Stripe processing fees",
      }),
    );
    expect(spread.creatorCents).toBe(850);
    expect(spread.websiteCents).toBe(150);
    expect(spread.cardFeeCents).toBe(59);
    expect(spread.taxCents).toBe(0);
    expect(spread.leftCents).toBe(91);
  });

  it("leaves a tip's card fee on the website because the creator keeps 100%", () => {
    const spread = spreadCustomerPayment(
      txn({
        id: "txn_tip",
        type: "charge",
        amountCents: 500,
        feeCents: 45,
        creatorCents: 500,
        platformFeeCents: 0,
        priceCents: 500,
      }),
    );
    expect(spread.creatorCents).toBe(500);
    expect(spread.leftCents).toBe(-45);
  });

  it("builds the sheet totals and leaves unknown company bills blank", () => {
    const sheet = buildOwnerMoneySheet([
      txn({
        id: "txn_sale",
        type: "charge",
        amountCents: 1000,
        feeCents: 59,
        netCents: 941,
        created: 1_700_000_100,
        creatorCents: 850,
        platformFeeCents: 150,
        priceCents: 1000,
        description: "Class ticket",
      }),
      txn({
        id: "txn_tip",
        type: "charge",
        amountCents: 500,
        feeCents: 45,
        netCents: 455,
        created: 1_700_000_200,
        creatorCents: 500,
        platformFeeCents: 0,
        priceCents: 500,
      }),
      txn({
        id: "txn_bill",
        type: "stripe_fee",
        amountCents: -500,
        netCents: -500,
        created: 1_700_000_300,
        who: "Stripe",
        description: "Radar",
      }),
      txn({
        id: "txn_bank",
        type: "payout",
        amountCents: -200,
        netCents: -200,
        created: 1_700_000_400,
        description: "Payout",
      }),
      txn({
        id: "txn_transfer",
        type: "transfer",
        amountCents: -850,
        description: "Creator transfer",
      }),
    ]);

    expect(sheet.summary.customersPaidCents).toBe(1500);
    expect(sheet.summary.creatorsKeepCents).toBe(1350);
    expect(sheet.summary.cardFeesCents).toBe(104);
    expect(sheet.summary.stripeBillsCents).toBe(500);
    expect(sheet.summary.leftForWebsiteCents).toBe(91 - 45 - 500);
    expect(sheet.summary.profitCents).toBe(sheet.summary.leftForWebsiteCents);
    expect(sheet.summary.sentToBankCents).toBe(200);
    expect(sheet.payments.some((row) => row.kind === "Creator bank" || row.id === "txn_transfer")).toBe(false);
    const hosting = sheet.bills.find((bill) => bill.id === "railway");
    expect(hosting?.amountCents).toBeNull();
    expect(hosting?.howOften).toBe("Every month");
    const cards = sheet.bills.find((bill) => bill.id === "stripe_cards");
    expect(cards?.amountCents).toBe(104);
    expect(sheet.csv).toContain("Class ticket");
    expect(sheet.csv).not.toContain("sk_live_");
    expect(formatSheetMoney(-45)).toBe("-$0.45");
  });
});
