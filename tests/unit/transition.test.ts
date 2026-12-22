import { beforeEach, describe, expect, it } from 'vitest';
import type { Route } from '../../src/platform/router.ts';
import { HOLD_MAX_MS, IN_MS, OUT_MS, POP_IN_MS, createDirector, kindFor } from '../../src/platform/transition/director.ts';

const MAP: Route = { name: 'map' };
const ATLAS: Route = { name: 'map', view: 'atlas' };
const MAZE: Route = { name: 'map', view: 'play/maze' };
const CPU: Route = { name: 'world', world: 'cpu' };
const R01: Route = { name: 'level', world: 'cpu', lessonId: 'R01' };
const R02: Route = { name: 'level', world: 'cpu', lessonId: 'R02' };
const L01: Route = { name: 'level', world: 'logic', lessonId: 'L01' };

/** Fake clock + a hash that the director writes and the test "delivers" as a route change. */
function rig(reduced = false, load?: (r: Route) => Promise<unknown>) {
  let now = 0;
  let timers: { at: number; fn: () => void; id: number }[] = [];
  let nextId = 1;
  const written: Route[] = [];
  const preloaded: Route[] = [];
  const beats: string[] = [];
  const d = createDirector({
    now: () => now,
    setTimeout: (fn, ms) => {
      const id = nextId++;
      timers.push({ at: now + ms, fn, id });
      return id;
    },
    clearTimeout: (h) => {
      timers = timers.filter((t) => t.id !== h);
    },
    writeRoute: (r) => {
      written.push(r);
      d.routeChanged(r); // the hashchange listener fires synchronously in this rig
    },
    reducedMotion: () => reduced,
    accentFor: (r) => (r.name === 'map' ? 'gold' : r.name === 'app' ? 'app' : r.world),
    titleFor: (r) => r.name,
    preload: (r) => { preloaded.push(r); return load?.(r); },
    onBeat: (phase, kind) => beats.push(`${phase}:${kind}`),
  });
  const advance = (ms: number) => {
    const end = now + ms;
    for (;;) {
      const due = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      timers = timers.filter((t) => t !== due);
      now = due.at;
      due.fn();
    }
    now = end;
  };
  return { d, advance, written, preloaded, beats, phase: () => d.store.getState().phase };
}

describe('kindFor', () => {
  it('dives deeper, backs out shallower, slides between sibling lessons', () => {
    expect(kindFor(MAP, CPU)).toBe('dive');
    expect(kindFor(CPU, R01)).toBe('dive');
    expect(kindFor(R01, CPU)).toBe('back');
    expect(kindFor(R01, MAP)).toBe('back');
    expect(kindFor(R01, R02)).toBe('slide');
    expect(kindFor(R01, L01)).toBe('dive');
    expect(kindFor(MAP, ATLAS)).toBe('dive');
    expect(kindFor(ATLAS, MAP)).toBe('back');
  });
});

describe('transition director', () => {
  let r: ReturnType<typeof rig>;
  beforeEach(() => {
    r = rig();
    r.d.routeChanged(MAP); // first render
  });

  it('plays out → hold → in → idle and writes the hash only after the out beat', () => {
    r.d.go(CPU, { origin: { x: 10, y: 20 } });
    expect(r.phase()).toBe('out');
    expect(r.d.store.getState()).toMatchObject({ kind: 'dive', accent: 'cpu', title: 'world', origin: { x: 10, y: 20 } });
    r.advance(OUT_MS - 1);
    expect(r.written).toEqual([]);
    r.advance(1);
    expect(r.written).toEqual([CPU]);
    expect(r.phase()).toBe('hold');
    const navId = r.d.store.getState().navId;
    r.d.stageReady(navId);
    expect(r.phase()).toBe('in');
    r.advance(IN_MS);
    expect(r.phase()).toBe('in'); // a timer alone cannot tell that the lens has arrived
    r.d.stageSettled(navId);
    expect(r.phase()).toBe('idle');
    expect(r.beats).toEqual(['out:dive', 'hold:dive', 'in:dive', 'idle:dive']);
  });

  it('travels to the journey map, but stays in one scene between the hall and the depths of its console', () => {
    r.d.go(MAZE);
    expect(r.written).toEqual([MAZE]);
    expect(r.beats).toEqual([]);
    r.d.go(ATLAS);
    expect(r.phase()).toBe('out');
    r.advance(OUT_MS);
    expect(r.written).toEqual([MAZE, ATLAS]);
    expect(r.phase()).toBe('hold');
    r.d.stageReady(r.d.store.getState().navId);
    r.advance(IN_MS + HOLD_MAX_MS);
    r.d.go(MAP);
    expect(r.beats).toContain('out:back');
  });

  it('releases a pending arrival after HOLD_MAX_MS when the new stage never reports', () => {
    r.d.go(CPU);
    r.advance(OUT_MS);
    expect(r.phase()).toBe('hold');
    r.advance(HOLD_MAX_MS - 1);
    expect(r.phase()).toBe('hold');
    r.advance(1);
    expect(r.phase()).toBe('in');
    r.advance(IN_MS + HOLD_MAX_MS);
    expect(r.phase()).toBe('idle');
  });

  it('ignores readiness from a stage mounted before the navigation (the old page)', () => {
    const oldNav = r.d.store.getState().navId;
    r.d.go(CPU);
    r.advance(OUT_MS);
    r.d.stageReady(oldNav);
    expect(r.phase()).toBe('hold');
  });

  it('hands the arrival move to the new stage exactly once', () => {
    r.d.go(CPU);
    r.advance(OUT_MS);
    const navId = r.d.store.getState().navId;
    expect(r.d.consumeArrival(navId - 1)).toBeNull();
    expect(r.d.consumeArrival(navId)).toBe('dive');
    expect(r.d.consumeArrival(navId)).toBeNull();
  });

  it('preloads the destination while leaving', () => {
    r.d.go(R01);
    expect(r.preloaded).toEqual([R01]);
  });

  it('a second click while leaving retargets without restarting the beat', () => {
    r.d.go(CPU);
    r.advance(100);
    r.d.go(R01);
    expect(r.phase()).toBe('out');
    r.advance(OUT_MS - 100);
    expect(r.written).toEqual([R01]);
  });

  it('ignores stale preload completion and cancels a reversal before changing history', async () => {
    let ready!: () => void;
    const slow = new Promise<void>((resolve) => { ready = resolve; });
    const q = rig(false, async (route) => { if (route === L01) await slow; });
    q.d.routeChanged(MAP);
    q.d.go(L01);
    q.advance(OUT_MS + 100);
    expect(q.written).toEqual([]);
    q.d.go(CPU, { at: [5, 6, 7] });
    expect(q.d.store.getState().at).toEqual([5, 6, 7]);
    await Promise.resolve();
    q.advance(1);
    expect(q.written).toEqual([CPU]);
    ready();
    await slow;
    await Promise.resolve();
    q.advance(2500);
    expect(q.written).toEqual([CPU]);
    q.d.go(R01);
    q.d.go(CPU);
    await Promise.resolve();
    q.advance(500);
    expect(q.written).toEqual([CPU]);
    expect(q.phase()).toBe('idle');
  });

  it('lets manual camera control take over and only settles the active arrival', () => {
    r.d.go(CPU);
    r.d.interrupt();
    r.advance(OUT_MS);
    expect(r.written).toEqual([]);
    r.d.go(CPU);
    r.advance(OUT_MS);
    const id = r.d.store.getState().navId;
    r.d.stageReady(id);
    r.d.stageSettled(id - 1);
    expect(r.phase()).toBe('in');
    r.d.stageSettled(id);
    expect(r.phase()).toBe('idle');
  });

  it('navigating to the current route does nothing', () => {
    r.d.go(MAP);
    expect(r.phase()).toBe('idle');
    expect(r.written).toEqual([]);
  });

  it('back / forward (a route change it did not start) plays a short reveal only', () => {
    r.d.routeChanged(CPU);
    expect(r.phase()).toBe('in');
    expect(r.d.store.getState().kind).toBe('pop');
    const navId = r.d.store.getState().navId;
    expect(r.d.consumeArrival(navId)).toBe('pop');
    r.advance(POP_IN_MS);
    expect(r.phase()).toBe('in');
    r.d.stageSettled(navId);
    expect(r.phase()).toBe('idle');
  });

  it('with reduced motion navigations swap instantly and owe no camera move', () => {
    const q = rig(true);
    q.d.routeChanged(MAP);
    q.d.go(CPU);
    expect(q.written).toEqual([CPU]);
    expect(q.phase()).toBe('idle');
    expect(q.d.consumeArrival(q.d.store.getState().navId)).toBeNull();
    q.d.routeChanged(MAP);
    expect(q.phase()).toBe('idle');
  });
});
