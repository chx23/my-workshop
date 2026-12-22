import { describe, expect, it } from 'vitest';
import { getCompilerLevel } from '../../src/worlds/compiler/levels/compilerLevels.ts';
import { createCompilerState, inputsFor } from '../../src/worlds/compiler/levels/compilerRuntime.ts';
import { nodeValues, replay } from '../../src/worlds/compiler/levels/execution.ts';
import { buildPipelineLayout, focusRootFor, nodeAppearAt } from '../../src/worlds/compiler/scenes/pipelineLayout.ts';

function c01() {
  const state = createCompilerState('C01', { source: getCompilerLevel('C01').referenceSource });
  const line = state.source.split('\n').findIndex((l) => l.includes('int r2')) + 1;
  return { state, layout: buildPipelineLayout(state.compiled, focusRootFor(state.compiled, state.source, null, line)) };
}

describe('compiler production line timing', () => {
  it('grows the tree leaves first, and every block hangs below its parent, every leaf over its own word', () => {
    const { layout } = c01();
    expect(nodeAppearAt(layout.maxDepth, layout.maxDepth)).toBeLessThan(nodeAppearAt(layout.maxDepth, 0));
    for (const n of layout.nodes.slice(1)) {
      const parent = layout.nodes.find((p) => p.node.nodeId === n.parentId)!;
      expect(parent.position[1]).toBeGreaterThan(n.position[1]);
      expect(nodeAppearAt(layout.maxDepth, n.depth)).toBeLessThan(nodeAppearAt(layout.maxDepth, parent.depth));
    }
    // every leaf is fed from a word on the desk below it, and no two leaves share one
    const leaves = layout.nodes.filter((n) => n.node.kind === 'IdentExpr' || n.node.kind === 'IntLiteral');
    const words = leaves.map((n) => layout.tokens.find((t) => t.token.span.start === n.node.span.start)!);
    expect(words.every(Boolean)).toBe(true);
    expect(new Set(words).size).toBe(leaves.length);
    words.forEach((w, i) => expect(w.position[1]).toBeLessThan(leaves[i].position[1]));
    for (let i = 1; i < leaves.length; i += 1) expect(leaves[i].position[0]).toBeGreaterThan(leaves[i - 1].position[0]);
  });

  it('values climb the tree in the order the CPU produced them, and the root holds what is printed', () => {
    const { state, layout } = c01();
    const inputs = inputsFor(getCompilerLevel('C01'), 0);
    const values = nodeValues(state.compiled, inputs);
    for (const n of layout.nodes) {
      const mine = values.get(n.node.nodeId)!;
      expect(mine).toBeDefined();
      if (!n.parentId) continue;
      // a parent only holds its value after every child has
      expect(values.get(n.parentId)!.at).toBeGreaterThan(mine.at);
    }
    const root = layout.nodes[0].node;
    const init = layout.nodes.find((n) => n.parentId === root.nodeId)!;
    const printed = replay(state.compiled, inputs, () => undefined)!.outNum;
    expect(values.get(init.node.nodeId)!.value).toBe(printed[1]);
  });
});
