import type { GradeCheck, GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { COURSE_KEYS, gcd, makeKeys, modInverse, modPow, powPlan, triesToOpen, type PowOp, type PowStep } from '../engine/rsa.ts';
import { gradeFromChecks, isIntIn, isRecord, isStr, scriptBuilder, setAt } from './common.ts';

/**
 * T05 RSA. With the primes p = 5, q = 19: work out n and φ, pick e, find d, encrypt "HI" and
 * decrypt a reply on a clock ring of n positions using multiply and square steps.
 */

export const P = Number(COURSE_KEYS.p);
export const Q = Number(COURSE_KEYS.q);
export const MOD = P * Q;
export const PHI = (P - 1) * (Q - 1);
export const E_CHOICES: readonly number[] = [4, 5, 6, 9, 11];
export const MESSAGE = 'HI';
/** The reply your friend encrypts with your public key; only its encryption is shown. K, L and M would come out unchanged. */
export const REPLY = 'YO';
export const NUM_MAX = 6;

/** `pick` is the thief's side of the door: no key, only patience. It is not graded. */
export type T05Tab = 'keys' | 'enc' | 'dec' | 'pick';
const TABS: readonly T05Tab[] = ['keys', 'enc', 'dec', 'pick'];
/** How long the modulus can be made, in bits. The first is the dial in the room, the last what real sites use. */
export const KEY_BITS: readonly number[] = [7, 16, 32, 64, 128, 256, 2048];
export const TRY_GUESSES: readonly string[] = ['十来次以内就开', '要试二三十次', '试完九十多把也开不了'];
export type RingMode = 'enc' | 'dec';

export interface Ring {
  readonly mode: RingMode;
  readonly index: number;
  readonly value: number;
  readonly k: number;
  /** Raw product before reducing mod n, for the "wraps around" caption. */
  readonly raw: number | null;
  readonly prev: number | null;
}

export interface T05State {
  readonly tab: T05Tab;
  readonly n: string;
  readonly phi: string;
  readonly e: number | null;
  readonly d: string;
  readonly enc: readonly (number | null)[];
  readonly dec: readonly (number | null)[];
  readonly ring: Ring;
  readonly tick: number;
  /** Keys the thief has tried so far, how many the player thought it would take, and how long the key is. */
  readonly tried: number;
  readonly guess: number | null;
  readonly bits: number;
  /** The thief goes on from key to key without being told. */
  readonly rush: boolean;
}

export type T05Action =
  | { readonly type: 'tab'; readonly tab: T05Tab }
  | { readonly type: 'field'; readonly field: 'n' | 'phi' | 'd'; readonly text: string }
  | { readonly type: 'pickE'; readonly e: number }
  | { readonly type: 'ringSelect'; readonly mode: RingMode; readonly index: number }
  | { readonly type: 'mul' }
  | { readonly type: 'square' }
  | { readonly type: 'ringReset' }
  | { readonly type: 'commit' }
  /** Turn the key by one tooth: the next step of its exponent. */
  | { readonly type: 'turnKey' }
  | { readonly type: 'guess'; readonly index: number }
  | { readonly type: 'tryKey' }
  | { readonly type: 'rush'; readonly on: boolean }
  | { readonly type: 'bits'; readonly index: number };

export function codes(text: string): number[] {
  return [...text].map((c) => c.charCodeAt(0));
}

export function letter(code: number | null): string {
  return code !== null && code >= 32 && code < 127 ? String.fromCharCode(code) : '?';
}

function num(text: string): number | null {
  return /^\d{1,6}$/.test(text) ? Number(text) : null;
}

/** The player's public key if n and e are right (the friend can only encrypt with a working key). */
export function publicKey(s: T05State): { n: number; e: number } | null {
  if (num(s.n) !== MOD || s.e === null) return null;
  const k = makeKeys(COURSE_KEYS.p, COURSE_KEYS.q, BigInt(s.e));
  return k.ok ? { n: MOD, e: s.e } : null;
}

/** Ciphertexts of the reply under the player's public key, computed by the engine. */
export function replyCipher(s: T05State): number[] | null {
  const pk = publicKey(s);
  return pk ? codes(REPLY).map((m) => Number(modPow(BigInt(m), BigInt(pk.e), BigInt(pk.n)))) : null;
}

/** Exponent the ring should reach for the current mode: e to encrypt, the true d to decrypt. */
export function trueD(e: number | null): number | null {
  if (e === null) return null;
  const d = modInverse(BigInt(e), (COURSE_KEYS.p - 1n) * (COURSE_KEYS.q - 1n));
  return d === null ? null : Number(d);
}

export function ringBase(s: T05State, mode = s.ring.mode, index = s.ring.index): number | null {
  if (mode === 'enc') return codes(MESSAGE)[index] ?? null;
  return replyCipher(s)?.[index] ?? null;
}

/** The exponent of the key in the lock: the public one to lock, the player's own private one to open. */
export function keyExponent(s: T05State): number | null {
  const x = s.ring.mode === 'enc' ? s.e : num(s.d);
  return x !== null && x >= 1 && x <= 64 ? x : null;
}

/** The teeth of that key, one for every step. */
export function keyTeeth(s: T05State): readonly PowStep[] {
  const base = ringBase(s);
  const x = keyExponent(s);
  return base === null || x === null ? [] : powPlan(BigInt(base), BigInt(x), BigInt(MOD));
}

/** The tooth that comes next, `done` at the end, `off` when the hand was moved off the key's path. */
export function nextTooth(s: T05State): PowOp | 'done' | 'off' {
  const teeth = keyTeeth(s);
  if (s.ring.k === 0) return teeth[0]?.op ?? 'off';
  const at = teeth.findIndex((t) => Number(t.k) === s.ring.k);
  return at < 0 ? 'off' : (teeth[at + 1]?.op ?? 'done');
}

/** Which of TRY_GUESSES a number of tries belongs to. */
export const guessFor = (tries: number): number => (tries <= 15 ? 0 : tries < MOD - 5 ? 1 : 2);

/** The thief works on the player's public key, or on the example one while there is none. */
export function thiefNeeds(s: T05State): number {
  return triesToOpen(BigInt(publicKey(s)?.e ?? Number(COURSE_KEYS.e)), BigInt(MOD)) ?? MOD;
}

/** The locked letter in the thief's hands, and what the last key made of it. A letter that is not the right one gives itself away: locked again, it does not come out as `stolen`. */
export function lastTry(s: T05State): { readonly stolen: number; readonly value: number; readonly letter: string | null } {
  const n = BigInt(MOD);
  const stolen = modPow(BigInt(codes(MESSAGE)[0]), BigInt(publicKey(s)?.e ?? Number(COURSE_KEYS.e)), n);
  const value = Number(modPow(stolen, BigInt(Math.max(1, s.tried)), n));
  return { stolen: Number(stolen), value, letter: value >= 65 && value <= 90 ? letter(value) : null };
}

const FRESH_RING: Ring = { mode: 'enc', index: 0, value: 1, k: 0, raw: null, prev: null };

/** Work done on the dial of 91 cells this level had before: none of its numbers fit the new one. */
export const outgrownT05 = (draft: unknown): string | null =>
  isRecord(draft) && draft.n === '91' && draft.mod !== MOD ? `转盘从 91 格换成了 ${MOD} 格，旧的钥匙转不动新锁，要重新配一把。旧草稿另存了一份，导出存档时会带上。` : null;

export function createT05State(draft?: unknown): T05State {
  const base: T05State = {
    tab: 'keys',
    n: '',
    phi: '',
    e: null,
    d: '',
    enc: codes(MESSAGE).map(() => null),
    dec: codes(REPLY).map(() => null),
    ring: FRESH_RING,
    tick: 0,
    tried: 0,
    guess: null,
    bits: 0,
    rush: false,
  };
  if (!isRecord(draft)) return base;
  const { n, phi, d, e, enc, dec, tab } = draft;
  if (outgrownT05(draft)) return base;
  if (!isStr(n, NUM_MAX) || !isStr(phi, NUM_MAX) || !isStr(d, NUM_MAX)) return base;
  if (!(e === null || (typeof e === 'number' && E_CHOICES.includes(e)))) return base;
  const okArr = (a: unknown, len: number): a is (number | null)[] => Array.isArray(a) && a.length === len && a.every((x) => x === null || isIntIn(x, 0, MOD - 1));
  if (!okArr(enc, MESSAGE.length) || !okArr(dec, REPLY.length)) return base;
  return { ...base, tab: TABS.includes(tab as T05Tab) ? (tab as T05Tab) : 'keys', ring: { ...FRESH_RING, mode: tab === 'dec' ? 'dec' : 'enc' }, n, phi, d, e, enc, dec };
}

export function serializeT05(s: T05State): unknown {
  return { tab: s.tab, n: s.n, phi: s.phi, e: s.e, d: s.d, enc: s.enc, dec: s.dec, mod: MOD };
}

export function reduceT05(s: T05State, a: T05Action): T05State {
  const r = s.ring;
  switch (a.type) {
    case 'tab':
      if (a.tab === s.tab || !TABS.includes(a.tab)) return s;
      return { ...s, tab: a.tab, rush: false, ring: a.tab === 'enc' || a.tab === 'dec' ? { ...FRESH_RING, mode: a.tab } : r };
    case 'field': {
      const text = typeof a.text === 'string' ? a.text.replace(/\D/g, '').slice(0, NUM_MAX) : '';
      if (!['n', 'phi', 'd'].includes(a.field) || text === s[a.field]) return s;
      return { ...s, [a.field]: text };
    }
    case 'pickE':
      return E_CHOICES.includes(a.e) && a.e !== s.e ? { ...s, e: a.e, dec: s.dec.map(() => null), tried: 0, rush: false } : s;
    case 'ringSelect': {
      const len = a.mode === 'enc' ? MESSAGE.length : REPLY.length;
      if ((a.mode !== 'enc' && a.mode !== 'dec') || !isIntIn(a.index, 0, len - 1)) return s;
      return { ...s, ring: { ...FRESH_RING, mode: a.mode, index: a.index }, tick: s.tick + 1 };
    }
    case 'mul': {
      const b = ringBase(s);
      if (b === null || r.k >= 64) return s;
      const raw = r.value * b;
      return { ...s, ring: { ...r, value: raw % MOD, k: r.k + 1, raw, prev: r.value }, tick: s.tick + 1 };
    }
    case 'square': {
      if (ringBase(s) === null || r.k === 0 || r.k >= 64) return s;
      const raw = r.value * r.value;
      return { ...s, ring: { ...r, value: raw % MOD, k: r.k * 2, raw, prev: r.value }, tick: s.tick + 1 };
    }
    case 'ringReset':
      return r.k === 0 ? s : { ...s, ring: { ...r, value: 1, k: 0, raw: null, prev: r.value }, tick: s.tick + 1 };
    case 'commit': {
      if (r.k === 0 || ringBase(s) === null) return s;
      const key = r.mode === 'enc' ? 'enc' : 'dec';
      return { ...s, [key]: setAt(s[key], r.index, r.value), tick: s.tick + 1 };
    }
    case 'turnKey': {
      const op = nextTooth(s);
      return op === 'mul' || op === 'square' ? reduceT05(s, { type: op }) : s;
    }
    case 'guess':
      return isIntIn(a.index, 0, TRY_GUESSES.length - 1) && s.tried === 0 ? { ...s, guess: a.index } : s;
    case 'tryKey': {
      const needs = thiefNeeds(s);
      return s.tried < needs ? { ...s, tried: s.tried + 1, tick: s.tick + 1, rush: s.rush && s.tried + 1 < needs } : s;
    }
    case 'rush':
      return a.on !== s.rush && (!a.on || (s.guess !== null && s.tried < thiefNeeds(s))) ? { ...s, rush: a.on } : s;
    case 'bits':
      return isIntIn(a.index, 0, KEY_BITS.length - 1) && a.index !== s.bits ? { ...s, bits: a.index } : s;
    default:
      return s;
  }
}

export function gradeT05(s: T05State): GradeResult {
  const n = num(s.n);
  const phi = num(s.phi);
  const keys = s.e === null ? null : makeKeys(COURSE_KEYS.p, COURSE_KEYS.q, BigInt(s.e));
  const d = num(s.d);
  const dTrue = trueD(s.e);
  const checks: GradeCheck[] = [
    { label: 'n = p × q', passed: n === MOD, detail: n === null ? '还没填' : n === MOD ? `${P} × ${Q} = ${MOD}` : `${n} 不对，n 是两个素数的乘积` },
    { label: 'φ = (p − 1)(q − 1)', passed: phi === PHI, detail: phi === null ? '还没填' : phi === PHI ? `${P - 1} × ${Q - 1} = ${PHI}` : `${phi} 不对` },
    {
      label: '公钥 e 与 φ 互素',
      passed: Boolean(keys?.ok),
      detail: s.e === null ? '还没选' : keys?.ok ? `gcd(${s.e}, ${PHI}) = 1` : `gcd(${s.e}, ${PHI}) = ${gcd(BigInt(s.e), BigInt(PHI))}，找不到 d`,
    },
    {
      label: '私钥 d：e × d ≡ 1 (mod φ)',
      passed: d !== null && dTrue !== null && d === dTrue,
      detail: d === null ? '还没填' : dTrue === null ? '先选一个能用的 e' : d === dTrue ? `${s.e} × ${d} = ${s.e! * d} = ${Math.floor((s.e! * d) / PHI)} × ${PHI} + 1` : `${s.e} × ${d} 除以 ${PHI} 余 ${(s.e! * d) % PHI}，不是 1`,
    },
  ];
  codes(MESSAGE).forEach((m, i) => {
    const want = s.e === null ? null : Number(modPow(BigInt(m), BigInt(s.e), BigInt(MOD)));
    const got = s.enc[i];
    checks.push({
      label: `加密 ${MESSAGE[i]}（${m}）`,
      passed: want !== null && got === want,
      detail: got === null ? '还没记下密文' : want === null ? '先选 e' : got === want ? `${m}^${s.e} mod ${MOD} = ${want}` : `记下的是 ${got}，${m}^${s.e} mod ${MOD} 应当是 ${want}`,
    });
  });
  const cipher = replyCipher(s);
  codes(REPLY).forEach((m, i) => {
    const got = s.dec[i];
    checks.push({
      label: `解密第 ${i + 1} 个密文`,
      passed: cipher !== null && got === m,
      detail: cipher === null ? '先把 n 和 e 弄对，朋友才能用你的公钥加密' : got === null ? '还没记下明文' : got === m ? `${cipher[i]}^d mod ${MOD} = ${m}，是字母 ${letter(m)}` : `得到 ${got}，指数要等于 d 才能还原`,
    });
  });
  return gradeFromChecks(checks);
}

function ringScript(b: ReturnType<typeof scriptBuilder<T05State, T05Action>>, mode: RingMode, index: number, exp: number, what: string): void {
  b.push({ type: 'ringSelect', mode, index }, 700, `${what}：从 1 开始，转到 ${ringBase(b.state, mode, index)} 的 ${exp} 次方。`);
  const base = ringBase(b.state, mode, index)!;
  for (const st of powPlan(BigInt(base), BigInt(exp), BigInt(MOD))) {
    b.push(st.op === 'mul' ? { type: 'mul' } : { type: 'square' }, 520, st.op === 'mul' ? `乘一次底数，指数到 ${st.k}，指针落在 ${st.value}。` : `平方，指数翻倍到 ${st.k}，指针落在 ${st.value}。`);
  }
  b.push({ type: 'commit' }, 650, `记下 ${b.state.ring.value}。`);
}

export function autoSolveT05(start: T05State): TimedAction<T05Action>[] {
  const b = scriptBuilder(start, reduceT05);
  const e = Number(COURSE_KEYS.e);
  const d = Number(COURSE_KEYS.d);
  b.push({ type: 'tab', tab: 'keys' }, 500, `本关选的两个素数是 p = ${P}，q = ${Q}。`);
  b.push({ type: 'field', field: 'n', text: String(MOD) }, 1100, `n = ${P} × ${Q} = ${MOD}，公开。`);
  b.push({ type: 'field', field: 'phi', text: String(PHI) }, 1100, `φ = ${P - 1} × ${Q - 1} = ${PHI}，保密。`);
  b.push({ type: 'pickE', e }, 1200, `e 要和 ${PHI} 没有公因数：${E_CHOICES.filter((x) => trueD(x) === null).join('、')} 都不行，这里选 ${e}。`);
  b.push({ type: 'field', field: 'd', text: String(d) }, 1500, `扩展欧几里得：${e} × ${d} = ${e * d} = ${Math.floor((e * d) / PHI)} × ${PHI} + 1，所以 d = ${d}。`);
  b.push({ type: 'tab', tab: 'enc' }, 900, `加密 ${MESSAGE}：${[...MESSAGE].map((c, i) => `${c} 的编码是 ${codes(MESSAGE)[i]}`).join('，')}，都比 ${MOD} 小。`);
  codes(MESSAGE).forEach((_, i) => ringScript(b, 'enc', i, e, `加密 ${MESSAGE[i]}`));
  b.push({ type: 'tab', tab: 'dec' }, 900, `朋友用你的公钥 (${MOD}, ${e}) 回了两个数，用私钥 d = ${d} 解开。`);
  codes(REPLY).forEach((_, i) => ringScript(b, 'dec', i, d, `解密第 ${i + 1} 个数`));
  return b.actions;
}
