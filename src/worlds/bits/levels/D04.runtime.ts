import type { GradeCheck, GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { toBits } from '../engine/integers.ts';
import { asciiCode, bitmapBytes, formatCodePoint, hexToRgb, pixelBytes, rgbToHex, utf8Length, type Rgb } from '../engine/text.ts';
import { arrayOf, isIntIn, isRecord, nullOr, setAt } from './common.ts';

/**
 * D04 文字与像素: a character's ASCII byte, how many UTF-8 bytes four characters need, the three
 * bytes of a missing pixel, and the size of an uncompressed picture.
 */

export const D04_ASCII_CHAR = 'K';
export const D04_UTF8_CHARS: readonly string[] = ['A', 'é', '中', '😀'];
export const CHANNEL_LEVELS: readonly number[] = [0, 64, 128, 192, 255];
export const D04_SIZE_QUESTION = { width: 640, height: 480, bitsPerPixel: 24 } as const;

/**
 * 8×8 sprite; '?' is the pixel the player has to fill. Without its first row and column, and with
 * every coloured pixel written as 1, it is the course's 7×7 picture that the next act packs.
 */
const SPRITE_ROWS = ['........', '........', '.YYYYYYY', '.YYKYYKY', '.YYY?YYY', '.YYYY...', '.KYYK...', '........'];
export const SPRITE_PALETTE: Readonly<Record<string, Rgb>> = {
  '.': { r: 0, g: 0, b: 64 },
  Y: { r: 255, g: 192, b: 0 },
  K: { r: 64, g: 64, b: 64 },
};
// Each row-major pixel stores a two-bit index. Editing entry 11 changes only the missing tile.
const ENTRIES = ['.', 'Y', 'K', '?'];
const indices = SPRITE_ROWS.join('').split('').map(ch => ENTRIES.indexOf(ch));
export const spritePalette = (fill: Rgb | null) => ENTRIES.map(ch => ch === '?' ? fill : SPRITE_PALETTE[ch]);
export const SPRITE_SIZE = 8;
export const MISSING_INDEX = SPRITE_ROWS.join('').indexOf('?');
export const D04_TARGET_HEX = rgbToHex(SPRITE_PALETTE.Y);

/** The same picture in black and white: border cut off, 1 for the creature and 0 for the night. */
export const SPRITE_BITS: readonly (0 | 1)[] = SPRITE_ROWS.slice(1).flatMap((row) => row.slice(1).split('').map((ch) => (ch === '.' ? 0 : 1)));

/** Sprite colours row-major; the missing pixel is filled with `fill`. */
export function spritePixels(fill: Rgb | null): (Rgb | null)[] {
  const palette = spritePalette(fill);
  return indices.map(index => palette[index]);
}

export const D04_ROUNDS = [
  { kind: 'ascii', label: `${D04_ASCII_CHAR} 的 ASCII` },
  { kind: 'utf8', label: 'UTF-8 字节数' },
  { kind: 'pixel', label: '补一个像素' },
  { kind: 'size', label: '图片多大' },
] as const;

const N = D04_ROUNDS.length;

export interface D04State {
  readonly round: number;
  readonly asciiPattern: number;
  readonly utf8: readonly (number | null)[];
  readonly rgb: readonly [number, number, number];
  /** Raw text of the size answer, as typed. */
  readonly size: string;
  /** The press has come down on the four characters: their real bytes are on show. */
  readonly pressed: boolean;
  /** Bytes handed to the big print when it was last developed. */
  readonly developed: number | null;
  readonly tick: number;
}

export type D04Action =
  | { readonly type: 'selectRound'; readonly index: number }
  | { readonly type: 'toggle'; readonly bit: number }
  | { readonly type: 'setUtf8'; readonly index: number; readonly bytes: number }
  | { readonly type: 'setChannel'; readonly channel: 0 | 1 | 2; readonly value: number }
  | { readonly type: 'setSize'; readonly text: string }
  /** Puts a whole byte on the keys at once, such as the one brought from the last chapter. */
  | { readonly type: 'loadByte'; readonly pattern: number }
  | { readonly type: 'press' }
  | { readonly type: 'develop' };

export function createD04State(draft?: unknown): D04State {
  const base: D04State = { round: 0, asciiPattern: 0, utf8: D04_UTF8_CHARS.map(() => null), rgb: [0, 0, 0], size: '', pressed: false, developed: null, tick: 0 };
  if (!isRecord(draft)) return base;
  const utf8 = arrayOf(draft.utf8, D04_UTF8_CHARS.length, nullOr((v): v is number => isIntIn(v, 1, 4)));
  const rgb = arrayOf(draft.rgb, 3, (v): v is number => isIntIn(v, 0, 255));
  if (!isIntIn(draft.round, 0, N - 1) || !isIntIn(draft.asciiPattern, 0, 255) || !utf8 || !rgb || typeof draft.size !== 'string' || draft.size.length > 20) return base;
  return { ...base, round: draft.round, asciiPattern: draft.asciiPattern, utf8, rgb: [rgb[0], rgb[1], rgb[2]], size: draft.size, pressed: draft.pressed === true && utf8.every((v) => v !== null), developed: isIntIn(draft.developed, 0, 1e12) ? draft.developed : null };
}

export function serializeD04(s: D04State): unknown {
  return { round: s.round, asciiPattern: s.asciiPattern, utf8: s.utf8, rgb: s.rgb, size: s.size, pressed: s.pressed, developed: s.developed };
}

export function reduceD04(s: D04State, a: D04Action): D04State {
  switch (a.type) {
    case 'selectRound':
      return isIntIn(a.index, 0, N - 1) ? { ...s, round: a.index } : s;
    case 'toggle':
      return isIntIn(a.bit, 0, 7) ? { ...s, asciiPattern: s.asciiPattern ^ (1 << a.bit), tick: s.tick + 1 } : s;
    case 'setUtf8':
      if (!isIntIn(a.index, 0, D04_UTF8_CHARS.length - 1) || !isIntIn(a.bytes, 1, 4)) return s;
      return { ...s, utf8: setAt(s.utf8, a.index, a.bytes), tick: s.tick + 1 };
    case 'setChannel': {
      if (!isIntIn(a.channel, 0, 2) || !isIntIn(a.value, 0, 255)) return s;
      const rgb = [...s.rgb] as [number, number, number];
      rgb[a.channel] = a.value;
      return { ...s, rgb, tick: s.tick + 1 };
    }
    case 'setSize':
      return { ...s, size: a.text.slice(0, 20) };
    case 'loadByte':
      return isIntIn(a.pattern, 0, 255) ? { ...s, asciiPattern: a.pattern, tick: s.tick + 1 } : s;
    case 'press':
      // guess first: the bytes stay hidden until every character has a number
      return s.utf8.every((v) => v !== null) ? { ...s, pressed: true, tick: s.tick + 1 } : s;
    case 'develop': {
      const bytes = parseSize(s.size);
      return bytes === null ? s : { ...s, developed: bytes, tick: s.tick + 1 };
    }
    default:
      return s;
  }
}

/** Parses the size answer: digits with optional spaces or commas. */
export function parseSize(text: string): number | null {
  const t = text.replace(/[\s,，_]/g, '');
  return /^\d{1,12}$/.test(t) ? Number(t) : null;
}

/** Rows of the big picture that this many bytes can fill; the last one may be broken off. */
export function developedRows(bytes: number): number {
  const q = D04_SIZE_QUESTION;
  return Math.min(q.height, bytes / bitmapBytes(q.width, 1, q.bitsPerPixel));
}

export function gradeD04(s: D04State): GradeResult {
  const checks: GradeCheck[] = [];
  const focus: number[] = [];
  const add = (round: number, c: GradeCheck) => {
    checks.push(c);
    if (!c.passed) focus.push(round);
  };
  const code = asciiCode(D04_ASCII_CHAR) as number;
  add(0, {
    label: `「${D04_ASCII_CHAR}」的 ASCII 字节`,
    passed: s.asciiPattern === code,
    detail: s.asciiPattern === code ? `${toBits(code, 8)} = ${code}` : `${toBits(s.asciiPattern, 8)} = ${s.asciiPattern}，是「${s.asciiPattern < 128 && s.asciiPattern >= 32 ? String.fromCharCode(s.asciiPattern) : '?'}」`,
  });
  D04_UTF8_CHARS.forEach((ch, i) => {
    const cp = ch.codePointAt(0) as number;
    const want = utf8Length(cp);
    const got = s.utf8[i];
    add(1, {
      label: `「${ch}」${formatCodePoint(cp)} 的 UTF-8 字节数`,
      passed: got === want,
      detail: got === null ? '还没选' : got === want ? `${want} 字节` : `选了 ${got}，看看码点落在哪个区间`,
    });
  });
  const want = pixelBytes(hexToRgb(D04_TARGET_HEX));
  const okPixel = want.every((v, i) => v === s.rgb[i]);
  add(2, { label: `缺的像素调成 ${D04_TARGET_HEX}`, passed: okPixel, detail: `现在是 ${rgbToHex({ r: s.rgb[0], g: s.rgb[1], b: s.rgb[2] })}` });
  const q = D04_SIZE_QUESTION;
  const bytes = bitmapBytes(q.width, q.height, q.bitsPerPixel);
  const got = parseSize(s.size);
  add(3, {
    label: `${q.width}×${q.height}、${q.bitsPerPixel} 位色的图片字节数`,
    passed: got === bytes,
    detail: got === null ? '还没填，或者填的不是整数' : got === bytes ? `${bytes} 字节` : got === q.width * q.height * q.bitsPerPixel ? '这是位数，再除以 8 换成字节' : got === q.width * q.height ? '这是像素个数，每个像素还要 3 字节' : got < bytes ? `${got} 字节只够显影 ${Math.floor(developedRows(got))} 行，一共 ${q.height} 行` : `多了 ${got - bytes} 字节，每个像素只要 ${q.bitsPerPixel / 8} 字节`,
  });
  const passedCount = checks.filter((c) => c.passed).length;
  return {
    passed: focus.length === 0,
    summary: focus.length === 0 ? `全部 ${checks.length} 项都对了` : `对了 ${passedCount} / ${checks.length} 项，先看「${checks.find((c) => !c.passed)?.label}」`,
    checks,
    focus: focus.length ? { round: focus[0] } : undefined,
  };
}

export function autoSolveD04(start: D04State): TimedAction<D04Action>[] {
  const out: TimedAction<D04Action>[] = [];
  let s = start;
  const push = (action: D04Action, delayMs: number, caption: string) => {
    out.push({ action, delayMs, caption });
    s = reduceD04(s, action);
  };
  const code = asciiCode(D04_ASCII_CHAR) as number;
  push({ type: 'selectRound', index: 0 }, 400, `「${D04_ASCII_CHAR}」在 ASCII 表里是 ${code}，也就是 0x${code.toString(16).toUpperCase()}。`);
  const flips = [7, 6, 5, 4, 3, 2, 1, 0].filter((b) => ((s.asciiPattern ^ code) >> b) & 1);
  const parts = [7, 6, 5, 4, 3, 2, 1, 0].filter((b) => (code >> b) & 1).map((b) => 2 ** b);
  flips.forEach((bit, k) => push({ type: 'toggle', bit }, 800, k === 0 ? `${code} = ${parts.join(' + ')}，把这几位拨成 1。` : `拨第 ${bit} 位（${2 ** bit}）。`));
  push({ type: 'selectRound', index: 1 }, 1000, 'UTF-8 看码点大小决定用几个字节。');
  const why = ['A 是 U+0041，ASCII 范围内，1 字节。', 'é 是 U+00E9，超过 U+007F，2 字节。', '中 是 U+4E2D，在 U+0800–FFFF 之间，3 字节。', '😀 是 U+1F600，超过 U+FFFF，要 4 字节。'];
  D04_UTF8_CHARS.forEach((ch, i) => push({ type: 'setUtf8', index: i, bytes: utf8Length(ch.codePointAt(0) as number) }, 1100, why[i]));
  push({ type: 'press' }, 1100, '压下去核对：每个字符真的变成了这么多个字节。');
  push({ type: 'selectRound', index: 2 }, 1000, `一个像素 = 红、绿、蓝 3 个字节。${D04_TARGET_HEX} 拆成 FF、C0、00。`);
  const target = pixelBytes(hexToRgb(D04_TARGET_HEX));
  const names = ['红', '绿', '蓝'];
  target.forEach((v, i) => push({ type: 'setChannel', channel: i as 0 | 1 | 2, value: v }, 1000, `${names[i]} = 0x${v.toString(16).toUpperCase().padStart(2, '0')} = ${v}。`));
  const q = D04_SIZE_QUESTION;
  push({ type: 'selectRound', index: 3 }, 1000, `${q.width} × ${q.height} = ${q.width * q.height} 个像素。`);
  push({ type: 'setSize', text: String(bitmapBytes(q.width, q.height, q.bitsPerPixel)) }, 1500, `每个像素 ${q.bitsPerPixel / 8} 字节：${q.width * q.height} × 3 = ${bitmapBytes(q.width, q.height, q.bitsPerPixel)} 字节，正好 900 KB（1 KB = 1024 字节）。`);
  push({ type: 'develop' }, 1500, '用这么多字节去显影：刚好铺满整张图，一个不多，一个不少。');
  return out;
}

export function d04RoundState(s: D04State, i: number, failed: number | null): 'todo' | 'done' | 'fail' {
  if (failed === i) return 'fail';
  const touched = [s.asciiPattern !== 0, s.utf8.every((v) => v !== null), s.rgb.some((v) => v !== 0), s.size.trim() !== ''][i];
  return touched ? 'done' : 'todo';
}
