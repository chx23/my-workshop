import { describe, expect, it } from 'vitest';
import { ACTS, BANG_SECONDS, SHAPE_SECONDS, makeTimeline, momentAt } from '../../src/platform/map/acts.ts';
import { WORLD_SHAPES, buildShape } from '../../src/platform/map/shapes.ts';

describe('home timeline', () => {
  it('is deterministic per seed and differs between seeds', () => {
    expect(makeTimeline(7)).toEqual(makeTimeline(7));
    const a = [1, 2, 3, 4, 5].map((s) => makeTimeline(s).shapes.join());
    expect(new Set(a).size).toBeGreaterThan(1);
  });

  it('opens with a seed bit that bursts into a flock, then the first emblem', () => {
    const tl = makeTimeline(42);
    expect(momentAt(tl, 0).shape).toBe('seed');
    expect(momentAt(tl, BANG_SECONDS * 0.8).shape).toBe('cloud');
    const first = momentAt(tl, BANG_SECONDS + 0.1);
    expect(first.shapeIndex).toBe(0);
    expect(first.act).toBe(ACTS[tl.firstAct]);
    expect(first.act).not.toBe('night');
  });

  it('every act length is positive and the cycle visits all six acts', () => {
    const tl = makeTimeline(3);
    expect(ACTS).toEqual(['power', 'flood', 'layers', 'micro', 'seal', 'night']);
    expect(tl.actSeconds.every((s) => s > 20)).toBe(true);
    const seen = new Set<string>();
    const cycle = tl.actSeconds.reduce((a, b) => a + b, 0);
    for (let t = BANG_SECONDS; t < BANG_SECONDS + cycle * 2; t += 1) seen.add(momentAt(tl, t).act);
    expect([...seen].sort()).toEqual([...ACTS].sort());
  });

  it('changes emblem every SHAPE_SECONDS and features the drawn world', () => {
    const tl = makeTimeline(11);
    for (let k = 0; k < 6; k += 1) {
      const m = momentAt(tl, BANG_SECONDS + k * SHAPE_SECONDS + 1);
      expect(m.shapeIndex).toBe(k);
      if (m.act === 'night') {
        expect(m.shape).toBe('cloud');
        expect(m.featured).toBeNull();
      } else {
        expect(m.shape).toBe(tl.shapes[k % tl.shapes.length]);
        expect(m.featured).toBe(m.shape);
      }
    }
  });

  it('actT stays within [0, 1) and negative time is clamped', () => {
    const tl = makeTimeline(5);
    for (let t = -5; t < 400; t += 7.3) {
      const m = momentAt(tl, t);
      expect(m.actT).toBeGreaterThanOrEqual(0);
      expect(m.actT).toBeLessThan(1);
    }
  });
});

describe('swarm shapes', () => {
  it('every emblem is a full, finite, bounded cloud of n points', () => {
    for (const id of [...WORLD_SHAPES, 'cloud', 'seed'] as const) {
      const pts = buildShape(id, 4000);
      expect(pts.length).toBe(12_000);
      let max = 0;
      for (const v of pts) {
        expect(Number.isFinite(v)).toBe(true);
        max = Math.max(max, Math.abs(v));
      }
      expect(max).toBeLessThan(9);
      if (id !== 'seed') expect(max).toBeGreaterThan(1.5);
    }
  });

  it('is deterministic and cached', () => {
    expect(buildShape('logic', 2000)).toBe(buildShape('logic', 2000));
    expect(Array.from(buildShape('cpu', 500))).toEqual(Array.from(buildShape('cpu', 500)));
  });
});
