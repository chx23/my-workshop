import { describe, expect, it } from 'vitest';
import { contourSegments } from '../../src/worlds/ai/scenes/contours.ts';

/** A cols×rows grid with x = column, z = row and y = height(x, z). */
function grid(cols: number, rows: number, height: (x: number, z: number) => number): number[] {
  const out: number[] = [];
  for (let r = 0; r < rows; r += 1) for (let c = 0; c < cols; c += 1) out.push(c, height(c, r), r);
  return out;
}

describe('contourSegments', () => {
  it('returns nothing when a level is outside the height range', () => {
    expect(contourSegments(grid(4, 4, () => 1), 4, 4, [2, -1])).toEqual([]);
  });

  it('puts every point of a plane contour exactly on the level, at the interpolated position', () => {
    // y = x: the level 1.5 is the vertical line x = 1.5, crossing all 3 cell rows.
    const seg = contourSegments(grid(4, 4, (x) => x), 4, 4, [1.5]);
    expect(seg.length).toBe(3 * 6);
    for (let i = 0; i < seg.length; i += 3) {
      expect(seg[i]).toBeCloseTo(1.5);
      expect(seg[i + 1]).toBeCloseTo(1.5);
    }
  });

  it('closes a ring around a bowl and lifts it by `lift`', () => {
    const seg = contourSegments(grid(9, 9, (x, z) => (x - 4) ** 2 + (z - 4) ** 2), 9, 9, [5.5], 0.25);
    expect(seg.length).toBeGreaterThan(0);
    for (let i = 0; i < seg.length; i += 3) {
      expect(seg[i + 1]).toBeCloseTo(5.75);
      const r = Math.hypot(seg[i] - 4, seg[i + 2] - 4);
      expect(r).toBeGreaterThan(1.7);
      expect(r).toBeLessThan(2.6);
    }
    // a closed ring: every endpoint is shared by exactly two segments
    const key = (i: number) => `${seg[i].toFixed(4)},${seg[i + 2].toFixed(4)}`;
    const count = new Map<string, number>();
    for (let i = 0; i < seg.length; i += 3) count.set(key(i), (count.get(key(i)) ?? 0) + 1);
    for (const n of count.values()) expect(n).toBe(2);
  });
});
