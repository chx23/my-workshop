/**
 * Text and image encodings (Brookshear §1.4, course slides Ch1 p33–37):
 * ASCII, Unicode code points → UTF-8 bytes, RGB pixels and bitmap sizes.
 */

/** ASCII code (0–127) of a single character, or null if it is not ASCII. */
export function asciiCode(ch: string): number | null {
  const cp = ch.codePointAt(0);
  if (cp === undefined || [...ch].length !== 1 || cp > 0x7f) return null;
  return cp;
}

export function asciiChar(code: number): string {
  if (!Number.isInteger(code) || code < 0 || code > 0x7f) throw new RangeError(`ASCII 只有 0–127，收到 ${code}`);
  return String.fromCharCode(code);
}

export const MAX_CODE_POINT = 0x10ffff;

function checkCodePoint(cp: number): void {
  if (!Number.isInteger(cp) || cp < 0 || cp > MAX_CODE_POINT) throw new RangeError(`码点超出 Unicode 范围：${cp}`);
  if (cp >= 0xd800 && cp <= 0xdfff) throw new RangeError(`U+${cp.toString(16).toUpperCase()} 是代理区，不是字符`);
}

/** Number of UTF-8 bytes for a code point: 1 (≤ U+007F), 2 (≤ U+07FF), 3 (≤ U+FFFF), 4. */
export function utf8Length(cp: number): 1 | 2 | 3 | 4 {
  checkCodePoint(cp);
  if (cp <= 0x7f) return 1;
  if (cp <= 0x7ff) return 2;
  if (cp <= 0xffff) return 3;
  return 4;
}

/** UTF-8 bytes of one code point. */
export function utf8EncodeCodePoint(cp: number): number[] {
  const len = utf8Length(cp);
  if (len === 1) return [cp];
  const lead = [0, 0, 0b11000000, 0b11100000, 0b11110000][len];
  const bytes = new Array<number>(len);
  let rest = cp;
  for (let i = len - 1; i > 0; i -= 1) {
    bytes[i] = 0b10000000 | (rest & 0b111111);
    rest >>= 6;
  }
  bytes[0] = lead | rest;
  return bytes;
}

export interface EncodedChar {
  readonly char: string;
  readonly codePoint: number;
  readonly bytes: readonly number[];
}

/** Splits a string into characters (code points) with their UTF-8 bytes. */
export function utf8EncodeString(text: string): EncodedChar[] {
  return [...text].map((char) => {
    const codePoint = char.codePointAt(0) as number;
    return { char, codePoint, bytes: utf8EncodeCodePoint(codePoint) };
  });
}

export function utf8ByteLength(text: string): number {
  return utf8EncodeString(text).reduce((n, c) => n + c.bytes.length, 0);
}

/** Decodes UTF-8 bytes; throws on malformed or overlong sequences. */
export function utf8Decode(bytes: readonly number[]): string {
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const b0 = bytes[i];
    if (!Number.isInteger(b0) || b0 < 0 || b0 > 255) throw new RangeError(`第 ${i} 个不是字节`);
    const len = b0 < 0x80 ? 1 : b0 >> 5 === 0b110 ? 2 : b0 >> 4 === 0b1110 ? 3 : b0 >> 3 === 0b11110 ? 4 : 0;
    if (len === 0) throw new SyntaxError(`第 ${i} 个字节 ${hex2(b0)} 不能作为字符开头`);
    if (i + len > bytes.length) throw new SyntaxError('字节序列在字符中间断开');
    let cp = len === 1 ? b0 : b0 & (0xff >> (len + 1));
    for (let k = 1; k < len; k += 1) {
      const b = bytes[i + k];
      if (b >> 6 !== 0b10) throw new SyntaxError(`第 ${i + k} 个字节 ${hex2(b)} 应以 10 开头`);
      cp = (cp << 6) | (b & 0b111111);
    }
    if (utf8Length(cp) !== len) throw new SyntaxError(`U+${cp.toString(16).toUpperCase()} 用了过长的编码`);
    out += String.fromCodePoint(cp);
    i += len;
  }
  return out;
}

export function hex2(byte: number): string {
  return byte.toString(16).toUpperCase().padStart(2, '0');
}

export function formatCodePoint(cp: number): string {
  return `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`;
}

/* ---------------- images ---------------- */

export interface Rgb {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

function checkChannel(v: number): void {
  if (!Number.isInteger(v) || v < 0 || v > 255) throw new RangeError(`颜色分量必须是 0–255 的整数，收到 ${v}`);
}

/** A 24-bit RGB pixel as its three bytes. */
export function pixelBytes(p: Rgb): [number, number, number] {
  checkChannel(p.r);
  checkChannel(p.g);
  checkChannel(p.b);
  return [p.r, p.g, p.b];
}

export function rgbToHex(p: Rgb): string {
  return `#${pixelBytes(p).map(hex2).join('')}`;
}

export function hexToRgb(hex: string): Rgb {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) throw new SyntaxError(`不是 #RRGGBB 颜色：${hex}`);
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

/** Bytes of an uncompressed bitmap: ⌈width × height × bitsPerPixel / 8⌉. */
export function bitmapBytes(width: number, height: number, bitsPerPixel: number): number {
  for (const [name, v] of [['宽', width], ['高', height], ['位深', bitsPerPixel]] as const) {
    if (!Number.isInteger(v) || v <= 0) throw new RangeError(`${name}必须是正整数，收到 ${v}`);
  }
  return Math.ceil((width * height * bitsPerPixel) / 8);
}

/** Number of distinct colours a pixel of the given depth can show. */
export function colorCount(bitsPerPixel: number): number {
  if (!Number.isInteger(bitsPerPixel) || bitsPerPixel <= 0 || bitsPerPixel > 32) throw new RangeError(`位深 ${bitsPerPixel} 不合法`);
  return 2 ** bitsPerPixel;
}
