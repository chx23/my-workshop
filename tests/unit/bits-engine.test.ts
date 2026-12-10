import { describe, expect, it } from 'vitest';
import {
  COURSE_RLE_IMAGE,
  averageCodeLength,
  buildHuffman,
  fixedCodeWidth,
  frequencies,
  huffmanCodes,
  huffmanDecode,
  huffmanEncode,
  isPrefixFree,
  makeLeaves,
  mergeTrees,
  rleDecode,
  rleEncode,
  runsOf,
  twoSmallest,
  weightedPathLength,
} from '../../src/worlds/bits/engine/compression.ts';
import {
  FLOAT8_MAX,
  FLOAT8_MIN_POSITIVE,
  addFloat8,
  decodeFloat8,
  encodeFloat8,
  float8Groups,
  formatDyadic,
  gapAbove,
  isNormalized,
  listFloat8Values,
  splitFloat8,
  sumInOrder,
} from '../../src/worlds/bits/engine/float8.ts';
import {
  addInts,
  decodeInt,
  encodeInt,
  fromBits,
  patternsOf,
  rangeOf,
  toBits,
  twosNegate,
  walkRing,
  type IntEncoding,
  type IntFormat,
} from '../../src/worlds/bits/engine/integers.ts';
import { STORAGE_LEVELS, averageAccessTime, checkTower, formatBytes, formatLatency, requiredHitRate, type StorageId } from '../../src/worlds/bits/engine/storage.ts';
import {
  asciiChar,
  asciiCode,
  bitmapBytes,
  colorCount,
  hexToRgb,
  rgbToHex,
  utf8ByteLength,
  utf8Decode,
  utf8EncodeCodePoint,
  utf8EncodeString,
  utf8Length,
} from '../../src/worlds/bits/engine/text.ts';

const f4 = (encoding: IntEncoding): IntFormat => ({ encoding, bits: 4 });
const b = fromBits;

describe('integer encodings', () => {
  it('reproduces the course table of 4-bit codes (原码 / 反码 / 补码 / 移码)', () => {
    // Rows of the slide "原码、反码、补码和移码" (Ch1 p52).
    const rows: [number, string | null, string | null, string, string][] = [
      [-8, null, null, '1000', '0000'],
      [-7, '1111', '1000', '1001', '0001'],
      [-5, '1101', '1010', '1011', '0011'],
      [-1, '1001', '1110', '1111', '0111'],
      [0, '0000', '0000', '0000', '1000'],
      [3, '0011', '0011', '0011', '1011'],
      [7, '0111', '0111', '0111', '1111'],
    ];
    for (const [v, sm, oc, tc, ex] of rows) {
      const enc = (e: IntEncoding) => {
        const r = encodeInt(f4(e), v);
        return r.ok ? r.bits : null;
      };
      expect(enc('signMagnitude')).toBe(sm);
      expect(enc('onesComplement')).toBe(oc);
      expect(enc('twosComplement')).toBe(tc);
      expect(enc('excess')).toBe(ex);
    }
    expect(patternsOf(f4('signMagnitude'), 0).map((p) => toBits(p, 4))).toEqual(['0000', '1000']);
    expect(patternsOf(f4('onesComplement'), 0).map((p) => toBits(p, 4))).toEqual(['0000', '1111']);
    expect(patternsOf(f4('twosComplement'), 0)).toEqual([0]);
    expect(encodeInt(f4('signMagnitude'), -0)).toMatchObject({ ok: true, bits: '1000' });
    expect(Object.is(decodeInt(f4('onesComplement'), b('1111')), -0)).toBe(true);
  });

  it('8-bit ±85 from the slides', () => {
    const f = (encoding: IntEncoding): IntFormat => ({ encoding, bits: 8 });
    expect(decodeInt(f('signMagnitude'), b('01010101'))).toBe(85);
    expect(decodeInt(f('signMagnitude'), b('11010101'))).toBe(-85);
    expect(decodeInt(f('onesComplement'), b('10101010'))).toBe(-85);
    expect(decodeInt(f('twosComplement'), b('10101011'))).toBe(-85);
  });

  it('ranges for n bits', () => {
    expect(rangeOf({ encoding: 'unsigned', bits: 8 })).toEqual({ min: 0, max: 255 });
    expect(rangeOf({ encoding: 'signMagnitude', bits: 8 })).toEqual({ min: -127, max: 127 });
    expect(rangeOf({ encoding: 'onesComplement', bits: 8 })).toEqual({ min: -127, max: 127 });
    expect(rangeOf({ encoding: 'twosComplement', bits: 8 })).toEqual({ min: -128, max: 127 });
    expect(rangeOf({ encoding: 'excess', bits: 3 })).toEqual({ min: -4, max: 3 });
    expect(rangeOf({ encoding: 'excess', bits: 8, bias: 127 })).toEqual({ min: -127, max: 128 });
  });

  it('every format round-trips every pattern; out-of-range values are rejected', () => {
    for (const e of ['unsigned', 'signMagnitude', 'onesComplement', 'twosComplement', 'excess'] as IntEncoding[]) {
      for (let n = 1; n <= 8; n += 1) {
        for (let p = 0; p < 2 ** n; p += 1) {
          const v = decodeInt({ encoding: e, bits: n }, p);
          const back = encodeInt({ encoding: e, bits: n }, v);
          expect(back.ok && back.pattern).toBe(p);
        }
      }
    }
    const bad = encodeInt(f4('twosComplement'), 8);
    expect(bad.ok).toBe(false);
    expect(!bad.ok && bad.reason).toContain('-8 … 7');
    expect(encodeInt(f4('twosComplement'), 1.5).ok).toBe(false);
    expect(() => toBits(3, 0)).toThrow(RangeError);
    expect(() => fromBits('012')).toThrow(SyntaxError);
    expect(() => decodeInt(f4('unsigned'), 16)).toThrow(RangeError);
  });

  it("two's complement addition: the four slide examples and exam item 8", () => {
    const tc = f4('twosComplement');
    const add = (x: string, y: string) => addInts(tc, b(x), b(y));
    expect(add('0011', '0100')).toMatchObject({ bits: '0111', value: 7, overflow: false, carryOut: false });
    // −2 + (−6) = −8: carry out of the top bit is discarded and there is no overflow.
    expect(add('1110', '1010')).toMatchObject({ bits: '1000', value: -8, overflow: false, carryOut: true });
    expect(add('0110', '1101')).toMatchObject({ bits: '0011', value: 3, overflow: false, carryOut: true });
    expect(add('0100', '1001')).toMatchObject({ bits: '1101', value: -3, overflow: false });
    // 5 + 4 wraps to −7.
    expect(add('0101', '0100')).toMatchObject({ bits: '1001', value: -7, trueSum: 9, overflow: true, carryOut: false });
  });

  it("overflow equals the sign rule for two's complement, for every 4-bit pair", () => {
    const tc = f4('twosComplement');
    for (let x = 0; x < 16; x += 1) {
      for (let y = 0; y < 16; y += 1) {
        const r = addInts(tc, x, y);
        const sx = x >> 3;
        const sy = y >> 3;
        const sr = r.pattern >> 3;
        expect(r.overflow).toBe(sx === sy && sr !== sx);
        if (!r.overflow) expect(r.value).toBe(r.trueSum);
        expect(r.overflow).toBe(walkRing(tc, x, decodeInt(tc, y)).crossedSeam);
      }
    }
  });

  it('other encodings add correctly when the sum fits', () => {
    for (const e of ['unsigned', 'signMagnitude', 'onesComplement', 'excess'] as IntEncoding[]) {
      const f = f4(e);
      for (let x = 0; x < 16; x += 1) {
        for (let y = 0; y < 16; y += 1) {
          const r = addInts(f, x, y);
          if (!r.overflow) expect(r.value === r.trueSum).toBe(true);
        }
      }
    }
    // Ones' complement end-around carry: −2 + −3 = 1101 + 1100 = 1 1001 → 1010 (−5).
    expect(addInts(f4('onesComplement'), b('1101'), b('1100'))).toMatchObject({ bits: '1010', value: -5, carryOut: true });
    // Unsigned overflow is the carry out.
    expect(addInts(f4('unsigned'), 9, 8)).toMatchObject({ bits: '0001', overflow: true, carryOut: true });
    // Excess-8: 1011 (3) + 1100 (4) − 1000 = 1111 (7).
    expect(addInts(f4('excess'), b('1011'), b('1100'))).toMatchObject({ bits: '1111', value: 7 });
  });

  it('negation is invert-then-add-one', () => {
    expect(twosNegate(b('0101'), 4)).toEqual({ inverted: b('1010'), result: b('1011') });
    expect(twosNegate(0, 4).result).toBe(0);
    expect(twosNegate(b('1000'), 4).result).toBe(b('1000'));
  });

  it('ring walk crosses the seam exactly between 0111 and 1000', () => {
    const tc = f4('twosComplement');
    expect(walkRing(tc, b('0110'), 1)).toEqual({ path: [6, 7], crossedSeam: false });
    expect(walkRing(tc, b('0110'), 2).crossedSeam).toBe(true);
    expect(walkRing(tc, b('1001'), -1).crossedSeam).toBe(false);
    expect(walkRing(tc, b('1000'), -1).crossedSeam).toBe(true);
    expect(walkRing(tc, b('1111'), 1)).toEqual({ path: [15, 0], crossedSeam: false });
    expect(walkRing(f4('unsigned'), b('1111'), 1).crossedSeam).toBe(true);
  });
});

describe('S1E3M4 floating point', () => {
  it('decodes the textbook bytes', () => {
    expect(decodeFloat8(b('01101011'))).toBe(2.75);
    expect(decodeFloat8(b('11101011'))).toBe(-2.75);
    expect(decodeFloat8(b('00111100'))).toBe(3 / 8);
    expect(decodeFloat8(b('10111100'))).toBe(-3 / 8); // exam item 9
    expect(decodeFloat8(b('01011001'))).toBe(9 / 8);
    expect(decodeFloat8(b('10111000'))).toBe(-2 / 8);
    // Brookshear Q&E 1.7 #1
    expect([b('01001010'), b('01101101'), b('00111001'), b('11011100'), b('10101011')].map(decodeFloat8)).toEqual([5 / 8, 13 / 4, 9 / 32, -3 / 2, -11 / 64]);
    expect(splitFloat8(b('01101011'))).toEqual({ sign: 0, exponentField: 6, exponent: 2, mantissa: 11 });
    expect(float8Groups(b('01101011'))).toBe('0 110 1011');
  });

  it('encodes with normalization and truncation like the course', () => {
    expect(encodeFloat8(9 / 8)).toMatchObject({ pattern: b('01011001'), status: 'exact', shift: 1 });
    expect(encodeFloat8(-2 / 8)).toMatchObject({ pattern: b('10111000'), status: 'exact', shift: -1 });
    expect(encodeFloat8(3 / 8).pattern).toBe(b('00111100'));
    const t = encodeFloat8(2 + 5 / 8);
    expect(t).toMatchObject({ pattern: b('01101010'), stored: 2.5, status: 'truncated', error: 1 / 8, lostBits: '1' });
    // Brookshear Q&E 1.7 #2
    expect(encodeFloat8(2.75)).toMatchObject({ pattern: b('01101011'), status: 'exact' });
    expect(encodeFloat8(5.25)).toMatchObject({ pattern: b('01111010'), stored: 5, error: 0.25 });
    expect(encodeFloat8(0.75)).toMatchObject({ pattern: b('01001100'), status: 'exact' });
    expect(encodeFloat8(3.5)).toMatchObject({ pattern: b('01101110'), status: 'exact' });
    expect(encodeFloat8(4 + 3 / 8)).toMatchObject({ pattern: b('01111000'), stored: 4, error: 3 / 8 });
    expect(encodeFloat8(-2.625)).toMatchObject({ stored: -2.5, error: -1 / 8 });
    expect(encodeFloat8(0.1).status).toBe('truncated');
    expect(encodeFloat8(0.1).lostBits.endsWith('…')).toBe(true);
  });

  it('range, zero, overflow and underflow', () => {
    expect(FLOAT8_MAX).toBe(decodeFloat8(b('01111111')));
    expect(FLOAT8_MIN_POSITIVE).toBe(decodeFloat8(b('00001000')));
    expect(encodeFloat8(0)).toMatchObject({ pattern: 0, status: 'zero' });
    expect(encodeFloat8(7.9)).toMatchObject({ pattern: b('01111111'), status: 'truncated' });
    expect(encodeFloat8(8)).toMatchObject({ pattern: b('01111111'), status: 'overflow', stored: 7.5 });
    expect(encodeFloat8(-100).pattern).toBe(b('11111111'));
    expect(encodeFloat8(1 / 64)).toMatchObject({ pattern: 0, status: 'underflow', stored: 0 });
    expect(() => encodeFloat8(Number.NaN)).toThrow(RangeError);
    expect(isNormalized(b('00111100'))).toBe(true);
    expect(isNormalized(b('01000110'))).toBe(false);
    expect(decodeFloat8(b('01000110'))).toBe(3 / 8); // same value, not normalized
  });

  it('lists 129 representable values whose gaps double with each exponent', () => {
    const list = listFloat8Values();
    expect(list.length).toBe(129);
    expect(list[0].value).toBe(-7.5);
    expect(list[64]).toEqual({ pattern: 0, value: 0 });
    expect(list[128].value).toBe(7.5);
    for (const v of list) expect(encodeFloat8(v.value).pattern).toBe(v.pattern);
    expect(gapAbove(1 / 32)).toBe(1 / 256);
    expect(gapAbove(0.5)).toBe(1 / 16);
    expect(gapAbove(4)).toBe(0.5);
    expect(gapAbove(7.5)).toBe(Infinity);
    expect(() => gapAbove(0.3)).toThrow();
  });

  it('addition order matters: 2 1/2 + 1/8 + 1/8', () => {
    const [big, small] = [encodeFloat8(2.5).pattern, encodeFloat8(1 / 8).pattern];
    const once = addFloat8(big, small);
    expect(once.exact).toBe(2.625);
    expect(once.result.stored).toBe(2.5);
    const leftToRight = sumInOrder([big, small, small]);
    expect(leftToRight.stored).toBe(2.5);
    expect(leftToRight.exact).toBe(2.75);
    const smallFirst = sumInOrder([small, small, big]);
    expect(smallFirst.steps[0].result.pattern).toBe(b('00111000'));
    expect(smallFirst.stored).toBe(2.75);
    expect(smallFirst.steps[1].result.pattern).toBe(b('01101011'));
  });

  it('formats dyadic fractions', () => {
    expect(formatDyadic(2.625)).toBe('2 5/8');
    expect(formatDyadic(-0.375)).toBe('−3/8');
    expect(formatDyadic(3)).toBe('3');
    expect(formatDyadic(0)).toBe('0');
  });
});

describe('text and image encoding', () => {
  it('ASCII', () => {
    expect(asciiCode('A')).toBe(65);
    expect(asciiCode('a')).toBe(97);
    expect(asciiCode('中')).toBeNull();
    expect(asciiCode('AB')).toBeNull();
    expect(asciiChar(0x4b)).toBe('K');
    expect(() => asciiChar(200)).toThrow(RangeError);
  });

  it('UTF-8 lengths and bytes match the standard', () => {
    expect([0x41, 0xe9, 0x4e2d, 0x1f600].map(utf8Length)).toEqual([1, 2, 3, 4]);
    expect(utf8EncodeCodePoint(0x41)).toEqual([0x41]);
    expect(utf8EncodeCodePoint(0xe9)).toEqual([0xc3, 0xa9]);
    expect(utf8EncodeCodePoint(0x4e2d)).toEqual([0xe4, 0xb8, 0xad]);
    expect(utf8EncodeCodePoint(0x1f600)).toEqual([0xf0, 0x9f, 0x98, 0x80]);
    expect(utf8EncodeCodePoint(0x7ff)).toEqual([0xdf, 0xbf]);
    expect(() => utf8Length(0xd800)).toThrow(RangeError);
    expect(() => utf8Length(0x110000)).toThrow(RangeError);
    const enc = new TextEncoder();
    for (const s of ['Hi', 'é', '中文', '比特😀', 'A中é']) {
      const ours = utf8EncodeString(s).flatMap((c) => c.bytes);
      expect(ours).toEqual([...enc.encode(s)]);
      expect(utf8Decode(ours)).toBe(s);
      expect(utf8ByteLength(s)).toBe(enc.encode(s).length);
    }
  });

  it('UTF-8 decoding rejects malformed input', () => {
    expect(() => utf8Decode([0x80])).toThrow(SyntaxError);
    expect(() => utf8Decode([0xe4, 0xb8])).toThrow(SyntaxError);
    expect(() => utf8Decode([0xe4, 0x41, 0xad])).toThrow(SyntaxError);
    expect(() => utf8Decode([0xc0, 0x81])).toThrow(SyntaxError); // overlong 'A'
  });

  it('pixels and bitmap sizes', () => {
    expect(rgbToHex({ r: 245, g: 196, b: 81 })).toBe('#F5C451');
    expect(hexToRgb('#57e3f0')).toEqual({ r: 0x57, g: 0xe3, b: 0xf0 });
    expect(bitmapBytes(640, 480, 24)).toBe(921_600);
    expect(bitmapBytes(1920, 1080, 24)).toBe(6_220_800);
    expect(bitmapBytes(3, 3, 1)).toBe(2);
    expect(colorCount(24)).toBe(16_777_216);
    expect(() => bitmapBytes(0, 4, 8)).toThrow(RangeError);
    expect(() => rgbToHex({ r: 256, g: 0, b: 0 })).toThrow(RangeError);
  });
});

describe('Huffman and run-length encoding', () => {
  it('reproduces the course tree A ~ 0, B ~ 10, C ~ 110, D ~ 111 (exam item 10)', () => {
    const tree = buildHuffman([
      { symbol: 'A', weight: 50 },
      { symbol: 'B', weight: 30 },
      { symbol: 'C', weight: 15 },
      { symbol: 'D', weight: 5 },
    ]);
    expect(huffmanCodes(tree)).toEqual({ A: '0', B: '10', C: '110', D: '111' });
    expect(averageCodeLength(tree)).toBeCloseTo(1.7, 10);
    expect(isPrefixFree(huffmanCodes(tree))).toBe(true);
  });

  it('is deterministic under ties and beats fixed length on ABRACADABRA', () => {
    const freq = frequencies('ABRACADABRA');
    expect(freq).toEqual([
      { symbol: 'A', weight: 5 },
      { symbol: 'B', weight: 2 },
      { symbol: 'R', weight: 2 },
      { symbol: 'C', weight: 1 },
      { symbol: 'D', weight: 1 },
    ]);
    const t1 = buildHuffman(freq);
    const t2 = buildHuffman(freq);
    expect(huffmanCodes(t1)).toEqual(huffmanCodes(t2));
    expect(weightedPathLength(t1)).toBe(23);
    expect(fixedCodeWidth(freq.length) * 11).toBe(33);
    const codes = huffmanCodes(t1);
    expect(codes).toEqual({ A: '1', B: '000', R: '001', C: '010', D: '011' });
    const bits = huffmanEncode('ABRACADABRA', codes);
    expect(bits.length).toBe(23);
    expect(huffmanDecode(bits, t1)).toBe('ABRACADABRA');
    expect(() => huffmanDecode(bits + codes.B.slice(0, 1), t1)).toThrow(SyntaxError);
    expect(() => huffmanEncode('Z', codes)).toThrow();
  });

  it('merge puts the heavier subtree on 0; ties go to the older node', () => {
    const [a, b2, c] = makeLeaves([
      { symbol: 'a', weight: 2 },
      { symbol: 'b', weight: 2 },
      { symbol: 'c', weight: 1 },
    ]);
    expect(twoSmallest([a, b2, c]).map((t) => t.id)).toEqual([2, 0]);
    const m = mergeTrees(c, a, 3);
    expect(m.left).toBe(a);
    const tie = mergeTrees(b2, a, 4);
    expect(tie.left).toBe(a);
    expect(() => makeLeaves([{ symbol: 'x', weight: 0 }])).toThrow(RangeError);
    expect(() => twoSmallest([a])).toThrow();
    const single = buildHuffman([{ symbol: 'z', weight: 3 }]);
    expect(huffmanCodes(single)).toEqual({ z: '0' });
    expect(fixedCodeWidth(1)).toBe(1);
  });

  it('RLE matches the course slide: 49 bits → 36 bits with 1 + 3 bit groups', () => {
    expect(COURSE_RLE_IMAGE.length).toBe(49);
    expect(runsOf(COURSE_RLE_IMAGE).map((r) => r.length)).toEqual([7, 25, 3, 4, 10]);
    const r3 = rleEncode(COURSE_RLE_IMAGE, 3);
    expect(r3.groups.map((g) => g.code)).toEqual(['0111', '1000', '1000', '1000', '1001', '0011', '1100', '0000', '0010']);
    expect(r3.totalBits).toBe(36);
    expect(rleEncode(COURSE_RLE_IMAGE, 5).totalBits).toBe(30);
    expect(rleEncode(COURSE_RLE_IMAGE, 2).totalBits).toBe(42);
    for (let k = 1; k <= 7; k += 1) {
      const enc = rleEncode(COURSE_RLE_IMAGE, k);
      expect(rleDecode(enc.groups.map((g) => g.code).join(''), k)).toEqual([...COURSE_RLE_IMAGE]);
    }
    expect(() => rleDecode('011', 3)).toThrow(SyntaxError);
    expect(() => rleEncode([0, 1], 0)).toThrow(RangeError);
  });
});

describe('storage hierarchy', () => {
  it('the reference tower is in order and every level is slower, bigger and cheaper', () => {
    const ids = STORAGE_LEVELS.map((l) => l.id);
    expect(checkTower(ids).ok).toBe(true);
    const swapped: StorageId[] = ['register', 'ram', 'cache', 'ssd', 'hdd'];
    expect(checkTower(swapped)).toMatchObject({ ok: false, firstBad: 1 });
    expect(checkTower(['register', 'cache']).ok).toBe(false);
    expect(checkTower(['register', 'register', 'ram', 'ssd', 'hdd']).ok).toBe(false);
  });

  it('average access time and required hit rate', () => {
    expect(averageAccessTime(0.9, 1, 100)).toBeCloseTo(10.9, 10);
    expect(averageAccessTime(1, 4, 80)).toBe(4);
    expect(requiredHitRate(5, 1, 100)).toBeCloseTo(95 / 99, 10);
    expect(requiredHitRate(0.5, 1, 100)).toBeNull();
    expect(requiredHitRate(200, 1, 100)).toBe(0);
    expect(() => averageAccessTime(1.2, 1, 2)).toThrow(RangeError);
    expect(formatBytes(1024)).toBe('1 KB');
    expect(formatBytes(16 * 1024 ** 3)).toBe('16 GB');
    expect(formatLatency(80_000)).toBe('80 µs');
    expect(formatLatency(8_000_000)).toBe('8 ms');
    expect(formatLatency(0.3)).toBe('0.3 ns');
  });
});
