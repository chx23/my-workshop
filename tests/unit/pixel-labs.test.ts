import { expect, it } from 'vitest';
import { createRiscState, reduceRisc } from '../../src/worlds/cpu/levels/riscRuntime.ts';
import { createCompilerState, linkedView, reduceCompiler } from '../../src/worlds/compiler/levels/compilerRuntime.ts';
import { buildPipelineLayout, focusRootFor } from '../../src/worlds/compiler/scenes/pipelineLayout.ts';
import { createR08State, r08Cache, reduceR08 } from '../../src/worlds/cpu/levels/r08Runtime.ts';

it('R06 differentiates unwritten cells from zero and same-colour stores across a breakpoint', () => {
  const source = 'MOVI R0,0\nST R0,[0xF00]\nMOVI R1,0xF00\nSTR R0,[R1+0]\nHLT';
  const first = reduceRisc(createRiscState('R06', { source, breakpoints: [3] }), { type: 'run' });
  const second = reduceRisc(first, { type: 'run' });
  expect(first.machine!.pixelStores[0]).toEqual({ pc: 1, before: 0, after: 0, cycle: 6 });
  expect(second.machine!.pixelStores[0]).toEqual({ pc: 3, before: 0, after: 0, cycle: 12 });
  expect(second.machine!.pixelStores[1]).toBeUndefined();
  expect(reduceRisc(second, { type: 'resetMachine' }).machine).toBeNull();
});

it('C06 maps an overwritten pixel to the last store, even when STR would fall off the 3D rack', () => {
  const source = 'int main() {\n pixel(2,9,3);\n pixel(2,9,7);\n return 0;\n}';
  const run = reduceCompiler(createCompilerState('C06', { source }), { type: 'run' });
  const pick = reduceCompiler(run, { type: 'select', selection: { kind: 'pixel', index: 0x92 } });
  const view = linkedView(pick);
  expect(view.sourceLines).toEqual([3]);
  expect(view.asmLines).toHaveLength(1);
  const store = pick.machine!.pixelStores[0x92]!;
  expect(store).toMatchObject({ before: 3, after: 7 });
  const storeLine = pick.compiled.assembled!.addrToLine[store.pc];
  expect(view.asmLines[0]).toBe(storeLine);
  const root = focusRootFor(pick.compiled, pick.source, view.primaryNodeId, 1);
  expect(buildPipelineLayout(pick.compiled, root, { storeLine }).asm.find(a => a.line === storeLine)?.text).toMatch(/^STR /);
  expect(linkedView(reduceCompiler(pick, { type: 'resetMachine' })).sourceLines).toEqual([]);
});

it('R08 seeking a cell respects walk order, seeking a line wraps and pauses playback', () => {
  for (const order of ['row', 'col']) {
    let s = reduceR08(createR08State({ order, config: 3 }), { type: 'play', on: true });
    s = reduceR08(s, { type: 'locate', word: 34 });
    expect(s.playing).toBe(false);
    expect(s.cursor).toBe(order === 'row' ? 35 : 21);
    const { events } = r08Cache(s.order, s.config);
    expect(events[s.cursor - 1].access.addr).toBe(0x622);
    s = reduceR08(s, { type: 'line', index: 1 });
    expect(s.cursor).toBe(order === 'row' ? 41 : 22);
    s = reduceR08(reduceR08(s, { type: 'cursor', n: 64 }), { type: 'line', index: 1 });
    expect(s.cursor).toBe(order === 'row' ? 9 : 2);
  }
});
