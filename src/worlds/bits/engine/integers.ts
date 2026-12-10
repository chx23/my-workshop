/**
 * n-bit integer encodings (Brookshear Ch1 §1.6, course slides Ch1 p45–52).
 *
 * A bit pattern is held as a non-negative integer `0 … 2^n − 1` (bit n−1 is the leftmost bit).
 * All functions are pure and work for 1 ≤ n ≤ 16.
 */

export type IntEncoding = 'unsigned' | 'signMagnitude' | 'onesComplement' | 'twosComplement' | 'excess';

export const INT_ENCODINGS: readonly IntEncoding[] = ['unsigned', 'signMagnitude', 'onesComplement', 'twosComplement', 'excess'];

export const ENCODING_NAMES: Readonly<Record<IntEncoding, string>> = {
  unsigned: '无符号',
  signMagnitude: '原码',
  onesComplement: '反码',
  twosComplement: '补码',
  excess: '移码',
};

export interface IntFormat {
  readonly encoding: IntEncoding;
  readonly bits: number;
  /** Bias K of excess-K. Defaults to 2^(n−1) (the course's [X]移 = 2^(n−1) + X). */
  readonly bias?: number;
}

export const MAX_BITS = 16;

function checkBits(n: number): void {
  if (!Number.isInteger(n) || n < 1 || n > MAX_BITS) throw new RangeError(`位数必须是 1 到 ${MAX_BITS} 的整数，收到 ${n}`);
}

export function patternCount(n: number): number {
  checkBits(n);
  return 2 ** n;
}

export function biasOf(fmt: IntFormat): number {
  return fmt.bias ?? 2 ** (fmt.bits - 1);
}

/** Smallest and largest value the format can hold. */
export function rangeOf(fmt: IntFormat): { readonly min: number; readonly max: number } {
  const n = fmt.bits;
  checkBits(n);
  const half = 2 ** (n - 1);
  switch (fmt.encoding) {
    case 'unsigned':
      return { min: 0, max: 2 ** n - 1 };
    case 'signMagnitude':
    case 'onesComplement':
      return { min: -(half - 1), max: half - 1 };
    case 'twosComplement':
      return { min: -half, max: half - 1 };
    case 'excess': {
      const k = biasOf(fmt);
      return { min: -k, max: 2 ** n - 1 - k };
    }
  }
}

export function inRange(fmt: IntFormat, value: number): boolean {
  const r = rangeOf(fmt);
  return Number.isInteger(value) && value >= r.min && value <= r.max;
}

/** `0b0101` with n = 4 → "0101". */
export function toBits(pattern: number, n: number): string {
  checkBits(n);
  return (pattern >>> 0).toString(2).padStart(n, '0').slice(-n);
}

/** "0101" → 5. Throws on anything but 0/1 characters. */
export function fromBits(bits: string): number {
  if (!/^[01]{1,16}$/.test(bits)) throw new SyntaxError(`不是合法的位串：「${bits}」`);
  return parseInt(bits, 2);
}

function checkPattern(pattern: number, n: number): void {
  if (!Number.isInteger(pattern) || pattern < 0 || pattern >= 2 ** n) throw new RangeError(`位模式 ${pattern} 超出 ${n} 位`);
}

/** Value held by a pattern. Sign–magnitude and ones' complement return −0 for their negative zero. */
export function decodeInt(fmt: IntFormat, pattern: number): number {
  const n = fmt.bits;
  checkBits(n);
  checkPattern(pattern, n);
  const half = 2 ** (n - 1);
  const negative = pattern >= half;
  switch (fmt.encoding) {
    case 'unsigned':
      return pattern;
    case 'signMagnitude': {
      const mag = pattern - (negative ? half : 0);
      return negative ? -mag : mag;
    }
    case 'onesComplement':
      return negative ? -(2 ** n - 1 - pattern) : pattern;
    case 'twosComplement':
      return negative ? pattern - 2 ** n : pattern;
    case 'excess':
      return pattern - biasOf(fmt);
  }
}

export type EncodeResult = { readonly ok: true; readonly pattern: number; readonly bits: string } | { readonly ok: false; readonly reason: string };

/** Pattern of a value; `−0` selects the negative zero of sign–magnitude / ones' complement. */
export function encodeInt(fmt: IntFormat, value: number): EncodeResult {
  const n = fmt.bits;
  checkBits(n);
  if (!Number.isInteger(value)) return { ok: false, reason: `${value} 不是整数` };
  if (!inRange(fmt, value)) {
    const r = rangeOf(fmt);
    return { ok: false, reason: `${value} 超出 ${n} 位${ENCODING_NAMES[fmt.encoding]}的范围 ${r.min} … ${r.max}` };
  }
  const half = 2 ** (n - 1);
  const negZero = Object.is(value, -0);
  let pattern: number;
  switch (fmt.encoding) {
    case 'unsigned':
      pattern = value;
      break;
    case 'signMagnitude':
      pattern = value < 0 || negZero ? half + Math.abs(value) : value;
      break;
    case 'onesComplement':
      pattern = value < 0 || negZero ? 2 ** n - 1 - Math.abs(value) : value;
      break;
    case 'twosComplement':
      pattern = value < 0 ? 2 ** n + value : value;
      break;
    case 'excess':
      pattern = value + biasOf(fmt);
      break;
  }
  return { ok: true, pattern, bits: toBits(pattern, n) };
}

/** Every pattern holding `value` (two for ±0 in sign–magnitude and ones' complement). */
export function patternsOf(fmt: IntFormat, value: number): number[] {
  const out: number[] = [];
  for (let p = 0; p < patternCount(fmt.bits); p += 1) {
    const v = decodeInt(fmt, p);
    if (v === value) out.push(p);
  }
  return out;
}

export interface AddResult {
  /** Pattern the n-bit adder leaves behind. */
  readonly pattern: number;
  readonly bits: string;
  /** Value of that pattern in the same encoding. */
  readonly value: number;
  /** Mathematically correct sum of the two operands. */
  readonly trueSum: number;
  /** Carry out of the leftmost bit of the plain binary addition. */
  readonly carryOut: boolean;
  /** The true sum does not fit, so `value !== trueSum`. */
  readonly overflow: boolean;
}

/**
 * Adds two patterns the way hardware for that encoding would:
 * unsigned / two's complement keep the low n bits; ones' complement adds the end-around carry;
 * excess subtracts the bias once; sign–magnitude adds or subtracts magnitudes.
 * Overflow means the true sum is outside the format's range.
 */
export function addInts(fmt: IntFormat, a: number, b: number): AddResult {
  const n = fmt.bits;
  checkBits(n);
  checkPattern(a, n);
  checkPattern(b, n);
  const size = 2 ** n;
  const half = size / 2;
  const trueSum = decodeInt(fmt, a) + decodeInt(fmt, b);
  const raw = a + b;
  const carryOut = raw >= size;
  const overflow = !inRange(fmt, trueSum);
  let pattern: number;
  switch (fmt.encoding) {
    case 'unsigned':
    case 'twosComplement':
      pattern = raw % size;
      break;
    case 'onesComplement':
      pattern = carryOut ? (raw % size) + 1 : raw;
      if (pattern === size) pattern = 0;
      break;
    case 'excess':
      pattern = (((raw - biasOf(fmt)) % size) + size) % size;
      break;
    case 'signMagnitude': {
      const mag = Math.abs(trueSum) % half;
      pattern = trueSum < 0 && mag !== 0 ? half + mag : mag;
      break;
    }
  }
  return { pattern, bits: toBits(pattern, n), value: decodeInt(fmt, pattern), trueSum, carryOut, overflow };
}

/** Two's complement negation the textbook way: invert every bit, then add 1. */
export function twosNegate(pattern: number, n: number): { readonly inverted: number; readonly result: number } {
  checkBits(n);
  checkPattern(pattern, n);
  const inverted = 2 ** n - 1 - pattern;
  return { inverted, result: (inverted + 1) % 2 ** n };
}

/**
 * Ring geometry for the 补码环: patterns sit clockwise in numeric order. The seam is the edge
 * where the encoded value jumps (max → min). Returns the pattern after the seam.
 */
export function seamAfter(fmt: IntFormat): number {
  const r = rangeOf(fmt);
  const min = encodeInt(fmt, r.min);
  return min.ok ? min.pattern : 0;
}

/**
 * Patterns visited when the marker walks `steps` positions from `start` (clockwise for
 * positive steps), and whether the walk crossed the seam.
 */
export function walkRing(fmt: IntFormat, start: number, steps: number): { readonly path: number[]; readonly crossedSeam: boolean } {
  const size = patternCount(fmt.bits);
  checkPattern(start, fmt.bits);
  const seam = seamAfter(fmt);
  const dir = steps >= 0 ? 1 : -1;
  const path = [start];
  let crossed = false;
  let p = start;
  for (let i = 0; i < Math.abs(steps); i += 1) {
    const next = (((p + dir) % size) + size) % size;
    if ((dir > 0 && next === seam) || (dir < 0 && p === seam)) crossed = true;
    p = next;
    path.push(p);
  }
  return { path, crossedSeam: crossed };
}
