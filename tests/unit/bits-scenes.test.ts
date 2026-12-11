import { describe, expect, it } from 'vitest';
import { bump, damp, leanTarget, nearestIndex, ringSlotAt, seamStep, springStep } from '../../src/worlds/bits/scenes/stageMath.ts';

describe('bits scene helpers', () => {
  it('ringSlotAt maps floor points to the slot laid out at that angle (slot 0 at −z, clockwise)', () => {
    const size = 16;
    for (let p = 0; p < size; p += 1) {
      const a = (p / size) * Math.PI * 2;
      expect(ringSlotAt(4.2 * Math.sin(a), -4.2 * Math.cos(a), size)).toBe(p);
      // a little off-centre still rounds to the same slot
      const b = a + 0.15;
      expect(ringSlotAt(3 * Math.sin(b), -3 * Math.cos(b), size)).toBe(p);
    }
    // just short of a full turn wraps back to slot 0
    const almost = Math.PI * 2 - 0.05;
    expect(ringSlotAt(Math.sin(almost), -Math.cos(almost), size)).toBe(0);
  });

  it('seamStep finds the step that crosses the two’s complement seam (0111 → 1000)', () => {
    expect(seamStep(5, 4, 16, 7)).toBe(2); // 5 → 6 → 7 → 8: third step crosses
    expect(seamStep(9, -3, 16, 7)).toBe(1); // −7 + −3: 9 → 8 → 7
    expect(seamStep(14, -6, 16, 7)).toBe(-1); // −2 + −6 lands on 1000 without crossing
    expect(seamStep(6, -3, 16, 7)).toBe(-1);
    expect(seamStep(7, 1, 16, 7)).toBe(0);
  });

  it('nearestIndex snaps to the closest value of an ascending list', () => {
    const xs = [-2, -0.5, 0, 0.25, 1, 4];
    expect(nearestIndex(xs, -9)).toBe(0);
    expect(nearestIndex(xs, 0.1)).toBe(2);
    expect(nearestIndex(xs, 0.2)).toBe(3);
    expect(nearestIndex(xs, 2.6)).toBe(5);
    expect(nearestIndex(xs, 99)).toBe(5);
    expect(nearestIndex([], 1)).toBe(-1);
  });

  it('leanTarget shifts the framing by a fraction of the offset from the centre', () => {
    expect(leanTarget([3, -2, 0], [0, 1, 0], [4, 3, -2], 0.5, 0.25)).toEqual([5, -1.5, -1]);
    expect(leanTarget([1, 2, 3], [0, 0, 0], [0, 0, 0], 0.4)).toEqual([1, 2, 3]);
  });

  it('springStep overshoots a little and settles on the target; damp approaches without overshoot', () => {
    let x = 0;
    let v = 0;
    let peak = 0;
    for (let i = 0; i < 240; i += 1) {
      [x, v] = springStep(x, v, 1, 70, 10.5, 1 / 60);
      peak = Math.max(peak, x);
    }
    expect(peak).toBeGreaterThan(1);
    expect(peak).toBeLessThan(1.2);
    expect(Math.abs(x - 1)).toBeLessThan(1e-3);
    let y = 0;
    for (let i = 0; i < 60; i += 1) y = damp(y, 1, 8, 1 / 60);
    expect(y).toBeLessThan(1);
    expect(y).toBeGreaterThan(0.99);
  });

  it('bump peaks at its centre and vanishes outside its width', () => {
    expect(bump(2, 2, 1)).toBe(1);
    expect(bump(2.5, 2, 1)).toBeCloseTo(0.5);
    expect(bump(3.2, 2, 1)).toBe(0);
  });
});
