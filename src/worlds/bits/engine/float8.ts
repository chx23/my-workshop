/**
 * The textbook one-byte floating-point format S1E3M4 (Brookshear §1.7, course slides Ch1 p47–53).
 *
 *   bit 7      sign (1 = negative)
 *   bits 6–4   exponent, 3-bit excess-4 (000 = −4 … 111 = +3)
 *   bits 3–0   mantissa with the radix point at its LEFT: .m3 m2 m1 m0
 *
 *   value = (−1)^s × .mmmm₂ × 2^(e − 4)
 *
 * Encoding is normalized (the mantissa is copied starting at the leftmost 1) and extra bits
 * are chopped off (truncation toward zero). The all-zero byte is 0. See docs/specs/bits-engine.md.
 */

export const FLOAT8 = { bits: 8, expBits: 3, manBits: 4, bias: 4 } as const;
export const FLOAT8_MAX = 7.5; // 0 111 1111 = 111.1₂
export const FLOAT8_MIN_POSITIVE = 1 / 32; // 0 000 1000 = .1₂ × 2⁻⁴

export interface Float8Fields {
  readonly sign: 0 | 1;
  /** Raw 3-bit exponent field 0…7. */
  readonly exponentField: number;
  /** Exponent value after removing the excess-4 bias, −4…3. */
  readonly exponent: number;
  /** Raw 4-bit mantissa field 0…15. */
  readonly mantissa: number;
}

function checkByte(pattern: number): void {
  if (!Number.isInteger(pattern) || pattern < 0 || pattern > 255) throw new RangeError(`不是一个字节：${pattern}`);
}

export function splitFloat8(pattern: number): Float8Fields {
  checkByte(pattern);
  const exponentField = (pattern >> 4) & 0b111;
  return { sign: pattern >> 7 ? 1 : 0, exponentField, exponent: exponentField - FLOAT8.bias, mantissa: pattern & 0b1111 };
}

export function joinFloat8(sign: 0 | 1, exponentField: number, mantissa: number): number {
  return (sign << 7) | ((exponentField & 0b111) << 4) | (mantissa & 0b1111);
}

/** "0 110 1011" style grouping of a byte. */
export function float8Groups(pattern: number): string {
  const b = pattern.toString(2).padStart(8, '0');
  return `${b[0]} ${b.slice(1, 4)} ${b.slice(4)}`;
}

/** Decodes any byte literally, normalized or not. A zero mantissa decodes to 0. */
export function decodeFloat8(pattern: number): number {
  const f = splitFloat8(pattern);
  if (f.mantissa === 0) return 0;
  const magnitude = (f.mantissa / 16) * 2 ** f.exponent;
  return f.sign ? -magnitude : magnitude;
}

/** Normalized form: the mantissa starts with 1, or the byte is the all-zero 0. */
export function isNormalized(pattern: number): boolean {
  checkByte(pattern);
  return pattern === 0 || (pattern & 0b1000) !== 0;
}

export type Float8Status = 'zero' | 'exact' | 'truncated' | 'overflow' | 'underflow';

export interface Float8Encoding {
  readonly pattern: number;
  /** Value the byte actually stores. */
  readonly stored: number;
  readonly status: Float8Status;
  /** target − stored (truncation always loses magnitude, so this has the sign of the target). */
  readonly error: number;
  /** How many places the radix point moves from .mmmm (positive = right). Null for 0. */
  readonly shift: number | null;
  /** Bits of |target| that did not fit in the mantissa, e.g. "1" for 2 5/8. */
  readonly lostBits: string;
}

/**
 * Encodes a real number. Out-of-range magnitudes do not throw:
 *  - |x| ≥ 8 needs an exponent above +3 → `overflow`, stored as the largest magnitude 7.5;
 *  - 0 < |x| < 1/32 needs an exponent below −4 → `underflow`, stored as 0.
 */
export function encodeFloat8(x: number): Float8Encoding {
  if (!Number.isFinite(x)) throw new RangeError(`无法编码 ${x}`);
  if (x === 0) return { pattern: 0, stored: 0, status: 'zero', error: 0, shift: null, lostBits: '' };
  const sign: 0 | 1 = x < 0 ? 1 : 0;
  const a = Math.abs(x);
  // Find e with .1xxx ≤ a / 2^e < 1, i.e. 0.5 ≤ a / 2^e < 1.
  let e = 0;
  while (a / 2 ** e >= 1) e += 1;
  while (a / 2 ** e < 0.5) e -= 1;
  if (e > 3) {
    const pattern = joinFloat8(sign, 7, 15);
    const stored = decodeFloat8(pattern);
    return { pattern, stored, status: 'overflow', error: x - stored, shift: e, lostBits: '' };
  }
  if (e < -4) return { pattern: 0, stored: 0, status: 'underflow', error: x, shift: e, lostBits: '' };
  const frac = a / 2 ** e; // in [0.5, 1)
  const mantissa = Math.floor(frac * 16);
  const pattern = joinFloat8(sign, e + FLOAT8.bias, mantissa);
  const stored = decodeFloat8(pattern);
  const exact = stored === x;
  let lostBits = '';
  if (!exact) {
    let rest = frac * 16 - mantissa;
    for (let i = 0; i < 12 && rest > 0; i += 1) {
      rest *= 2;
      const bit = rest >= 1 ? 1 : 0;
      lostBits += bit;
      rest -= bit;
    }
    if (rest > 0) lostBits += '…';
  }
  return { pattern, stored, status: exact ? 'exact' : 'truncated', error: x - stored, shift: e, lostBits };
}

export interface Float8Value {
  readonly pattern: number;
  readonly value: number;
}

let cachedValues: Float8Value[] | null = null;

/** Every distinct representable value (normalized bytes plus 0), ascending. 129 entries. */
export function listFloat8Values(): readonly Float8Value[] {
  if (cachedValues) return cachedValues;
  const out: Float8Value[] = [{ pattern: 0, value: 0 }];
  for (let p = 1; p < 256; p += 1) {
    if (isNormalized(p) && (p & 0b1111) !== 0) out.push({ pattern: p, value: decodeFloat8(p) });
  }
  out.sort((x, y) => x.value - y.value);
  cachedValues = out;
  return out;
}

/** Distance from a positive representable value to the next one up (Infinity at the max). */
export function gapAbove(value: number): number {
  const list = listFloat8Values();
  const i = list.findIndex((v) => v.value === value);
  if (i < 0) throw new RangeError(`${value} 不能用 S1E3M4 精确表示`);
  return i + 1 < list.length ? list[i + 1].value - value : Infinity;
}

export interface Float8Sum {
  readonly a: number;
  readonly b: number;
  /** Mathematically exact a + b. */
  readonly exact: number;
  /** a + b stored back into one byte. */
  readonly result: Float8Encoding;
}

/** Adds two stored values exactly, then stores the sum into a byte (truncating). */
export function addFloat8(patternA: number, patternB: number): Float8Sum {
  const a = decodeFloat8(patternA);
  const b = decodeFloat8(patternB);
  return { a, b, exact: a + b, result: encodeFloat8(a + b) };
}

/** Left-to-right running sum, storing every partial result in a byte. */
export function sumInOrder(patterns: readonly number[]): { readonly steps: Float8Sum[]; readonly stored: number; readonly exact: number } {
  if (patterns.length === 0) return { steps: [], stored: 0, exact: 0 };
  const steps: Float8Sum[] = [];
  let acc = patterns[0];
  let exact = decodeFloat8(patterns[0]);
  for (let i = 1; i < patterns.length; i += 1) {
    const s = addFloat8(acc, patterns[i]);
    steps.push(s);
    acc = s.result.pattern;
    exact += decodeFloat8(patterns[i]);
  }
  return { steps, stored: decodeFloat8(acc), exact };
}

/** Pretty fraction for dyadic values: 2.625 → "2 5/8", −0.375 → "−3/8". */
export function formatDyadic(x: number): string {
  if (x === 0) return '0';
  const sign = x < 0 ? '−' : '';
  const a = Math.abs(x);
  const whole = Math.floor(a);
  let num = a - whole;
  let den = 1;
  while (num !== Math.floor(num) && den < 1 << 20) {
    num *= 2;
    den *= 2;
  }
  if (num === 0) return `${sign}${whole}`;
  const frac = `${num}/${den}`;
  return whole === 0 ? `${sign}${frac}` : `${sign}${whole} ${frac}`;
}
