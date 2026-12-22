import { COURSE_KEYS, modPow, powPlan } from '../engine/rsa.ts';

/**
 * A byte on a dial of 95 cells: 256 values do not fit, so it goes through in two halves of four bits.
 * 0 and 1 stay what they are however often they are multiplied, so every half is moved up by PAD first.
 * 39 and 56 would come out unchanged too; between them lie exactly the sixteen numbers a half needs.
 */
export const PAD = 40;

export interface LockedByte {
  /** What goes onto the dial, high half first. */
  readonly plain: readonly [number, number];
  readonly locked: readonly [number, number];
}

export function lockByte(byte: number, e: bigint = COURSE_KEYS.e, n: bigint = COURSE_KEYS.n): LockedByte {
  const plain = [(byte >> 4) + PAD, (byte & 15) + PAD] as const;
  return { plain, locked: [Number(modPow(BigInt(plain[0]), e, n)), Number(modPow(BigInt(plain[1]), e, n))] };
}

/** The other way round; a wrong key gives halves outside 0…15, and then there is no byte. */
export function openByte(locked: readonly [number, number], d: bigint = COURSE_KEYS.d, n: bigint = COURSE_KEYS.n): number | null {
  const [hi, lo] = locked.map((c) => Number(modPow(BigInt(c), d, n)) - PAD);
  return hi >= 0 && hi < 16 && lo >= 0 && lo < 16 ? hi * 16 + lo : null;
}

/** Cells the hand passes on its way to base^exp, every whole turn counted. */
export function cellsTo(base: number, exp: bigint, n = Number(COURSE_KEYS.n)): number {
  let cells = 0;
  let v = 1;
  for (const s of powPlan(BigInt(base), exp, BigInt(n))) {
    cells += v * (s.op === 'mul' ? base : v) - v;
    v = Number(s.value);
  }
  return cells;
}
