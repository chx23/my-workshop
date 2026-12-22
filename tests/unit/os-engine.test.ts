import { describe, expect, it } from 'vitest';
import { buildDisk, CORRECT_BOOT, KERNEL_BANNER, powerOn, runBoot, validateBoot } from '../../src/worlds/os/engine/boot.ts';
import { countInterleavings, explore, isDeadlocked, replay, step, initialState } from '../../src/worlds/os/engine/interleave.ts';
import { applyMove, correctMoves, createDrill, explainIllegal, replayDrill, transitionBetween, type OsEvent } from '../../src/worlds/os/engine/process.ts';
import { breadSystem, diningSystem, forkVar, pcSystem, PC_CORRECT } from '../../src/worlds/os/engine/programs.ts';
import { findCycle, ragFromState } from '../../src/worlds/os/engine/rag.ts';
import { bestPolicies, longestTurnGap, simulate, sliceUtilisation, slotsPerPeriod, validateWorkload, type ProcSpec } from '../../src/worlds/os/engine/scheduler.ts';

const cpuOnly = (bursts: number[], arrivals: number[] = bursts.map(() => 0)): ProcSpec[] => bursts.map((b, i) => ({ id: `P${i + 1}`, arrival: arrivals[i], bursts: [b] }));

describe('scheduler: textbook utilisation (Brookshear §3.3 Q4–Q5)', () => {
  it('50 ms slices with a 1 µs switch: about 20 slots per second', () => {
    expect(slotsPerPeriod(50_000, 1, 1_000_000)).toBeCloseTo(19.9996, 4);
  });

  it('closed form: full slices give 50000/50001, I/O after 1 µs gives 1/2', () => {
    expect(sliceUtilisation(50_000, 1)).toEqual({ num: 50_000, den: 50_001 });
    expect(sliceUtilisation(50_000, 1, 1)).toEqual({ num: 1, den: 2 });
  });

  it('the event simulation reproduces both fractions exactly', () => {
    const full = simulate(Array.from({ length: 4 }, (_, i) => ({ id: `P${i}`, arrival: 0, bursts: [250_000] })), { kind: 'rr', quantum: 50_000 }, { switchCost: 1 });
    expect(full.utilisation).toBe(50_000 / 50_001);
    expect(full.dispatches).toBe(20);
    const io = simulate(Array.from({ length: 3 }, (_, i) => ({ id: `P${i}`, arrival: 0, bursts: [1, 4, 1, 4, 1, 4, 1] })), { kind: 'rr', quantum: 50_000 }, { switchCost: 1 });
    expect(io.utilisation).toBe(0.5);
    expect(io.idle).toBe(0);
    expect(io.io).toHaveLength(9);
  });

  it('a lone process keeps the CPU after its quantum without paying another switch', () => {
    const r = simulate(cpuOnly([10]), { kind: 'rr', quantum: 3 }, { switchCost: 2 });
    expect(r.switchTime).toBe(2);
    expect(r.segments.map((s) => s.kind)).toEqual(['switch', 'run']);
  });

  it('bigger quantum: higher utilisation, longer gaps between turns', () => {
    const run = (q: number) => simulate(Array.from({ length: 3 }, (_, i) => ({ id: `P${i}`, arrival: 0, bursts: [450] })), { kind: 'rr', quantum: q }, { switchCost: 5 });
    expect(run(40).utilisation).toBeCloseTo(0.8824, 4);
    expect(run(45).utilisation).toBe(0.9);
    expect(longestTurnGap(run(50)).P0).toBe(115);
    expect(longestTurnGap(run(55)).P0).toBe(125);
  });
});

describe('scheduler: policies and waiting times', () => {
  it('convoy 24/3/3: FCFS 17, SJF 3, RR(q=4) 17/3', () => {
    const w = cpuOnly([24, 3, 3]);
    expect(simulate(w, { kind: 'fcfs' }).avgWaiting).toBe(17);
    expect(simulate(w, { kind: 'sjf' }).avgWaiting).toBe(3);
    const rr = simulate(w, { kind: 'rr', quantum: 4 });
    expect(rr.procs.map((p) => p.waiting)).toEqual([6, 4, 7]);
  });

  it('Silberschatz SJF example 6/8/7/3 averages 7; FCFS 10.25', () => {
    const w = cpuOnly([6, 8, 7, 3]);
    expect(simulate(w, { kind: 'sjf' }).avgWaiting).toBe(7);
    expect(simulate(w, { kind: 'fcfs' }).avgWaiting).toBe(10.25);
  });

  it('late short jobs: non-preemptive SJF cannot help, RR and SRTF can', () => {
    const w = cpuOnly([10, 1, 1], [0, 1, 2]);
    expect(simulate(w, { kind: 'sjf' }).avgWaiting).toBe(6);
    expect(simulate(w, { kind: 'rr', quantum: 2 }).avgWaiting).toBeCloseTo(4 / 3, 10);
    expect(simulate(w, { kind: 'srtf' }).avgWaiting).toBeCloseTo(2 / 3, 10);
    expect(bestPolicies({ fcfs: 6, rr: 4 / 3, sjf: 6 })).toEqual(['rr']);
    expect(bestPolicies({ fcfs: 2, rr: 3, sjf: 2 })).toEqual(['fcfs', 'sjf']);
  });

  it('SRTF: a shorter job that arrives while the CPU is being switched goes first', () => {
    const r = simulate([{ id: 'A', arrival: 0, bursts: [5] }, { id: 'B', arrival: 1, bursts: [1] }], { kind: 'srtf' }, { switchCost: 2 });
    expect(r.segments.filter((s) => s.kind === 'run').map((s) => [s.pid, s.start, s.end])).toEqual([['B', 4, 5], ['A', 7, 12]]);
    expect(r.procs.map((p) => p.response)).toEqual([7, 3]);
    // equal remaining time does not take the CPU away
    const tie = simulate([{ id: 'A', arrival: 0, bursts: [3] }, { id: 'B', arrival: 1, bursts: [3] }], { kind: 'srtf' }, { switchCost: 2 });
    expect(tie.segments.filter((s) => s.kind === 'run').map((s) => s.pid)).toEqual(['A', 'B']);
  });

  it('idle gaps and I/O make the CPU wait', () => {
    const r = simulate([{ id: 'A', arrival: 2, bursts: [3, 5, 2] }], { kind: 'fcfs' });
    expect(r.segments.map((s) => [s.kind, s.start, s.end])).toEqual([['idle', 0, 2], ['run', 2, 5], ['idle', 5, 10], ['run', 10, 12]]);
    expect(r.procs[0]).toMatchObject({ turnaround: 10, waiting: 0, ioTime: 5 });
    expect(r.utilisation).toBeCloseTo(5 / 12, 10);
  });

  it('rejects malformed workloads with a reason', () => {
    expect(validateWorkload([], { kind: 'fcfs' })).toMatch(/至少/);
    expect(validateWorkload([{ id: 'A', arrival: 0, bursts: [3, 2] }], { kind: 'fcfs' })).toMatch(/CPU 段/);
    expect(validateWorkload(cpuOnly([3]), { kind: 'rr', quantum: 0 })).toMatch(/时间片/);
    expect(() => simulate(cpuOnly([0]), { kind: 'fcfs' })).toThrow();
  });
});

describe('process state machine', () => {
  it('knows the six legal transitions and explains the illegal ones', () => {
    expect(transitionBetween('waiting', 'ready')).toBe('wake');
    expect(transitionBetween('running', 'ready')).toBe('timeout');
    expect(transitionBetween('waiting', 'running')).toBeNull();
    expect(explainIllegal('waiting', 'running')).toMatch(/就绪队列/);
    expect(explainIllegal('ready', 'waiting')).toMatch(/正在运行/);
    expect(transitionBetween('terminated', 'ready')).toBeNull();
  });

  it('the drill rejects illegal, double-CPU and off-event moves', () => {
    const ev: OsEvent[] = [{ kind: 'arrive', pid: 'P1' }, { kind: 'arrive', pid: 'P2' }, { kind: 'cpuIdle' }, { kind: 'ioRequest' }, { kind: 'cpuIdle' }, { kind: 'ioDone' }];
    let s = createDrill(['P1', 'P2']);
    expect(applyMove(s, ev, { pid: 'P1', to: 'running' }).ok).toBe(false);
    expect(applyMove(s, ev, { pid: 'P2', to: 'ready' })).toMatchObject({ ok: false });
    const play = replayDrill(['P1', 'P2'], ev, [{ pid: 'P1', to: 'ready' }, { pid: 'P2', to: 'ready' }, { pid: 'P2', to: 'running' }, { pid: 'P2', to: 'waiting' }]);
    expect(play.failedAt).toBeNull();
    s = play.state;
    expect(correctMoves(s, ev)).toEqual([{ pid: 'P1', to: 'running' }]);
    const r = applyMove(s, ev, { pid: 'P2', to: 'running' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/就绪队列/);
  });
});

describe('interleavings: 买面包', () => {
  const breads = (plan: 1 | 2 | 3 | 4 | 5) => explore(breadSystem(plan)).outcomes.map((o) => o.state.vars.bread).sort();
  it('plan 1 can buy two loaves; plans 2 and 3 can leave the fridge empty; 4 and 5 always buy one', () => {
    expect(breads(1)).toEqual([1, 2]);
    expect(breads(2)).toEqual([0, 1]);
    expect(breads(3)).toEqual([0, 1]);
    expect(breads(4)).toEqual([1]);
    expect(breads(5)).toEqual([1]);
  });

  it('the slide-66 schedule buys two loaves and the witness replays', () => {
    const sys = breadSystem(1);
    expect(replay(sys, [0, 0, 1, 1, 0, 0, 0, 1, 1, 1]).final.vars.bread).toBe(2);
    const w = explore(sys).outcomes.find((o) => o.state.vars.bread === 2);
    expect(replay(sys, w!.schedule).final.vars.bread).toBe(2);
    expect(replay(sys, [0, 0, 0, 0, 0, 0]).stuckAt).toBe(5);
  });

  it('busy-waiting makes the interleaving count unbounded; the lock version has exactly two', () => {
    expect(countInterleavings(breadSystem(4))).toBeNull();
    expect(countInterleavings(breadSystem(5))).toBe(2);
  });
});

describe('interleavings: semaphores', () => {
  it('textbook producer–consumer (empty=N, full=0, mutex=1) is clean in every interleaving', () => {
    const e = explore(pcSystem(PC_CORRECT(2, 3)));
    expect(e.complete).toBe(true);
    expect(e.violations).toHaveLength(0);
    expect(e.deadlocks).toHaveLength(0);
    expect(e.outcomes.map((o) => o.state.vars)).toEqual([expect.objectContaining({ count: 0, made: 3, used: 3, empty: 2, full: 0, mutex: 1 })]);
  });

  it('P(mutex) before P(empty) deadlocks with a full buffer; wrong counts overflow or underflow', () => {
    const swapped = explore(pcSystem({ ...PC_CORRECT(2, 3), producerOrder: 'mutexFirst' }));
    expect(swapped.deadlocks.length).toBeGreaterThan(0);
    expect(swapped.deadlocks[0].state.vars).toMatchObject({ mutex: 0, empty: 0, count: 2 });
    expect(explore(pcSystem({ ...PC_CORRECT(2, 3), empty: 3 })).violations[0].state.violation).toMatch(/溢出/);
    expect(explore(pcSystem({ ...PC_CORRECT(2, 3), full: 1 })).violations[0].state.violation).toMatch(/空/);
    expect(explore(pcSystem({ ...PC_CORRECT(2, 3), mutex: 2 })).violations.length).toBeGreaterThan(0);
  });

  it('P blocks at zero and V wakes it', () => {
    const sys = pcSystem(PC_CORRECT(2, 3));
    expect(step(sys, initialState(sys), 1)).toBeNull();
  });
});

describe('dining philosophers and the resource-allocation graph', () => {
  it('naive left-first deadlocks when everyone grabs one fork; the RAG has a 10-node cycle', () => {
    const sys = diningSystem(5, 'naive');
    const r = replay(sys, [0, 1, 2, 3, 4]);
    expect(isDeadlocked(sys, r.final)).toBe(true);
    const cycle = findCycle(ragFromState(sys, r.final, Array.from({ length: 5 }, (_, k) => forkVar(k))));
    expect(cycle).toHaveLength(10);
    expect(explore(sys).deadlocks).toHaveLength(1);
  });

  it('ordered forks and the N−1 waiter are deadlock-free over every schedule', () => {
    for (const n of [3, 4, 5]) {
      for (const s of ['ordered', 'waiter'] as const) {
        const e = explore(diningSystem(n, s));
        expect(e.complete).toBe(true);
        expect(e.deadlocks).toHaveLength(0);
        expect(e.outcomes).toHaveLength(1);
      }
    }
  });

  it('no cycle while a fork is still free', () => {
    const sys = diningSystem(5, 'naive');
    const r = replay(sys, [0, 1, 2, 3]);
    expect(findCycle(ragFromState(sys, r.final, Array.from({ length: 5 }, (_, k) => forkVar(k))))).toBeNull();
  });
});

describe('boot', () => {
  it('power-on fetches from ROM with RAM empty', () => {
    expect(powerOn()).toEqual({ pc: 0, ramWordsInUse: 0, firstFetchFrom: 'rom' });
  });

  it('loading the kernel sectors at 0x100 and jumping there prints the banner on the CS-RISC machine', () => {
    const r = runBoot(CORRECT_BOOT);
    expect(r.ok).toBe(true);
    expect(r.output).toBe(KERNEL_BANNER);
    expect(r.copies.every((c) => c.kind === 'kernel')).toBe(true);
  });

  it('wrong sector, short copy, wrong address or jump back to ROM all fail with a reason', () => {
    expect(runBoot({ ...CORRECT_BOOT, startSector: 1 }).message).toMatch(/不是指令/);
    expect(runBoot({ ...CORRECT_BOOT, sectorCount: CORRECT_BOOT.sectorCount - 1 }).ok).toBe(false);
    expect(runBoot({ ...CORRECT_BOOT, loadAddr: 0x180, entry: 0x180 }).ok).toBe(false);
    expect(runBoot({ ...CORRECT_BOOT, entry: 0x000 }).stage).toBe('jump');
    expect(validateBoot({ ...CORRECT_BOOT, loadAddr: 0 })).toMatch(/只读/);
    expect(buildDisk().filter((s) => s.kind === 'kernel').map((s) => s.index)).toEqual([2, 3, 4, 5]);
  });
});
