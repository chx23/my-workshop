import { describe, expect, it } from 'vitest';
import { APPS } from '../../src/platform/apps.ts';
import { chapterByStep } from '../../src/platform/chapters.ts';
import { EXHIBITS, placeOfExhibit } from '../../src/platform/exhibits/catalog.ts';
import { advance, COUNT, createTable, dwell, inFront, offset, placeOf, RADIUS, release, turnBy, turnTo, wrap, type Table } from '../../src/platform/exhibits/turntable.ts';

const settle = (t: Table, seconds = 6) => {
  let peak = 0;
  for (let i = 0; i < seconds * 60; i += 1) {
    advance(t, 1 / 60);
    peak = Math.max(peak, Math.abs(t.v));
  }
  return peak;
};

describe('the eight exhibits', () => {
  it('starts with the console, then every application once, in course order', () => {
    expect(EXHIBITS).toHaveLength(COUNT);
    expect(EXHIBITS.map((e) => e.id)).toEqual(['console', ...APPS.map((a) => a.id)]);
    expect(EXHIBITS.map((e) => placeOfExhibit(e.id))).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });
  it('names only real chapters as its ingredients', () => {
    for (const e of EXHIBITS) {
      expect(e.uses.length, e.id).toBeGreaterThan(0);
      for (const id of e.uses) expect(chapterByStep[id]?.id, `${e.id} uses ${id}`).toBe(id);
    }
  });
});

describe('the turntable', () => {
  it('puts the exhibit in front at the origin and the others round the axis', () => {
    expect(placeOf(3, 3)).toEqual({ x: 0, z: 0, yaw: 0 });
    for (let i = 0; i < COUNT; i += 1) {
      const p = placeOf(i, 1.37);
      expect(Math.hypot(p.x, p.z + RADIUS)).toBeCloseTo(RADIUS, 9);
    }
    expect(placeOf(1, 0).x).toBeGreaterThan(0);
    expect(placeOf(7, 0).x).toBeLessThan(0);
  });
  it('measures the short way round, across the seam too', () => {
    expect(offset(0, 7)).toBe(1);
    expect(offset(7, 0)).toBe(-1);
    expect(offset(2, 26)).toBe(0);
    for (let p = -20; p < 20; p += 0.31) for (let i = 0; i < COUNT; i += 1) expect(Math.abs(offset(i, p))).toBeLessThanOrEqual(COUNT / 2);
  });
  it('comes to rest exactly on the exhibit it was sent to, by the shorter way', () => {
    const t = createTable(0);
    turnTo(t, 7);
    expect(t.goal).toBe(-1);
    settle(t);
    expect(t).toEqual({ pos: 7, v: 0, goal: 7, held: false });
    expect(inFront(t)).toBe(7);
  });
  it('adds quick presses up', () => {
    const t = createTable(0);
    turnBy(t, 1);
    turnBy(t, 1);
    turnBy(t, 1);
    settle(t);
    expect(inFront(t)).toBe(3);
  });
  it('carries a throw further than a slow release, and always clicks into a place', () => {
    const slow = createTable(0), fast = createTable(0);
    slow.pos = fast.pos = 0.3;
    release(slow, 0);
    release(fast, 4);
    settle(slow);
    settle(fast);
    expect(inFront(slow)).toBe(0);
    expect(inFront(fast)).toBe(2);
    for (let v = -9; v <= 9; v += 0.7) {
      const t = createTable(0);
      release(t, v);
      settle(t);
      expect(Number.isInteger(t.pos)).toBe(true);
      expect(t.v).toBe(0);
    }
  });
  it('stays with the hand while it is held, and jumps without motion', () => {
    const t = createTable(2);
    t.held = true;
    t.pos = 2.4;
    advance(t, 1 / 60);
    expect(t.pos).toBe(2.4);
    t.held = false;
    t.goal = 5;
    advance(t, 1 / 60, true);
    expect(t.pos).toBe(5);
  });
  it('does not blow up on a long frame', () => {
    const t = createTable(0);
    turnBy(t, 4);
    for (let i = 0; i < 200; i += 1) advance(t, 3);
    expect(inFront(t)).toBe(4);
    expect(Number.isFinite(t.pos)).toBe(true);
  });
});

describe('the patrol', () => {
  it('visits all eight and rests longest at the console', () => {
    const t = createTable(0);
    const seen = new Set<number>();
    for (let k = 0; k < COUNT; k += 1) {
      seen.add(inFront(t));
      expect(dwell(inFront(t))).toBeGreaterThan(6);
      turnBy(t, 1);
      settle(t, 5);
    }
    expect(seen.size).toBe(COUNT);
    expect(inFront(t)).toBe(0);
    for (let i = 1; i < COUNT; i += 1) expect(dwell(i)).toBeLessThan(dwell(0));
    expect(wrap(-1)).toBe(7);
  });
});
