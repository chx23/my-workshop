import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { APPS } from '../../src/platform/apps.ts';
import { HALTS, haltOf, nearest, onLine, rideView, settle, step, tramAt } from '../../src/platform/map/ride.ts';
import { LENGTH, STATIONS } from '../../src/platform/map/route.ts';

describe('riding along the line', () => {
  it('stops at every station, every application and the console, in order and apart', () => {
    const ids = HALTS.map((h) => h.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual([...STATIONS.map((s) => s.id), ...APPS.map((a) => a.id), 'console'].sort());
    for (let i = 1; i < HALTS.length; i += 1) expect(HALTS[i].s - HALTS[i - 1].s, HALTS[i].id).toBeGreaterThan(0.6);
  });
  it('comes to rest on a halt: a small push already reaches the next one', () => {
    for (const h of HALTS) expect(nearest(h.s)).toBe(h);
    const at = haltOf('L01');
    expect(settle(at.s + 0.5, 0.5)).toBe(step(at, 1));
    expect(settle(at.s - 0.5, -0.5)).toBe(step(at, -1));
    expect(settle(at.s, 0)).toBe(at);
  });
  it('never leaves the line', () => {
    expect(step(HALTS[0], -99)).toBe(HALTS[0]);
    expect(step(HALTS[0], 99)).toBe(HALTS[HALTS.length - 1]);
    expect(onLine(-50)).toBe(HALTS[0].s);
    expect(onLine(500)).toBe(HALTS[HALTS.length - 1].s);
  });
  it('moves the tram forwards only, on the rails, and short of the station it came to see', () => {
    let last = 0;
    for (let s = HALTS[0].s; s <= HALTS[HALTS.length - 1].s; s += 0.05) {
      const t = tramAt(s);
      expect(t).toBeGreaterThanOrEqual(last - 1e-9);
      expect(t).toBeLessThanOrEqual(LENGTH);
      last = t;
    }
    for (const h of STATIONS) expect(tramAt(h.s)).toBeLessThan(h.s);
  });
  it('moves the eye without a jump, always in front of what it looks at', () => {
    const eye = new Vector3(), target = new Vector3(), before = new Vector3();
    rideView(HALTS[0].s, 1.6, before, target);
    for (let s = HALTS[0].s; s <= HALTS[HALTS.length - 1].s; s += 0.02) {
      rideView(s, 1.6, eye, target);
      expect(eye.distanceTo(before), `at ${s.toFixed(2)}`).toBeLessThan(0.35);
      expect(eye.z - target.z).toBeGreaterThan(5);
      before.copy(eye);
    }
  });
});
