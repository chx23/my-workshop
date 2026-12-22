import { describe, expect, it } from 'vitest';
import { bubblesInEx, stageAt } from '../../src/worlds/cpu/engine/pipeline.ts';
import { createR07State, r07Schedule, reduceR07 } from '../../src/worlds/cpu/levels/r07Runtime.ts';
import { bootRound } from '../../src/worlds/cpu/levels/v02Runtime.ts';
import { stepV8 } from '../../src/worlds/cpu/engine/v8.ts';
import { bubbleStations, damp, lineSlots, springStep } from '../../src/worlds/cpu/scenes/sceneMath.ts';

describe('cpu scene helpers', () => {
  it('damp approaches the target without overshoot and is frame-rate independent', () => {
    let a = 0;
    for (let i = 0; i < 60; i += 1) a = damp(a, 10, 5, 1 / 60);
    let b = 0;
    for (let i = 0; i < 30; i += 1) b = damp(b, 10, 5, 1 / 30);
    expect(a).toBeLessThan(10);
    expect(a).toBeCloseTo(b, 6);
    expect(a).toBeCloseTo(10 * (1 - Math.exp(-5)), 6);
  });

  it('springStep settles on the target after a soft overshoot', () => {
    let x = 1.5;
    let v = 0;
    let min = x;
    for (let i = 0; i < 240; i += 1) {
      [x, v] = springStep(x, v, 0, 150, 13, 1 / 60);
      min = Math.min(min, x);
    }
    expect(min).toBeLessThan(0);
    expect(min).toBeGreaterThan(-0.3);
    expect(Math.abs(x)).toBeLessThan(1e-3);
  });

  it('the V02 rounds run in order, following the jump', () => {
    const executedPcs = (m: ReturnType<typeof bootRound>, steps: number) => {
      const out: number[] = [];
      for (let i = 0; i < steps && !m.halted; i += 1, m = stepV8(m)) out.push(m.pc);
      return out;
    };
    expect(executedPcs(bootRound(0), 3)).toEqual([0x00, 0x02, 0x04]);
    const all = executedPcs(bootRound(1), 100);
    expect(all[0]).toBe(0x80);
    // x − y has its sign bit set, so the program jumps from 92 to 98 and halts at 9A.
    expect(all).toContain(0x98);
    expect(all).not.toContain(0x94);
    expect(all[all.length - 1]).toBe(0x9a);
  });

  it('lineSlots puts every instruction at its stage, queues fetches and retires finished ones', () => {
    const sched = r07Schedule(createR07State());
    expect(lineSlots(sched, 0).every((s) => s.station === -1)).toBe(true);
    for (let c = 1; c <= sched.totalCycles; c += 1) {
      const slots = lineSlots(sched, c);
      slots.forEach((slot, i) => {
        const st = stageAt(sched.rows[i], c);
        if (!st) expect(slot.station === -1 || slot.station === 5).toBe(true);
        else expect(slot.stalled).toBe(st === 'stall');
      });
      // Outside the fetch queue a station never holds two instructions.
      for (let s = 1; s <= 4; s += 1) expect(slots.filter((x) => x.station === s).length).toBeLessThanOrEqual(1);
      const queue = slots.filter((x) => x.station === 0).map((x) => x.queue);
      expect(queue).toEqual(queue.map((_, k) => k));
    }
    expect(lineSlots(sched, sched.totalCycles + 1).every((s) => s.station === 5)).toBe(true);
  });

  it('bubbleStations follows each EX bubble down through MEM and WB, and vanishes once scheduled away', () => {
    const s0 = createR07State();
    const sched = r07Schedule(s0);
    const [first] = bubblesInEx(sched);
    expect(first).toBeDefined();
    expect(bubbleStations(sched, first)).toContain(2);
    expect(bubbleStations(sched, first + 1)).toContain(3);
    expect(bubbleStations(sched, first + 2)).toContain(4);
    // The level's solution (forwarding + ADD moved down two) has no bubbles at all.
    let solved = reduceR07(s0, { type: 'forwarding', on: true });
    solved = reduceR07(reduceR07(solved, { type: 'move', from: 3, to: 4 }), { type: 'move', from: 4, to: 5 });
    const best = r07Schedule(solved);
    for (let c = 0; c <= best.totalCycles; c += 1) expect(bubbleStations(best, c)).toEqual([]);
  });
});
