/**
 * Owner money sheet. Turns Stripe ledger lines into where each dollar came from
 * and where it went. Monthly bills that are not in the card records stay blank.
 */

export type OwnerMoneyTxn = {
  id: string;
  amountCents: number;
  feeCents: number;
  netCents: number;
  type: string;
  created: number;
  description: string;
  feeDetail: string;
  who: string;
  creatorCents: number | null;
  platformFeeCents: number | null;
  priceCents: number | null;
};

export type OwnerMoneyPaymentRow = {
  id: string;
  when: string;
  kind: string;
  who: string;
  detail: string;
  length: string;
  inCents: number;
  outCents: number;
  creatorCents: number;
  cardFeeCents: number;
  taxCents: number;
  websiteCents: number;
  leftCents: number;
};

export type OwnerMoneyBillRow = {
  id: string;
  who: string;
  area: string;
  howOften: string;
  whatFor: string;
  amountCents: number | null;
  detail: string;
};

export type OwnerMoneySummary = {
  customersPaidCents: number;
  refundsCents: number;
  creatorsKeepCents: number;
  cardFeesCents: number;
  taxHeldCents: number;
  stripeBillsCents: number;
  leftForWebsiteCents: number;
  sentToBankCents: number;
  profitCents: number;
  profitNote: string;
};

export type OwnerMoneySheet = {
  pulledAt: string | null;
  notice: string | null;
  summary: OwnerMoneySummary;
  payments: OwnerMoneyPaymentRow[];
  bills: OwnerMoneyBillRow[];
  csv: string;
};

const PROFIT_NOTE =
  "Profit is what is left after creators, the card fee, tax set aside, and Stripe's own bills. Hosting, video, voice, AI, and the other bills are listed below. Their amounts are not in the card records, so this sheet does not guess them and does not subtract them.";

type BillTemplate = {
  id: string;
  who: string;
  area: string;
  howOften: string;
  whatFor: string;
};

const BILL_TEMPLATES: BillTemplate[] = [
  {
    id: "stripe_cards",
    who: "Stripe",
    area: "Card payments",
    howOften: "Every customer payment",
    whatFor: "The fee the card company takes on each payment",
  },
  {
    id: "stripe_extra",
    who: "Stripe",
    area: "Stripe bills",
    howOften: "When Stripe sends a bill",
    whatFor: "Extra Stripe charges taken from the website balance",
  },
  {
    id: "railway",
    who: "Railway",
    area: "Website hosting",
    howOften: "Every month",
    whatFor: "The computer that runs the website",
  },
  {
    id: "mux",
    who: "Mux",
    area: "Video",
    howOften: "Every month, by the minute",
    whatFor: "Live video and replays",
  },
  {
    id: "elevenlabs",
    who: "ElevenLabs",
    area: "Spoken voice",
    howOften: "Every month, by the character",
    whatFor: "The voices the AIs speak with",
  },
  {
    id: "gemini",
    who: "Google Gemini",
    area: "AI answers",
    howOften: "Every month, by the answer",
    whatFor: "The AI that writes chat replies",
  },
  {
    id: "cloudflare",
    who: "Cloudflare",
    area: "Security and calls",
    howOften: "Every month",
    whatFor: "The login check and the phone-call connection",
  },
  {
    id: "supabase",
    who: "Supabase",
    area: "Sign-in",
    howOften: "Every month",
    whatFor: "Accounts and passwords",
  },
  {
    id: "massive",
    who: "Massive",
    area: "Stock and crypto prices",
    howOften: "Every month",
    whatFor: "Live market prices",
  },
  {
    id: "domain",
    who: "Domain registrar",
    area: "Website name",
    howOften: "Every year",
    whatFor: "The urplatform.llc name",
  },
  {
    id: "apple",
    who: "Apple",
    area: "App store",
    howOften: "Every year",
    whatFor: "The iPhone app listing",
  },
  {
    id: "google_play",
    who: "Google Play",
    area: "App store",
    howOften: "One time",
    whatFor: "The Android app listing",
  },
];

const NOT_IN_RECORDS =
  "No charge from this company is in the card records. The amount is left blank on purpose.";

export function formatSheetMoney(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(Math.round(cents));
  return `${sign}$${(abs / 100).toFixed(2)}`;
}

export function formatSheetWhen(unixSeconds: number): string {
  if (!Number.isFinite(unixSeconds) || unixSeconds <= 0) return "";
  return new Date(unixSeconds * 1000).toISOString().slice(0, 16).replace("T", " ");
}

function isCharge(type: string): boolean {
  return type === "charge" || type === "payment";
}

function isRefund(type: string): boolean {
  return type === "refund" || type === "payment_refund";
}

function isPayout(type: string): boolean {
  return type === "payout";
}

function isStripeBill(type: string): boolean {
  return type === "stripe_fee";
}

function visibleKind(type: string): { kind: string; length: string } | null {
  if (isCharge(type)) return { kind: "Customer paid", length: "One payment" };
  if (isRefund(type)) return { kind: "Refund", length: "Money sent back" };
  if (isPayout(type)) return { kind: "Your bank", length: "Moved to your bank" };
  if (isStripeBill(type)) return { kind: "Stripe bill", length: "Stripe's own bill" };
  return null;
}

export function spreadCustomerPayment(txn: OwnerMoneyTxn): {
  creatorCents: number;
  cardFeeCents: number;
  taxCents: number;
  websiteCents: number;
  leftCents: number;
  detailExtra: string;
} {
  const gross = Math.max(0, Math.round(txn.amountCents));
  const cardFeeCents = Math.round(txn.feeCents);
  const hasSplit = txn.creatorCents != null || txn.platformFeeCents != null;
  if (!hasSplit) {
    return {
      creatorCents: 0,
      cardFeeCents,
      taxCents: 0,
      websiteCents: gross,
      leftCents: gross - cardFeeCents,
      detailExtra: "No creator share on this payment. After the card fee, it stays with the website.",
    };
  }
  const creatorCents = Math.max(0, Math.round(txn.creatorCents ?? 0));
  const websiteCents = Math.max(0, Math.round(txn.platformFeeCents ?? 0));
  const labeled = creatorCents + websiteCents;
  const taxFromPrice =
    txn.priceCents != null ? Math.max(0, gross - Math.max(0, Math.round(txn.priceCents))) : null;
  const taxCents = taxFromPrice ?? Math.max(0, gross - labeled);
  const assigned = labeled + taxCents;
  const gap = gross - assigned;
  return {
    creatorCents,
    cardFeeCents,
    taxCents,
    websiteCents,
    leftCents: websiteCents - cardFeeCents,
    detailExtra: gap === 0 ? "" : `Unlabeled ${formatSheetMoney(gap)} on this payment.`,
  };
}

function paymentDetail(txn: OwnerMoneyTxn, extra: string): string {
  const parts = [txn.description, txn.feeDetail, extra].map((part) => part.trim()).filter(Boolean);
  return parts.join(" · ").slice(0, 240);
}

function buildBills(cardFeesCents: number, stripeBillsCents: number): OwnerMoneyBillRow[] {
  return BILL_TEMPLATES.map((bill) => {
    if (bill.id === "stripe_cards") {
      return {
        ...bill,
        amountCents: cardFeesCents,
        detail: cardFeesCents === 0 ? "No card fees in these records yet." : "Added up from each customer payment.",
      };
    }
    if (bill.id === "stripe_extra") {
      return {
        ...bill,
        amountCents: stripeBillsCents,
        detail: stripeBillsCents === 0 ? "No extra Stripe bill in these records yet." : "Taken from the website balance.",
      };
    }
    return { ...bill, amountCents: null, detail: NOT_IN_RECORDS };
  });
}

function csvCell(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

function csvLine(cells: string[]): string {
  return cells.map(csvCell).join(",");
}

function buildCsv(summary: OwnerMoneySummary, payments: OwnerMoneyPaymentRow[], bills: OwnerMoneyBillRow[]): string {
  const lines = [
    csvLine(["Money sheet"]),
    csvLine(["Customers paid", formatSheetMoney(summary.customersPaidCents)]),
    csvLine(["Refunds", formatSheetMoney(summary.refundsCents)]),
    csvLine(["Creators keep", formatSheetMoney(summary.creatorsKeepCents)]),
    csvLine(["Card fees", formatSheetMoney(summary.cardFeesCents)]),
    csvLine(["Tax set aside", formatSheetMoney(summary.taxHeldCents)]),
    csvLine(["Stripe bills", formatSheetMoney(summary.stripeBillsCents)]),
    csvLine(["Left for the website", formatSheetMoney(summary.leftForWebsiteCents)]),
    csvLine(["Sent to your bank", formatSheetMoney(summary.sentToBankCents)]),
    csvLine(["Profit so far", formatSheetMoney(summary.profitCents)]),
    csvLine(["Note", summary.profitNote]),
    "",
    csvLine(["When", "Kind", "Who", "How long", "Money in", "Money out", "Creator keeps", "Card fee", "Tax set aside", "Website share", "Left for the website", "Detail"]),
    ...payments.map((row) =>
      csvLine([
        row.when,
        row.kind,
        row.who,
        row.length,
        formatSheetMoney(row.inCents),
        formatSheetMoney(row.outCents),
        formatSheetMoney(row.creatorCents),
        formatSheetMoney(row.cardFeeCents),
        formatSheetMoney(row.taxCents),
        formatSheetMoney(row.websiteCents),
        formatSheetMoney(row.leftCents),
        row.detail,
      ]),
    ),
    "",
    csvLine(["Who charges", "Area", "How often", "What for", "Amount seen", "Detail"]),
    ...bills.map((bill) =>
      csvLine([
        bill.who,
        bill.area,
        bill.howOften,
        bill.whatFor,
        bill.amountCents == null ? "" : formatSheetMoney(bill.amountCents),
        bill.detail,
      ]),
    ),
  ];
  return lines.join("\n");
}

export function buildOwnerMoneySheet(
  txns: OwnerMoneyTxn[],
  options?: { notice?: string | null; pulledAt?: string | null },
): OwnerMoneySheet {
  const payments: OwnerMoneyPaymentRow[] = [];
  let customersPaidCents = 0;
  let refundsCents = 0;
  let creatorsKeepCents = 0;
  let cardFeesCents = 0;
  let taxHeldCents = 0;
  let stripeBillsCents = 0;
  let leftForWebsiteCents = 0;
  let sentToBankCents = 0;

  const ordered = [...txns].sort((a, b) => b.created - a.created || a.id.localeCompare(b.id));
  for (const txn of ordered) {
    const kind = visibleKind(txn.type);
    if (!kind) continue;
    if (isCharge(txn.type)) {
      const spread = spreadCustomerPayment(txn);
      customersPaidCents += Math.max(0, Math.round(txn.amountCents));
      creatorsKeepCents += spread.creatorCents;
      cardFeesCents += spread.cardFeeCents;
      taxHeldCents += spread.taxCents;
      leftForWebsiteCents += spread.leftCents;
      payments.push({
        id: txn.id,
        when: formatSheetWhen(txn.created),
        kind: kind.kind,
        who: txn.who || "Customer",
        detail: paymentDetail(txn, spread.detailExtra),
        length: kind.length,
        inCents: Math.max(0, Math.round(txn.amountCents)),
        outCents: 0,
        creatorCents: spread.creatorCents,
        cardFeeCents: spread.cardFeeCents,
        taxCents: spread.taxCents,
        websiteCents: spread.websiteCents,
        leftCents: spread.leftCents,
      });
      continue;
    }
    if (isRefund(txn.type)) {
      const outCents = Math.abs(Math.round(txn.amountCents));
      const fee = Math.round(txn.feeCents);
      refundsCents += outCents;
      cardFeesCents += fee;
      leftForWebsiteCents += Math.round(txn.netCents);
      payments.push({
        id: txn.id,
        when: formatSheetWhen(txn.created),
        kind: kind.kind,
        who: txn.who || "Customer",
        detail: paymentDetail(txn, ""),
        length: kind.length,
        inCents: 0,
        outCents,
        creatorCents: 0,
        cardFeeCents: fee,
        taxCents: 0,
        websiteCents: 0,
        leftCents: Math.round(txn.netCents),
      });
      continue;
    }
    if (isPayout(txn.type)) {
      const outCents = Math.abs(Math.round(txn.amountCents));
      sentToBankCents += outCents;
      payments.push({
        id: txn.id,
        when: formatSheetWhen(txn.created),
        kind: kind.kind,
        who: "Your bank",
        detail: paymentDetail(txn, "This is the same website money moving to your bank, not a new charge."),
        length: kind.length,
        inCents: 0,
        outCents,
        creatorCents: 0,
        cardFeeCents: 0,
        taxCents: 0,
        websiteCents: 0,
        leftCents: 0,
      });
      continue;
    }
    if (isStripeBill(txn.type)) {
      const outCents = Math.abs(Math.round(txn.amountCents));
      stripeBillsCents += outCents;
      leftForWebsiteCents -= outCents;
      payments.push({
        id: txn.id,
        when: formatSheetWhen(txn.created),
        kind: kind.kind,
        who: "Stripe",
        detail: paymentDetail(txn, ""),
        length: kind.length,
        inCents: 0,
        outCents,
        creatorCents: 0,
        cardFeeCents: 0,
        taxCents: 0,
        websiteCents: 0,
        leftCents: -outCents,
      });
    }
  }

  const summary: OwnerMoneySummary = {
    customersPaidCents,
    refundsCents,
    creatorsKeepCents,
    cardFeesCents,
    taxHeldCents,
    stripeBillsCents,
    leftForWebsiteCents,
    sentToBankCents,
    profitCents: leftForWebsiteCents,
    profitNote: PROFIT_NOTE,
  };
  const bills = buildBills(cardFeesCents, stripeBillsCents);
  return {
    pulledAt: options?.pulledAt ?? null,
    notice: options?.notice ?? null,
    summary,
    payments,
    bills,
    csv: buildCsv(summary, payments, bills),
  };
}
