import { describe, expect, it } from 'vitest';
import { APPS } from '../../src/platform/apps.ts';
import { chapterByStep } from '../../src/platform/chapters.ts';
import { EXHIBITS, placeOfExhibit } from '../../src/platform/exhibits/catalog.ts';
import { advance, BACK, COUNT, createWalk, dwell, goBy, goTo, inFront, offset, placeOf, RADIUS, release, wrap, type Walk } from '../../src/platform/exhibits/arc.ts';

const settle = (t: Walk, seconds = 6) => {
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

describe('the half circle', () => {
  const seven = [1, 2, 3, 4, 5, 6, 7];
  it('has the console in the middle and the seven behind it, from left to right', () => {
    expect(placeOf(0)).toEqual({ x: 0, z: 0, yaw: 0 });
    for (const i of seven) {
      const p = placeOf(i);
      expect(Math.hypot(p.x, p.z - BACK)).toBeCloseTo(RADIUS, 9);
      expect(p.z).toBeLessThan(-8);
      expect(p.x).toBeCloseTo(-placeOf(8 - i).x, 9);
      if (i > 1) expect(p.x).toBeGreaterThan(placeOf(i - 1).x);
    }
  });
  it('turns every machine to the visitor and keeps the plinths apart', () => {
    for (const i of seven) {
      const { x, z, yaw } = placeOf(i);
      // straight ahead of it lies one and the same point in front of the console
      const k = -x / Math.sin(yaw || 1);
      if (i !== 4) expect(z + Math.cos(yaw) * k).toBeCloseTo(12, 6);
      else expect(yaw).toBeCloseTo(0, 9);
      if (i > 1) expect(Math.hypot(x - placeOf(i - 1).x, z - placeOf(i - 1).z)).toBeGreaterThan(9.6);
    }
  });
  it('measures the short way round, across the seam too', () => {
    expect(offset(0, 7)).toBe(1);
    expect(offset(7, 0)).toBe(-1);
    expect(offset(2, 26)).toBe(0);
    for (let p = -20; p < 20; p += 0.31) for (let i = 0; i < COUNT; i += 1) expect(Math.abs(offset(i, p))).toBeLessThanOrEqual(COUNT / 2);
  });
  it('goes straight to the exhibit it is sent to, not past the ones between', () => {
    const t = createWalk(1);
    t.v = 3;
    goTo(t, 5);
    expect(t).toEqual({ pos: 5, v: 0, goal: 5, held: false });
    goBy(t, 3);
    expect(inFront(t)).toBe(0);
    goBy(t, -1);
    expect(inFront(t)).toBe(7);
  });
  it('adds quick presses up', () => {
    const t = createWalk(0);
    goBy(t, 1);
    goBy(t, 1);
    goBy(t, 1);
    settle(t);
    expect(inFront(t)).toBe(3);
  });
  it('carries a throw further than a slow release, and always clicks into a place', () => {
    const slow = createWalk(0), fast = createWalk(0);
    slow.pos = fast.pos = 0.3;
    release(slow, 0);
    release(fast, 4);
    settle(slow);
    settle(fast);
    expect(inFront(slow)).toBe(0);
    expect(inFront(fast)).toBe(2);
    for (let v = -9; v <= 9; v += 0.7) {
      const t = createWalk(0);
      release(t, v);
      settle(t);
      expect(Number.isInteger(t.pos)).toBe(true);
      expect(t.v).toBe(0);
    }
  });
  it('stays with the hand while it is held, and jumps without motion', () => {
    const t = createWalk(2);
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
    const t = createWalk(0);
    release(t, 6);
    for (let i = 0; i < 200; i += 1) advance(t, 3);
    expect(inFront(t)).toBe(2);
    expect(Number.isFinite(t.pos)).toBe(true);
  });
});

describe('the patrol', () => {
  it('visits all eight and rests longest at the console', () => {
    const t = createWalk(0);
    const seen = new Set<number>();
    for (let k = 0; k < COUNT; k += 1) {
      seen.add(inFront(t));
      expect(dwell(inFront(t))).toBeGreaterThan(6);
      goBy(t, 1);
      settle(t, 5);
    }
    expect(seen.size).toBe(COUNT);
    expect(inFront(t)).toBe(0);
    for (let i = 1; i < COUNT; i += 1) expect(dwell(i)).toBeLessThan(dwell(0));
    expect(wrap(-1)).toBe(7);
  });
});
