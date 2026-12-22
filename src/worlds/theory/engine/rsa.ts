/**
 * RSA with small primes. The level works with p = 5, q = 19, n = 95, e = 5, d = 29.
 *
 * The textbook's own pair is 7 and 13 (Brookshear §12.6: n = 91, e = 5, d = 29). It will not do here:
 * every exponent that works on 91 undoes itself (e·e leaves 1 on division by 12), so the published
 * key would open the lock it has just shut.
 *
 * All arithmetic is bigint so m^e can be shown exactly when it is small enough to print.
 */

export function mod(a: bigint, m: bigint): bigint {
  const r = a % m;
  return r < 0n ? r + m : r;
}

export function gcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) [x, y] = [y, x % y];
  return x;
}

export interface EgcdRow {
  readonly q: bigint | null;
  readonly r: bigint;
  readonly s: bigint;
  readonly t: bigint;
}

/**
 * Extended Euclid as a table: each row keeps r = s·a + t·b. The last non-zero r is gcd(a, b).
 */
export function egcdTable(a: bigint, b: bigint): EgcdRow[] {
  const rows: EgcdRow[] = [
    { q: null, r: a, s: 1n, t: 0n },
    { q: null, r: b, s: 0n, t: 1n },
  ];
  while (rows[rows.length - 1].r !== 0n) {
    const p = rows[rows.length - 2];
    const c = rows[rows.length - 1];
    const q = p.r / c.r;
    rows.push({ q, r: p.r - q * c.r, s: p.s - q * c.s, t: p.t - q * c.t });
  }
  return rows;
}

export function egcd(a: bigint, b: bigint): { g: bigint; x: bigint; y: bigint } {
  const rows = egcdTable(a, b);
  const last = rows[rows.length - 2];
  return { g: last.r, x: last.s, y: last.t };
}

/** x with a·x ≡ 1 (mod m), or null when gcd(a, m) ≠ 1. */
export function modInverse(a: bigint, m: bigint): bigint | null {
  const { g, x } = egcd(mod(a, m), m);
  return g === 1n ? mod(x, m) : null;
}

/** Square-and-multiply. */
export function modPow(base: bigint, exp: bigint, m: bigint): bigint {
  if (m === 1n) return 0n;
  let result = 1n;
  let b = mod(base, m);
  let e = exp;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % m;
    b = (b * b) % m;
    e >>= 1n;
  }
  return result;
}

export type PowOp = 'mul' | 'square';

export interface PowStep {
  readonly op: PowOp;
  /** Exponent reached after this op. */
  readonly k: bigint;
  /** base^k mod m. */
  readonly value: bigint;
}

/**
 * The shortest left-to-right square-and-multiply plan for base^exp mod m, starting from
 * 1 with exponent 0: read exp's bits from the top; each bit squares (except the first), each 1 bit multiplies.
 */
export function powPlan(base: bigint, exp: bigint, m: bigint): PowStep[] {
  const steps: PowStep[] = [];
  let k = 0n;
  let v = 1n;
  const bits = exp.toString(2);
  if (exp === 0n) return steps;
  [...bits].forEach((bit, i) => {
    if (i > 0) {
      k *= 2n;
      v = (v * v) % m;
      steps.push({ op: 'square', k, value: v });
    }
    if (bit === '1') {
      k += 1n;
      v = (v * mod(base, m)) % m;
      steps.push({ op: 'mul', k, value: v });
    }
  });
  return steps;
}

export function isPrime(n: bigint): boolean {
  if (n < 2n) return false;
  for (let d = 2n; d * d <= n; d += 1n) if (n % d === 0n) return false;
  return true;
}

export interface RsaKeys {
  readonly p: bigint;
  readonly q: bigint;
  readonly n: bigint;
  readonly phi: bigint;
  readonly e: bigint;
  readonly d: bigint;
}

export type KeyError = 'p-not-prime' | 'q-not-prime' | 'same-primes' | 'e-range' | 'e-not-coprime';

/** Builds keys from two distinct primes and a public exponent coprime to (p−1)(q−1). */
export function makeKeys(p: bigint, q: bigint, e: bigint): { ok: true; keys: RsaKeys } | { ok: false; error: KeyError } {
  if (!isPrime(p)) return { ok: false, error: 'p-not-prime' };
  if (!isPrime(q)) return { ok: false, error: 'q-not-prime' };
  if (p === q) return { ok: false, error: 'same-primes' };
  const phi = (p - 1n) * (q - 1n);
  if (e <= 1n || e >= phi) return { ok: false, error: 'e-range' };
  const d = modInverse(e, phi);
  if (d === null) return { ok: false, error: 'e-not-coprime' };
  return { ok: true, keys: { p, q, n: p * q, phi, e, d } };
}

export function encrypt(m: bigint, e: bigint, n: bigint): bigint {
  if (m < 0n || m >= n) throw new RangeError('message must satisfy 0 ≤ m < n');
  return modPow(m, e, n);
}

export function decrypt(c: bigint, d: bigint, n: bigint): bigint {
  return modPow(c, d, n);
}

export const COURSE_KEYS: RsaKeys = { p: 5n, q: 19n, n: 95n, phi: 72n, e: 5n, d: 29n };

/**
 * What someone without the private key can do: try 1, 2, 3, … as the opening exponent until every
 * message comes back. With a modulus this small it is over after a few dozen tries.
 */
export function triesToOpen(e: bigint, n: bigint, limit = 1000): number | null {
  for (let d = 1; d <= limit; d += 1) {
    let all = true;
    for (let m = 2n; m < n && all; m += 1n) all = modPow(modPow(m, e, n), BigInt(d), n) === m;
    if (all) return d;
  }
  return null;
}
