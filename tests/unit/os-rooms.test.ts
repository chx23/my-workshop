import { describe, expect, it } from 'vitest';
import { fits } from '../../src/platform/relics.ts';
import { CORRECT_BOOT, DISK_SECTORS, runBoot, SECTOR_WORDS } from '../../src/worlds/os/engine/boot.ts';
import { allDone, countInterleavings, isDone, replay } from '../../src/worlds/os/engine/interleave.ts';
import { breadSystem, casualBreadSystem, diningSystem, PC_CORRECT, pcSystem } from '../../src/worlds/os/engine/programs.ts';
import { createO02State, reduceO02 } from '../../src/worlds/os/levels/O02.runtime.ts';
import { createO03State } from '../../src/worlds/os/levels/O03.runtime.ts';
import { createO04State, RACE_KINDS, raceOf, WORKLOADS } from '../../src/worlds/os/levels/O04.runtime.ts';
import { activeBread, autoSolveO05, casualTally, createO05State, gradeO05, planVerdict, reduceO05, serializeO05, tallyOf, WARM_UP, type O05Action, type O05State } from '../../src/worlds/os/levels/O05.runtime.ts';
import { BUFFER, ITEMS, maxFill, soloFill, START_CFG, verdictOf } from '../../src/worlds/os/levels/O06.runtime.ts';
import { N } from '../../src/worlds/os/levels/O07.runtime.ts';
import { wheelGeometry } from '../../src/worlds/os/scenes/clock/gears.tsx';
import { angleOf, beadsOf, beatAt, beatsOf, sectorsOf, sleevesOf, sliverZoom, statesDuring, TURN_S, viewOf } from '../../src/worlds/os/scenes/clock/clockMath.ts';
import { timetableRelic } from '../../src/worlds/os/scenes/clock/relic.ts';
import { breadErrand, breadStation, hasBox, holding, lasts, plainRack, plainStep, plainTable, rackErrand, rackStation, spotAt, tableErrand, tableSpot, toldStep, type Errand, type Spot } from '../../src/worlds/os/scenes/flat/errands.ts';
import { finishRun, holderNames, holdersOf, lockedRun } from '../../src/worlds/os/scenes/flat/flatMath.ts';
import { DOOR, forkAngle, HOMES, onRing, RACK_HOMES, SEAT_R, seatAngle } from '../../src/worlds/os/scenes/flat/layout.ts';
import { mutexRelic } from '../../src/worlds/os/scenes/flat/relic.ts';
import { bootLength, bootMoment, lifeOf, memoryDots, sectorAngle, sectorRange, sectorUnder } from '../../src/worlds/os/scenes/pc/pcMath.ts';
import { processRelic } from '../../src/worlds/os/scenes/pc/relic.ts';

const bread = (s: O05State, ...steps: O05Action[]) => steps.reduce(reduceO05, s);
const push = (proc: number): O05Action => ({ type: 'step', proc });

describe('keepsakes of the three rooms', () => {
  it('always have the shape the next room reads, from an empty draft as well as from a played one', () => {
    let life = createO02State();
    life = reduceO02(life, { type: 'move', pid: 'P1', to: 'ready' });
    for (const s of [undefined, createO02State(), life]) {
      const r = processRelic([undefined, s]);
      expect(fits('O01', r.kind, r.data)).toBe(true);
    }
    expect(processRelic([undefined, life]).data).toMatchObject({ pid: 1, states: ['创建', '就绪'] });

    for (const kind of RACE_KINDS) for (const round of [0, 1, 2]) {
      const s = { ...createO04State(), round, inspect: { policy: kind, time: 0 } };
      const r = timetableRelic([createO03State(), s]);
      expect(fits('O03', r.kind, r.data), `${kind} ${round}`).toBe(true);
      const { slots } = r.data as { slots: { from: number; to: number }[] };
      expect(slots.reduce((n, x) => n + x.to - x.from, 0)).toBe(WORKLOADS[round].procs.reduce((n, p) => n + p.bursts.reduce((a, b) => a + b, 0), 0));
    }

    for (const s of [undefined, createO05State(), autoSolveO05(createO05State()).reduce((a, x) => reduceO05(a, x.action), createO05State())]) {
      const r = mutexRelic([s]);
      expect(fits('O05', r.kind, r.data)).toBe(true);
    }
  });

  it('the lock remembers who really got it first', () => {
    const locked = bread(createO05State(), { type: 'selectRound', index: 1 }, { type: 'choosePlan', plan: 5 });
    expect(holderNames(bread(locked, push(1)))).toEqual(['小红', '小明']);
    expect(holderNames(bread(locked, push(0)))).toEqual(['小明', '小红']);
    // without a hand-made run the first one to move in round one goes first
    expect(holderNames(bread(createO05State(), { type: 'selectRound', index: 0 }, push(1)))).toEqual(['小红', '小明']);
    const sys = breadSystem(5);
    const run = lockedRun(bread(locked, push(1), push(1)));
    const { states } = replay(sys, run);
    expect(allDone(sys, states[states.length - 1])).toBe(true);
    expect(states[states.length - 1].vars.bread).toBe(1);
    expect(holdersOf(sys, run)).toHaveLength(2);
  });
});

describe('the open computer', () => {
  it('fills memory sector by sector and only then jumps', () => {
    const run = runBoot(CORRECT_BOOT);
    const end = bootLength(run);
    let landed = 0;
    for (let t = 0; t <= end; t += 0.05) {
      const m = bootMoment(run, t);
      expect(m.landed).toBeGreaterThanOrEqual(landed);
      landed = m.landed;
      if (m.jumped) expect(m.landed).toBe(run.copies.length);
      if (m.printed) expect(m.jumped).toBe(true);
    }
    expect(bootMoment(run, end)).toMatchObject({ landed: run.copies.length, printed: run.output.length, over: true });
    expect(memoryDots(run.copies, 0).some((d) => d > 0)).toBe(false);
    expect(memoryDots(run.copies, run.copies.length).filter((d) => d > 0)).toHaveLength(run.copies.length * SECTOR_WORDS * 32);
  });

  it('a hand on the platter finds the sector that is drawn there, and a range works both ways', () => {
    for (let i = 0; i < DISK_SECTORS; i += 1) expect(sectorUnder(Math.sin(sectorAngle(i)), -Math.cos(sectorAngle(i)))).toBe(i);
    expect(sectorRange(5, 2)).toEqual(sectorRange(2, 5));
    expect(sectorRange(2, 5)).toEqual({ startSector: 2, sectorCount: 4 });
  });

  it('a refused move is kept for the robot to act out, but leaves no trace in its life', () => {
    const s = reduceO02(createO02State(), { type: 'move', pid: 'P1', to: 'terminated' });
    expect(s.lastTry).toMatchObject({ pid: 'P1', to: 'terminated' });
    expect(lifeOf(s.log, 'P1')).toEqual(['new']);
    expect(reduceO02(s, { type: 'move', pid: 'P1', to: 'ready' }).lastTry).toBeNull();
  });
});

describe('the clock loft', () => {
  it('the dial always closes, keeps the order of time and never hides a switch', () => {
    for (const [round, quantum] of [[0, 50], [2, 50], [3, 5], [3, 45], [3, 100]]) {
      const view = viewOf({ ...createO03State(), round, quantum });
      const sectors = sectorsOf(view.sim, view.window);
      expect(sectors[0].a0).toBe(0);
      expect(sectors.at(-1)!.a1).toBeCloseTo(Math.PI * 2, 6);
      sectors.slice(1).forEach((x, i) => expect(x.a0).toBe(sectors[i].a1));
      expect(Math.min(...sectors.map((x) => x.a1 - x.a0))).toBeGreaterThan(0);
      expect(sliverZoom(sectors, view.window)).toBeGreaterThanOrEqual(1);
      expect(angleOf(sectors, 0)).toBe(0);
      const beats = beatsOf(sectors, view.pace);
      beats.forEach((b, i) => {
        expect(beatAt(beats, (b.from + b.to) / 2)).toBe(i);
        if (sectors[i].seg.kind === 'switch') expect(b.to - b.from).toBeGreaterThanOrEqual(TURN_S - 1e-9);
      });
      for (const { seg } of sectors) {
        const running = Object.values(statesDuring(view.sim, seg)).filter((x) => x === 'running');
        expect(running).toHaveLength(seg.kind === 'run' ? 1 : 0);
      }
    }
  });

  it('counts one bead for every unit that somebody waits', () => {
    for (const w of WORKLOADS) {
      const runs = raceOf(w);
      for (const k of RACE_KINDS) {
        const beads = beadsOf(runs[k]);
        for (const p of runs[k].procs) expect(beads.filter((b) => b.pid === p.id), `${k} ${p.id}`).toHaveLength(p.waiting);
        expect(sleevesOf(runs[k]).every((x) => x.end > x.start)).toBe(true);
      }
    }
  });

  it('cuts wheels without a single broken normal: one of them turns the whole picture black', () => {
    for (const [teeth, spokes] of [[64, 8], [48, 6], [24, 5], [14, 0]]) {
      const n = wheelGeometry(teeth, 0.16, spokes).getAttribute('normal');
      for (let i = 0; i < n.count; i += 1) expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeGreaterThan(0.5);
    }
  });
});

describe('two roommates and a fridge', () => {
  it('counts every interleaving once: without an agreement nearly all of them buy twice', () => {
    const casual = casualBreadSystem();
    expect([...casualTally!.values()].reduce((a, b) => a + b, 0)).toBe(countInterleavings(casual));
    expect(casualTally!.get(2)!).toBeGreaterThan(casualTally!.get(1)! * 10);
    for (const plan of [1, 2, 3, 5] as const) {
      const tally = tallyOf(plan)!;
      expect([...tally.values()].reduce((a, b) => a + b, 0), `plan ${plan}`).toBe(countInterleavings(breadSystem(plan)));
      expect([...tally.keys()].sort()).toEqual(planVerdict(plan).breads);
    }
    // busy waiting never ends, so there is nothing to count
    expect(tallyOf(4)).toBeNull();
  });

  it('the warm-up and the hand-made run of a plan are free play and never graded', () => {
    let s = createO05State();
    expect(s.round).toBe(WARM_UP);
    s = bread(s, push(0), push(1), push(0), push(0), push(0), push(1), push(1), push(1));
    expect(activeBread(s).run.final.vars.bread).toBe(2);
    expect(s.schedule).toEqual([]);
    expect(gradeO05(s).checks.some((c) => c.passed)).toBe(false);
    // no plan yet: nobody moves
    const fixing = bread(s, { type: 'selectRound', index: 1 });
    expect(bread(fixing, push(0))).toBe(fixing);
    const locked = bread(fixing, { type: 'choosePlan', plan: 5 }, push(0));
    expect(bread(locked, push(1))).toBe(locked);
    expect(bread(locked, { type: 'undo' }).trial).toEqual([]);
    expect(bread(locked, { type: 'choosePlan', plan: 3 }).trial).toEqual([]);
  });

  it('plays back the counterexample of a bad plan and has none for a good one', () => {
    const s = bread(createO05State(), { type: 'selectRound', index: 1 }, { type: 'choosePlan', plan: 3 }, { type: 'counterexample' });
    expect(activeBread(s).run.stuckAt).toBeNull();
    expect(activeBread(s).run.final.vars.bread).toBe(planVerdict(3).bad!.bread);
    const good = bread(s, { type: 'choosePlan', plan: 5 });
    expect(bread(good, { type: 'counterexample' })).toBe(good);
  });

  it('still opens drafts written before the warm-up existed, and refuses impossible ones', () => {
    const old = { round: 1, schedule: [0, 0, 1, 1, 0, 0, 0, 1, 1, 1], plan: 5, firstPlan: 3 };
    expect(createO05State(old)).toMatchObject({ ...old, trial: [], casual: [] });
    expect(gradeO05(createO05State(old)).passed).toBe(true);
    const fresh = serializeO05(createO05State());
    for (const bad of [{ ...old, trial: [0, 1] }, { ...old, plan: null, trial: [0] }, { ...old, casual: [0, 0, 0, 0, 0] }]) expect(serializeO05(createO05State(bad))).toEqual(fresh);
  });
});

describe('people of the flat', () => {
  const systems = [
    ...[1, 2, 3, 4, 5].map((p) => ({ name: `plan ${p}`, sys: breadSystem(p as 1), errand: breadErrand, home: breadStation, says: plainStep })),
    { name: 'no agreement', sys: casualBreadSystem(), errand: breadErrand, home: breadStation, says: plainStep },
    { name: 'rack', sys: pcSystem(PC_CORRECT(BUFFER, ITEMS)), errand: rackErrand, home: rackStation, says: plainRack },
    ...(['naive', 'ordered', 'waiter'] as const).map((s) => ({ name: s, sys: diningSystem(N, s), errand: tableErrand, home: tableSpot, says: (x: Parameters<typeof plainTable>[0]) => plainTable(x) })),
  ];

  it('every step of every program is acted out in at most five seconds and has words of its own', () => {
    const spot: Spot = { x: 0, z: 0, face: null, pose: null, loaded: false };
    for (const { name, sys, errand, home, says } of systems) {
      const schedule = finishRun(sys, []);
      const { states } = replay(sys, schedule);
      expect(allDone(sys, states[states.length - 1]), name).toBe(true);
      schedule.forEach((p, k) => {
        const ins = sys.programs[p].code[states[k].pcs[p]];
        const e: Errand = errand(sys, states[k], p);
        expect(lasts(e), `${name}: ${ins.text}`).toBeGreaterThan(0.1);
        expect(lasts(e), `${name}: ${ins.text}`).toBeLessThan(5);
        // the errand ends where it said it would, whatever the frame rate
        spotAt(e, home(sys, states[k], p), 99, spot);
        expect([spot.x, spot.z]).toEqual([...e[e.length - 1].to]);
        expect(says(ins, p)).not.toMatch(/[()=]|undefined/);
        if (name.startsWith('plan') || name === 'no agreement') expect(toldStep(ins, states[k], states[k + 1], p).length).toBeGreaterThan(3);
      });
    }
  });

  it('a roommate is out of the house exactly while shopping', () => {
    const sys = casualBreadSystem();
    const { states } = replay(sys, [0, 0, 0, 0]);
    expect(states.map((s) => breadStation(sys, s, 0) === DOOR)).toEqual([false, false, true, true, false]);
    expect(breadStation(sys, states[4], 0)).toBe(HOMES[0]);
    expect(isDone(sys, states[4], 0)).toBe(true);
  });

  it('boxes and tokens are never doubled or lost', () => {
    const sys = pcSystem(PC_CORRECT(BUFFER, ITEMS));
    const { states } = replay(sys, finishRun(sys, []));
    for (const s of states) {
      const inHand = Number(holding(sys, s, 0, 'empty', 'full')) + Number(holding(sys, s, 1, 'full', 'empty'));
      expect(s.vars.empty + s.vars.full + inHand).toBe(BUFFER);
      const keys = Number(holding(sys, s, 0, 'mutex', 'mutex')) + Number(holding(sys, s, 1, 'mutex', 'mutex'));
      expect(s.vars.mutex + keys).toBe(1);
      expect(hasBox(sys, s, 1)).toBe(s.pcs[1] > 3 && s.pcs[1] <= 6);
    }
    expect(rackStation(sys, states[0], 0)).toBe(RACK_HOMES[0]);
    expect(soloFill(START_CFG).every((p) => p === 0)).toBe(true);
    expect(maxFill(START_CFG)).toBe(BUFFER);
    expect(verdictOf(START_CFG).kind).toBe('deadlock');
  });

  it('fork k lies between diners k − 1 and k', () => {
    for (let k = 0; k < N; k += 1) {
      const fork = onRing(forkAngle(k), SEAT_R);
      const far = Array.from({ length: N }, (_, i) => {
        const seat = onRing(seatAngle(i), SEAT_R);
        return { i, d: Math.hypot(seat[0] - fork[0], seat[1] - fork[1]) };
      }).sort((a, b) => a.d - b.d);
      expect(far.slice(0, 2).map((x) => x.i).sort()).toEqual([(k + N - 1) % N, k].sort());
      expect(far[0].d).toBeCloseTo(far[1].d, 6);
    }
  });
});
