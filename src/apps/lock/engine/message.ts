import type { Bits } from './knapsack.ts';

/** Four weights hang outside, so a message is locked four bits at a time. */
export const GROUP = 4;
/** Two groups to a letter (ASCII, eight bits), three letters at most. */
export const MAX_BITS = 24;

export const groupsOf = (bits: Bits): number[][] => Array.from({ length: Math.ceil(bits.length / GROUP) }, (_, i) => bits.slice(i * GROUP, (i + 1) * GROUP));
export const bitsOfByte = (byte: number): number[] => Array.from({ length: 8 }, (_, i) => (byte >> (7 - i)) & 1);
export const bitsOfText = (text: string): number[] => [...text].flatMap((c) => bitsOfByte(c.charCodeAt(0)));
/** Eight bits back to a letter. What is no visible letter shows as a box. */
export function textOfBits(bits: Bits): string {
  let out = '';
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    const code = bits.slice(i, i + 8).reduce((v, b) => v * 2 + b, 0);
    out += code > 32 && code < 127 ? String.fromCharCode(code) : '□';
  }
  return out;
}

export interface Message {
  /** Null when it was written as bits. */
  readonly text: string | null;
  readonly bits: readonly number[];
}
/** Four or more digits of 0 and 1 are bits; anything else is taken as letters. Null: nothing usable. */
export function readMessage(input: string): Message | null {
  const clean = input.replace(/\s+/g, '');
  if (/^[01]{4,}$/.test(clean)) {
    const bits = [...clean].slice(0, MAX_BITS).map(Number);
    while (bits.length % GROUP) bits.push(0);
    return { text: null, bits };
  }
  const text = [...clean].filter((c) => c > ' ' && c < '\x7f').slice(0, MAX_BITS / 8).join('');
  return text ? { text, bits: bitsOfText(text) } : null;
}
