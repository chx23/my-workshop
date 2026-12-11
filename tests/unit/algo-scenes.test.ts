import { describe, expect, it } from 'vitest';
import { dropCurve, leanPoint, pickForBook, rowSpans, shelfIndexAt, springStep } from '../../src/worlds/algo/scenes/stageMath.ts';

describe('algo scene helpers', () => {
  it('maps a point on the shelf wall to the book under it (reading order)', () => {
    // 2 rows × 10 books, left edge at 0, top board at y = 1, pitch 0.5, spine 0.1
    const at = (x: number, y: number) => shelfIndexAt(x, y, 2, 10, 0, 1, 0.5, 0.1);
    expect(at(0.05, 1.1)).toBe(0);
    expect(at(0.95, 1.2)).toBe(9);
    expect(at(0.35, 0.6)).toBe(13);
    expect(at(-0.01, 1.1)).toBe(-1);
    expect(at(1.01, 1.1)).toBe(-1);
    expect(at(0.5, 2)).toBe(-1);
    expect(at(0.5, 0.2)).toBe(-1);
  });

  it('turns a clicked book into the binary-search answer', () => {
    expect(pickForBook(3, 0, 10, 5)).toBe('left');
    expect(pickForBook(7, 0, 10, 5)).toBe('right');
    expect(pickForBook(5, 0, 10, 5)).toBe('hit');
    expect(pickForBook(11, 0, 10, 5)).toBeNull();
    expect(pickForBook(-1, 0, 10, 5)).toBeNull();
  });

  it('splits a reading-order range into per-row spans', () => {
    expect(rowSpans(8, 23, 10)).toEqual([
      [0, 8, 9],
      [1, 0, 9],
      [2, 0, 3],
    ]);
    expect(rowSpans(4, 6, 10)).toEqual([[0, 4, 6]]);
    expect(rowSpans(5, 4, 10)).toEqual([]);
  });

  it('springs past its rest once and settles', () => {
    let s: [number, number] = [1, 0];
    let min = Infinity;
    for (let i = 0; i < 240; i += 1) {
      s = springStep(s[0], s[1], 1 / 60);
      min = Math.min(min, s[0]);
    }
    expect(min).toBeLessThan(-0.05); // overshoots
    expect(min).toBeGreaterThan(-0.5); // but not wildly
    expect(Math.abs(s[0])).toBeLessThan(0.01); // settles within 4 s
  });

  it('leans and drops', () => {
    expect(leanPoint([0, 0, 0], [2, 4, -2], 0.5)).toEqual([1, 2, -1]);
    expect(dropCurve(0, 1)).toBe(0);
    expect(dropCurve(0.5, 1)).toBeCloseTo(0.25);
    expect(dropCurve(2, 1)).toBe(1);
  });
});
