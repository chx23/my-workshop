import { describe, expect, it } from 'vitest';
import { createI01State, frontier, manualTree, reduceI01, referenceOrder } from '../../src/worlds/ai/levels/I01.runtime.ts';
import {
  createCircuitState,
  inheritL01,
  liveSnapshot,
  reduceCircuit,
  serializeCircuitDraft,
  starterState,
} from '../../src/worlds/logic/levels/circuitRuntime.ts';
import { solutionScript } from '../../src/worlds/logic/levels/solutions.ts';
import { replay } from '../../src/worlds/os/engine/interleave.ts';
import { queueAt, raceOf, WORKLOADS } from '../../src/worlds/os/levels/O04.runtime.ts';
import { bufferSlots, SYS0 } from '../../src/worlds/os/levels/O06.runtime.ts';

describe('physical lab instruments', () => {
  it('can plug a packaged inverter from L01 into an existing L02 circuit without losing its parts', () => {
    const previous = serializeCircuitDraft(solutionScript('L01').build().final);
    const existing = reduceCircuit(starterState('L02'), { type: 'addNode', id: 'firstGate', kind: 'NAND', position: { x: 300, y: 10 } });
    const draft = inheritL01(previous, serializeCircuitDraft(existing));
    const initial = createCircuitState('L02', draft);
    expect(initial.circuit).toEqual(existing.circuit);
    const reset = reduceCircuit(initial, { type: 'reset' });
    expect(reset.custom['mine-not@1']).toEqual(previous.custom?.['mine-not@1']);
    expect(reset.circuit.nodes.some((node) => node.id === 'firstGate')).toBe(false);
    const chip = reduceCircuit(initial, { type: 'addNode', id: 'inverse', kind: 'COMPONENT', componentKey: 'mine-not@1', position: { x: 200, y: 40 } });
    const connected = reduceCircuit(chip, { type: 'connect', id: 'a', source: 'A', sourceHandle: 'out', target: 'inverse', targetHandle: 'A' });
    expect(connected.error).toBeNull();
    expect(liveSnapshot(connected)?.ports['inverse:Y']).toBe(1);
    const high = reduceCircuit(connected, { type: 'setInputs', inputs: { A: 1, B: 0 } });
    expect(liveSnapshot(high)?.ports['inverse:Y']).toBe(0);
  });

  for (const mode of ['bfs', 'dfs'] as const) {
    it(`shows the next ${mode} candidate in the same sibling order used by the search engine`, () => {
      let state = createI01State();
      for (const id of referenceOrder(mode)) {
        expect(frontier(manualTree(state, mode), mode)[0]).toBe(id);
        state = reduceI01(state, { type: 'expand', mode, id });
      }
    });
  }

  it('hands the CPU to the next task at the quantum boundary and omits future arrivals', () => {
    const run = raceOf(WORKLOADS[0]).rr;
    expect(queueAt(run, 3)).toEqual({ active: 'P1', waiting: ['P2', 'P3'] });
    expect(queueAt(run, 4)).toEqual({ active: 'P2', waiting: ['P3', 'P1'] });
    expect(queueAt(raceOf(WORKLOADS[1]).sjf, 1)).toEqual({ active: 'P1', waiting: ['P2'] });
  });

  it('advances the buffer read head when the item leaves, before the late statistics update', () => {
    const produce = Array(8).fill(0);
    const read = [...produce, 1, 1, 1, 1];
    const before = replay(SYS0, read.slice(0, -1)).final;
    const after = replay(SYS0, read).final;
    expect(bufferSlots(SYS0, before).occupied).toEqual(new Set([0]));
    expect(after.vars.used).toBe(0);
    expect(bufferSlots(SYS0, after)).toEqual({ first: 1, next: 1, occupied: new Set() });
    expect(bufferSlots(SYS0, replay(SYS0, [...read, 1, 1, 1]).final).first).toBe(1);
  });
});
