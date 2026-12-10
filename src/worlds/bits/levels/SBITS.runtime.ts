import type { GradeResult } from '../../../platform/contracts.ts';
import { INT_ENCODINGS, type IntEncoding, type IntFormat } from '../engine/integers.ts';
import { encodeFloat8 } from '../engine/float8.ts';
import { isIntIn, isRecord } from './common.ts';

/** S-BITS 编码实验台: free play with integer encodings, the S1E3M4 float and UTF-8 text. */

export type SandboxTab = 'int' | 'float' | 'text';
export const SANDBOX_TABS: readonly SandboxTab[] = ['int', 'float', 'text'];
export const INT_WIDTHS: readonly (4 | 8)[] = [4, 8];
export const TEXT_MAX = 12;

export interface SBitsState {
  readonly tab: SandboxTab;
  readonly intBits: 4 | 8;
  readonly intPattern: number;
  /** Encoding the ring is drawn in. */
  readonly view: IntEncoding;
  readonly floatPattern: number;
  /** Last number typed into the float box (as text). */
  readonly floatInput: string;
  readonly text: string;
  readonly tick: number;
}

export type SBitsAction =
  | { readonly type: 'setTab'; readonly tab: SandboxTab }
  | { readonly type: 'setIntBits'; readonly bits: 4 | 8 }
  | { readonly type: 'toggleInt'; readonly bit: number }
  | { readonly type: 'setIntPattern'; readonly pattern: number }
  | { readonly type: 'setView'; readonly encoding: IntEncoding }
  | { readonly type: 'toggleFloat'; readonly bit: number }
  | { readonly type: 'setFloatInput'; readonly text: string }
  | { readonly type: 'setText'; readonly text: string };

export function intFormat(s: Pick<SBitsState, 'intBits' | 'view'>, encoding: IntEncoding = s.view): IntFormat {
  return { encoding, bits: s.intBits };
}

const INITIAL: SBitsState = { tab: 'int', intBits: 4, intPattern: 0b1011, view: 'twosComplement', floatPattern: 0b01101010, floatInput: '', text: 'Hi, 你好 😀', tick: 0 };

export function createSBitsState(draft?: unknown): SBitsState {
  if (!isRecord(draft)) return INITIAL;
  const { tab, intBits, intPattern, view, floatPattern, floatInput, text } = draft;
  if (
    !SANDBOX_TABS.includes(tab as SandboxTab) ||
    !INT_WIDTHS.includes(intBits as 4 | 8) ||
    !isIntIn(intPattern, 0, 2 ** (intBits as number) - 1) ||
    !INT_ENCODINGS.includes(view as IntEncoding) ||
    !isIntIn(floatPattern, 0, 255) ||
    typeof floatInput !== 'string' ||
    floatInput.length > 20 ||
    typeof text !== 'string' ||
    [...text].length > TEXT_MAX
  ) {
    return INITIAL;
  }
  return { ...INITIAL, tab: tab as SandboxTab, intBits: intBits as 4 | 8, intPattern, view: view as IntEncoding, floatPattern, floatInput, text };
}

export function serializeSBits(s: SBitsState): unknown {
  return { tab: s.tab, intBits: s.intBits, intPattern: s.intPattern, view: s.view, floatPattern: s.floatPattern, floatInput: s.floatInput, text: s.text };
}

/** Parses "2.625", "-3/8", "2 5/8" into a number; null when not a number. */
export function parseNumber(text: string): number | null {
  const t = text.trim().replace(/−/g, '-');
  if (/^-?\d+(\.\d+)?$/.test(t) || /^-?\.\d+$/.test(t)) return Number(t);
  const frac = /^(-?)(?:(\d+)\s+)?(\d+)\/(\d+)$/.exec(t);
  if (frac && Number(frac[4]) > 0) {
    const v = (frac[2] ? Number(frac[2]) : 0) + Number(frac[3]) / Number(frac[4]);
    return frac[1] ? -v : v;
  }
  return null;
}

export function reduceSBits(s: SBitsState, a: SBitsAction): SBitsState {
  switch (a.type) {
    case 'setTab':
      return SANDBOX_TABS.includes(a.tab) ? { ...s, tab: a.tab } : s;
    case 'setIntBits': {
      if (!INT_WIDTHS.includes(a.bits) || a.bits === s.intBits) return s;
      // Keep the low bits, sign-extend nothing: the pattern is just re-read at the new width.
      return { ...s, intBits: a.bits, intPattern: s.intPattern & (2 ** a.bits - 1), tick: s.tick + 1 };
    }
    case 'toggleInt':
      return isIntIn(a.bit, 0, s.intBits - 1) ? { ...s, intPattern: s.intPattern ^ (1 << a.bit), tick: s.tick + 1 } : s;
    case 'setIntPattern':
      return isIntIn(a.pattern, 0, 2 ** s.intBits - 1) ? { ...s, intPattern: a.pattern, tick: s.tick + 1 } : s;
    case 'setView':
      return INT_ENCODINGS.includes(a.encoding) ? { ...s, view: a.encoding } : s;
    case 'toggleFloat':
      return isIntIn(a.bit, 0, 7) ? { ...s, floatPattern: s.floatPattern ^ (1 << a.bit), tick: s.tick + 1 } : s;
    case 'setFloatInput': {
      const text = a.text.slice(0, 20);
      const x = parseNumber(text);
      return x === null ? { ...s, floatInput: text } : { ...s, floatInput: text, floatPattern: encodeFloat8(x).pattern, tick: s.tick + 1 };
    }
    case 'setText':
      return { ...s, text: [...a.text].slice(0, TEXT_MAX).join('') };
    default:
      return s;
  }
}

/** The bench has no right answer; grading just reports what is on it. */
export function gradeSBits(): GradeResult {
  return { passed: true, summary: '实验台没有标准答案，随便试', checks: [] };
}
