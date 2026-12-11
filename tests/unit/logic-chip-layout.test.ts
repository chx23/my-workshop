import { describe, expect, it } from 'vitest';
import { buildTraces, fillPerTrace, pinLeads, polylineLength, powerSchedule } from '../../src/worlds/logic/scenes/chipLayout.ts';

describe('logic chip board helpers', () => {
  it('measures polylines in the board plane', () => {
    expect(polylineLength([[0, 0, 0], [3, 5, 0], [3, 0, 4]])).toBeCloseTo(7);
    expect(polylineLength([[1, 0, 1]])).toBe(0);
  });

  it('builds one closed strip per segment with front-facing quads', () => {
    const b = buildTraces(
      [
        { points: [[0, 0, 0], [0, 0, 2], [1, 0, 2]], width: 0.1, start: 0.5 },
        { points: [[2, 0, 0], [2, 0, 0], [2, 0, 1]], width: 0.1, start: 1 },
      ],
      0,
      0.02
    );
    // 3 real segments (the zero-length one is skipped), 20 vertices and 30 indices each
    expect(b.position.length).toBe(3 * 20 * 3);
    expect(b.index.length).toBe(3 * 30);
    expect(b.ranges).toEqual([
      { first: 0, count: 40 },
      { first: 40, count: 20 },
    ]);
    expect(Math.max(...b.index)).toBeLessThan(60);
    // distance runs along the wire from the source end; power start is per trace
    expect(Math.min(...b.dist)).toBe(0);
    expect(Math.max(...Array.from(b.dist).slice(0, 40))).toBeCloseTo(3.05);
    expect(b.start[0]).toBe(0.5);
    expect(b.start[45]).toBe(1);
    // every triangle's winding agrees with its stored normal
    for (let t = 0; t < b.index.length; t += 3) {
      const [i, j, k] = [b.index[t], b.index[t + 1], b.index[t + 2]];
      const p = (n: number) => [b.position[n * 3], b.position[n * 3 + 1], b.position[n * 3 + 2]];
      const [a, c, d] = [p(i), p(j), p(k)];
      const u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const w = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
      const cross = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const n = [b.normal[i * 3], b.normal[i * 3 + 1], b.normal[i * 3 + 2]];
      expect(cross[0] * n[0] + cross[1] * n[1] + cross[2] * n[2]).toBeGreaterThan(0);
    }
  });

  it('fills per-trace values over each vertex range', () => {
    const target = new Float32Array(6);
    fillPerTrace(target, [{ first: 0, count: 2 }, { first: 2, count: 4 }], [1, 3]);
    expect(Array.from(target)).toEqual([1, 1, 3, 3, 3, 3]);
  });

  it('schedules power along the shortest path, through loops, with stragglers last', () => {
    const at = powerSchedule(
      ['in', 'a', 'b', 'reg', 'island'],
      ['in'],
      [
        { source: 'in', target: 'a', travel: 1 },
        { source: 'a', target: 'b', travel: 1 },
        { source: 'in', target: 'b', travel: 5 },
        { source: 'b', target: 'reg', travel: 0.5 },
        { source: 'reg', target: 'a', travel: 0.5 },
      ],
      0.25
    );
    expect(at.get('in')).toBe(0);
    expect(at.get('a')).toBe(1.25);
    expect(at.get('b')).toBe(2.5);
    expect(at.get('reg')).toBe(3.25);
    expect(at.get('island')).toBe(3.5);
  });

  it('runs leads from under the package edge out to each port', () => {
    const pins = pinLeads([0, 0.2, 0], 1, [[0.1, 0.02, -0.7]], [[-0.1, 0.02, 0.7]], 0.08);
    expect(pins).toEqual([
      { from: [0.1, 0.08, -0.44], to: [0.1, 0.02, -0.7] },
      { from: [-0.1, 0.08, 0.44], to: [-0.1, 0.02, 0.7] },
    ]);
  });
});
