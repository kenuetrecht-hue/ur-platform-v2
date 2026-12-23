/**
 * Readable hand fans for the UR card tables.
 * Each card keeps a tap strip so a phone hand is a fan, not a pile.
 */

export type HandFanPlan = {
  rows: number;
  perRow: number;
  peek: number;
  cardWidth: number;
};

export function fanSpan(count: number, cardSize: number, peek: number): number {
  if (count <= 0) return 0;
  return cardSize + (count - 1) * peek;
}

export function splitFanRows<T>(items: T[], perRow: number): T[][] {
  if (items.length === 0) return [];
  const size = Math.max(1, perRow);
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += size) rows.push(items.slice(i, i + size));
  return rows;
}

export function planHandFan(input: {
  count: number;
  cardWidth: number;
  available: number;
  minPeek: number;
}): HandFanPlan {
  const count = Math.max(0, input.count);
  const cardWidth = Math.max(24, input.cardWidth);
  const available = Math.max(cardWidth, input.available);
  const minPeek = Math.max(12, input.minPeek);

  if (count <= 1) {
    return { rows: 1, perRow: count, peek: cardWidth, cardWidth };
  }

  const fitPeek = (slots: number) => {
    if (slots <= 1) return cardWidth;
    return (available - cardWidth) / (slots - 1);
  };

  const oneRowPeek = fitPeek(count);
  if (oneRowPeek >= minPeek) {
    return { rows: 1, perRow: count, peek: Math.min(cardWidth - 6, oneRowPeek), cardWidth };
  }

  const perRow = Math.ceil(count / 2);
  const twoRowPeek = fitPeek(perRow);
  const peek = Math.max(10, Math.min(cardWidth - 6, twoRowPeek));
  return { rows: 2, perRow, peek, cardWidth };
}

export function planOpponentFan(input: {
  count: number;
  cardSize: number;
  available: number;
  minPeek: number;
}): { shown: number; peek: number } {
  const shown = Math.max(0, input.count);
  if (shown <= 1) return { shown, peek: input.cardSize };
  const available = Math.max(input.cardSize, input.available);
  const raw = (available - input.cardSize) / (shown - 1);
  const peek = Math.max(8, Math.min(input.minPeek, raw, input.cardSize - 8));
  return { shown, peek };
}
