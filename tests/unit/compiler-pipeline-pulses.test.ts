import { describe, expect, it } from 'vitest';
import { getCompilerLevel } from '../../src/worlds/compiler/levels/compilerLevels.ts';
import { createCompilerState } from '../../src/worlds/compiler/levels/compilerRuntime.ts';
import { CPU_POS, buildPipelineLayout, focusRootFor } from '../../src/worlds/compiler/scenes/pipelineLayout.ts';
import { growthPulses, nodeAppearAt, passPulses } from '../../src/worlds/compiler/scenes/pipelinePulses.ts';

function c01Layout() {
  const s = createCompilerState('C01', { source: getCompilerLevel('C01').referenceSource });
  const line = s.source.split('\n').findIndex((l) => l.includes('int r2')) + 1;
  return buildPipelineLayout(s.compiled, focusRootFor(s.compiled, s.source, null, line));
}

describe('compiler stage light pulses', () => {
  it('grows the tree leaves first, with one pulse down every edge as its parent appears', () => {
    const layout = c01Layout();
    expect(nodeAppearAt(layout.maxDepth, layout.maxDepth)).toBeLessThan(nodeAppearAt(layout.maxDepth, 0));
    const pulses = growthPulses(layout);
    const edges = pulses.filter((p) => p.kind === 'edge');
    expect(edges).toHaveLength(layout.nodes.length - 1);
    for (const n of layout.nodes.slice(1)) {
      const parent = layout.nodes.find((p) => p.node.nodeId === n.parentId)!;
      const e = edges.find((p) => p.to === n.position)!;
      // runs downward from the parent, starting once the parent has appeared
      expect(e.from).toBe(parent.position);
      expect(e.start).toBeGreaterThanOrEqual(nodeAppearAt(layout.maxDepth, parent.depth));
    }
    // every leaf is fed from a wafer on the belt below it
    const leaves = layout.nodes.filter((n) => n.node.kind === 'IdentExpr' || n.node.kind === 'IntLiteral');
    const leafPulses = pulses.filter((p) => p.kind === 'leaf');
    expect(leafPulses).toHaveLength(leaves.length);
    for (const p of leafPulses) expect(p.from[1]).toBeLessThan(p.to[1]);
  });

  it('pass show climbs the tree in evaluation order, then pours the value into the CPU', () => {
    const layout = c01Layout();
    const plan = passPulses(layout);
    const root = layout.nodes[0];
    const deepest = layout.nodes.find((n) => n.depth === layout.maxDepth)!;
    expect(plan.litAt.get(deepest.node.nodeId)).toBe(0);
    for (const n of layout.nodes) {
      if (!n.parentId) continue;
      // a parent only holds its value after every child has
      expect(plan.litAt.get(n.parentId)!).toBeGreaterThan(plan.litAt.get(n.node.nodeId)!);
    }
    const code = plan.pulses.filter((p) => p.kind === 'code');
    expect(code[0].from).toBe(root.position);
    expect(code[0].start).toBeGreaterThanOrEqual(plan.litAt.get(root.node.nodeId)!);
    const last = code[code.length - 1];
    expect(last.to[0]).toBeCloseTo(CPU_POS[0]);
    expect(plan.arrive).toBeCloseTo(last.start + last.duration);
  });
});
