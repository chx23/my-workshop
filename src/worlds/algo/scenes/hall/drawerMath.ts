/** Where the card with position `c` stands in a tray that spans `width` and holds cards lo…hi. */
export const cardX = (c: number, lo: number, hi: number, width: number): number => ((c - lo + 0.5) / (hi - lo + 1) - 0.5) * width;

/** At most `most` evenly spread sample positions of the cards lo…hi: what the tray shows of them. */
export function samples(lo: number, hi: number, most: number): number[] {
  const n = hi - lo + 1;
  if (n <= 0) return [];
  if (n <= most) return Array.from({ length: n }, (_, i) => lo + i);
  return Array.from({ length: most }, (_, i) => lo + ((i + 0.5) / most) * n - 0.5);
}

export interface Span {
  readonly lo: number;
  readonly hi: number;
}

/** What is thrown out when `from` shrinks to `to`: the cards before it and the cards after it. */
export function cast(from: Span, to: Span): readonly [Span | null, Span | null] {
  if (to.lo < from.lo || to.hi > from.hi) return [null, null];
  return [to.lo > from.lo ? { lo: from.lo, hi: to.lo - 1 } : null, to.hi < from.hi ? { lo: to.hi + 1, hi: from.hi } : null];
}
