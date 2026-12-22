import { describe, expect, it } from 'vitest';
import { fold } from '../../src/worlds/algo/scenes/archive/CodeBoard.tsx';
import { nearestSpot } from '../../src/worlds/algo/scenes/archive/Grab.tsx';
import { onPlane } from '../../src/worlds/algo/scenes/archive/plane.ts';
import { composeWheels, readWheels } from '../../src/worlds/algo/scenes/archive/wheels.ts';
import { cardX, cast, samples } from '../../src/worlds/algo/scenes/hall/drawerMath.ts';
import { CEILING, LANES, breaksAt, laneZ, nX, ridge, shore, sliceGeometry } from '../../src/worlds/algo/scenes/hall/terrainMath.ts';
import { LEGS, SLOTS, alongLeg, legOf, slotOf } from '../../src/worlds/algo/scenes/hall/trailMath.ts';
import { chainAt, misplaced, windTo, bucketAngle } from '../../src/worlds/algo/scenes/sorting/sortingMath.ts';
import { BED, CELLS, LETTER_TILES, LIST_TILES, TILES, airAt, bedAt } from '../../src/worlds/algo/scenes/vault/bedMath.ts';
import { CELLS as RING_CELLS, cellAngle, cellAt, toppled, turnTo } from '../../src/worlds/algo/scenes/well/wellMath.ts';

const far = (a: readonly number[], b: readonly number[]) => Math.hypot(...a.map((v, i) => v - b[i]));

describe('algo rooms: shared fittings', () => {
  it('number wheels spell the answer they show, also with a point and with two groups', () => {
    const one = [{ digits: 5 }];
    expect(readWheels('21378', one)).toEqual([2, 1, 3, 7, 8]);
    expect(composeWheels([2, 1, 3, 7, 8], one)).toBe('21378');
    const point = [{ digits: 5, decimals: 2 }];
    expect(readWheels('0.15', point)).toEqual([0, 0, 0, 1, 5]);
    expect(composeWheels([0, 0, 0, 1, 5], point)).toBe('0.15');
    const two = [{ digits: 2 }, { digits: 2 }];
    expect(readWheels('14 7', two)).toEqual([1, 4, 0, 7]);
    expect(composeWheels([1, 4, 0, 7], two)).toBe('14 7');
    expect(readWheels('', one)).toEqual([0, 0, 0, 0, 0]);
  });

  it('a dropped thing goes to the nearest place within reach, or nowhere', () => {
    const spots = [{ id: 'a', x: 0, y: 0, reach: 50 }, { id: 'b', x: 60, y: 0, reach: 50 }];
    expect(nearestSpot(25, 0, spots)).toBe('a');
    expect(nearestSpot(35, 0, spots)).toBe('b');
    expect(nearestSpot(35, 60, spots)).toBeNull();
  });

  it('folds a long line at a space, set in, and loses nothing', () => {
    const line = '  while Kn < Goal do begin Next record end';
    const rows = fold(line, 24);
    expect(rows.length).toBeGreaterThan(1);
    expect(rows.every((r) => r.length <= 24)).toBe(true);
    expect(rows[1].startsWith('     ')).toBe(true);
    expect(rows.map((r) => r.trim()).join(' ')).toBe(line.trim());
    expect(fold('unbreakablelongname', 6)).toEqual(['unbreakablelongname']);
  });

  it('a leaning plane keeps lengths and lifts its far edge', () => {
    const p = { x: 1, y: 2, z: 3, tilt: 0.4 };
    expect(onPlane(p, 0, 0, 0)).toEqual([1, 2, 3]);
    expect(far(onPlane(p, 1, 2, -2), onPlane(p, 0, 0, 0))).toBeCloseTo(3);
    expect(onPlane(p, 0, 0, -1)[1]).toBeGreaterThan(2);
  });
});

describe('algo rooms: the catalogue hall', () => {
  it('while meets the gate first, repeat meets the work first, and each leg starts where the last one ended', () => {
    expect(slotOf('while', 'test')).toBe(SLOTS[0]);
    expect(slotOf('repeat', 'test')).toBe(SLOTS[1]);
    expect(legOf('while', 'test', 'body')).toBe(LEGS.across);
    expect(legOf('while', 'body', 'test')).toBe(LEGS.round);
    expect(legOf('repeat', 'test', 'body')).toBe(LEGS.round);
    const ends = (leg: (typeof LEGS)['round']) => [leg.getPointAt(0), leg.getPointAt(1)].map((p) => [p.x, p.z]);
    expect(far(ends(LEGS.enter)[1], ends(LEGS.across)[0])).toBeLessThan(1e-6);
    expect(far(ends(LEGS.across)[1], ends(LEGS.round)[0])).toBeLessThan(1e-6);
    expect(far(ends(LEGS.round)[1], ends(LEGS.across)[0])).toBeLessThan(1e-6);
  });

  it('a trolley pushed by hand only goes forward and cannot jump across the loop', () => {
    const p = LEGS.round.getPointAt(0.2);
    expect(alongLeg(LEGS.round, p.x, p.z, 0.1)).toBeCloseTo(0.2, 1);
    // the other side of the loop is near in the picture but far along the rail
    const q = LEGS.round.getPointAt(0.8);
    expect(alongLeg(LEGS.round, q.x, q.z, 0.1)).toBeLessThanOrEqual(0.4);
    expect(alongLeg(LEGS.round, -9, 3, 0.5)).toBeGreaterThanOrEqual(0.5);
  });

  it('cards spread evenly in the tray, and what is thrown out is exactly what is gone', () => {
    expect(cardX(0, 0, 9, 10)).toBeCloseTo(-4.5);
    expect(cardX(9, 0, 9, 10)).toBeCloseTo(4.5);
    expect(samples(3, 6, 10)).toEqual([3, 4, 5, 6]);
    expect(samples(0, 999, 10)).toHaveLength(10);
    expect(samples(5, 4, 10)).toEqual([]);
    expect(cast({ lo: 0, hi: 99 }, { lo: 51, hi: 99 })).toEqual([{ lo: 0, hi: 50 }, null]);
    expect(cast({ lo: 0, hi: 99 }, { lo: 0, hi: 48 })).toEqual([null, { lo: 49, hi: 99 }]);
    expect(cast({ lo: 5, hi: 9 }, { lo: 0, hi: 99 })).toEqual([null, null]);
  });

  it('all ridges share one true scale: n² just reaches the top at 40, 2ⁿ breaks through at 11', () => {
    expect(ridge('n2', 40)).toBeCloseTo(CEILING);
    expect(ridge('n2', 20)).toBeCloseTo(CEILING / 4);
    expect(ridge('exp', 40)).toBe(CEILING);
    expect(2 ** 10).toBeLessThan(1600);
    expect(2 ** 11).toBeGreaterThan(1600);
    expect(breaksAt('exp')).toBe(11);
    expect(breaksAt('n2')).toBeNull();
    // the taller ridge stands behind the lower one
    expect(LANES.map(laneZ)).toEqual([...LANES.map(laneZ)].sort((a, b) => b - a));
    expect(nX(40)).toBeGreaterThan(nX(1));
    // a sheet begins on the crest where the function reaches its height
    expect(shore('n2', CEILING / 4, 0)).toBeCloseTo(20, 1);
    const g = sliceGeometry(16);
    expect(g.getAttribute('position').array.every(Number.isFinite)).toBe(true);
    g.computeBoundingBox();
    expect(g.boundingBox!.max.y).toBeLessThanOrEqual(CEILING + 1e-6);
    g.dispose();
  });
});

describe('algo rooms: the stairwell', () => {
  it('the slides\' thirteen cells in a ring, and a hand that takes the short way from the last to 0', () => {
    expect(RING_CELLS).toBe(13);
    const seats = Array.from({ length: RING_CELLS }, (_, i) => cellAt(i));
    for (let i = 0; i < RING_CELLS; i += 1) for (let j = i + 1; j < RING_CELLS; j += 1) expect(far(seats[i], seats[j])).toBeGreaterThan(1);
    const last = RING_CELLS - 1;
    const step = turnTo(cellAngle(last), 0) - cellAngle(last);
    expect(step).toBeCloseTo((2 * Math.PI) / 13);
    expect(turnTo(cellAngle(3), 2) - cellAngle(3)).toBeCloseTo((-2 * Math.PI) / 13);
  });

  it('a runaway pile lands on the floor and stays there', () => {
    for (const i of [0, 7, 23]) {
      const y0 = i * 0.3;
      expect(toppled(i, y0, 0).at[1]).toBeCloseTo(Math.max(0.16 + ((i * 13) % 7) * 0.16 - y0, 0) || 0);
      const end = toppled(i, y0, 9).at;
      expect(y0 + end[1]).toBeGreaterThan(0);
      expect(y0 + end[1]).toBeLessThan(1.3);
      expect(toppled(i, y0, 12).at).toEqual(end);
    }
  });
});

describe('algo rooms: the vault', () => {
  it('32 cells apart from each other; row 1 lies behind row 4', () => {
    const at = Array.from({ length: CELLS }, (_, k) => bedAt(k));
    for (let i = 0; i < CELLS; i += 1) for (let j = i + 1; j < CELLS; j += 1) expect(far(at[i], at[j])).toBeGreaterThan(1.1);
    expect(bedAt(0)[2]).toBeLessThan(bedAt(24)[2]);
    expect(bedAt(0)[1]).toBeGreaterThan(bedAt(24)[1]);
  });

  it('children of i hang below it at 2i and 2i+1, half a step to either side', () => {
    for (let i = 1; i <= 7; i += 1) {
      const [p, l, r] = [airAt(i), airAt(2 * i), airAt(2 * i + 1)];
      expect(l[1]).toBeLessThan(p[1]);
      expect(l[0]).toBeLessThan(p[0]);
      expect((l[0] + r[0]) / 2).toBeCloseTo(p[0]);
    }
    expect(airAt(1)[0]).toBeCloseTo(BED.x);
  });

  it('one set of twenty tiles: nobody is two things in one act', () => {
    const list = Object.values(LIST_TILES).flatMap((t) => [t.name, t.pointer]);
    const letters = Object.values(LETTER_TILES);
    for (const used of [list, letters]) {
      expect(new Set(used).size).toBe(used.length);
      expect(used.every((t) => t >= 0 && t < TILES)).toBe(true);
    }
  });
});

describe('algo rooms: the sorting line', () => {
  it('marks every record that comes after a larger one', () => {
    expect(misplaced([1, 2, 3])).toEqual([]);
    expect(misplaced([9, 20, 31, 12, 33, 25])).toEqual([3, 5]);
    expect(misplaced([])).toEqual([]);
  });

  it('the counting hand ends on the bucket of the key, after as many rounds as the quotient', () => {
    for (const [key, n] of [[120, 40], [54, 41], [97, 5]] as const) {
      const turns = windTo(key, n) / (Math.PI * 2);
      expect(Math.floor(turns + 1e-9)).toBe(Math.floor(key / n));
      expect(Math.cos(windTo(key, n) - bucketAngle(key % n, n))).toBeCloseTo(1);
    }
  });

  it('a chain grows outwards; a crowded one closes up instead of running off', () => {
    // bucket 10 of 40 lies due right: outwards is along x
    const r = (depth: number, held: number) => chainAt(10, 40, depth, held)[0];
    expect(r(1, 3)).toBeGreaterThan(r(0, 3));
    expect(r(2, 3) - r(0, 3)).toBeLessThan(1.7);
    expect(r(29, 30) - r(0, 30)).toBeLessThan(1.7);
  });
});
