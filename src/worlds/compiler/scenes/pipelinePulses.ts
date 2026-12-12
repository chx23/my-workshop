import { ASM_STEP, ASM_W, ASM_X, ASM_Z, CPU_POS, type PipelineLayout, type V3 } from './pipelineLayout.ts';

/**
 * Pure timing for the light pulses on the compiler stage (seconds after the trigger):
 *  - growth: as each parent node appears its new edges light up, a pulse running down each edge to
 *    a child; every leaf also gets a pulse up from the wafer it was parsed from.
 *  - pass show: evaluation order, leaves first: pulses climb every edge child → parent, then the
 *    finished value runs from the root into the assembly column and down into the CPU.
 */

export type PulseKind = 'edge' | 'leaf' | 'code';

export interface PulseSeg {
  readonly from: V3;
  readonly to: V3;
  /** Seconds after the trigger. */
  readonly start: number;
  readonly duration: number;
  readonly kind: PulseKind;
}

/** When the node at `depth` pops in during a compile replay (leaves first, root last). */
export function nodeAppearAt(maxDepth: number, depth: number): number {
  return 1.0 + (maxDepth - depth) * (1.1 / Math.max(1, maxDepth));
}

const LEAF_KINDS = new Set(['IdentExpr', 'IntLiteral']);

export function growthPulses(layout: PipelineLayout): PulseSeg[] {
  const posOf = new Map(layout.nodes.map((n) => [n.node.nodeId, n] as const));
  const tokenAt = new Map(layout.tokens.map((tk) => [tk.token.span.start, tk.position] as const));
  const out: PulseSeg[] = [];
  for (const n of layout.nodes) {
    if (LEAF_KINDS.has(n.node.kind)) {
      const tp = tokenAt.get(n.node.span.start);
      if (tp) out.push({ from: [tp[0], tp[1] + 0.3, tp[2]], to: n.position, start: Math.max(0, nodeAppearAt(layout.maxDepth, n.depth) - 0.3), duration: 0.32, kind: 'leaf' });
    }
    if (!n.parentId) continue;
    const parent = posOf.get(n.parentId);
    if (!parent) continue;
    out.push({ from: parent.position, to: n.position, start: nodeAppearAt(layout.maxDepth, parent.depth) + 0.05, duration: 0.4, kind: 'edge' });
  }
  return out;
}

export interface PassPlan {
  readonly pulses: PulseSeg[];
  /** Seconds after the trigger when the value reaches the CPU. */
  readonly arrive: number;
  /** Seconds after the trigger when each tree node holds its value (leaves at once, parents when their children's pulses land). */
  readonly litAt: ReadonlyMap<string, number>;
}

export function passPulses(layout: PipelineLayout): PassPlan {
  const posOf = new Map(layout.nodes.map((n) => [n.node.nodeId, n] as const));
  const step = 0.34;
  const travel = 0.36;
  const out: PulseSeg[] = [];
  const hasKids = new Set(layout.nodes.map((n) => n.parentId));
  const litAt = new Map<string, number>();
  for (const n of layout.nodes) {
    litAt.set(n.node.nodeId, hasKids.has(n.node.nodeId) ? (layout.maxDepth - n.depth - 1) * step + travel : (layout.maxDepth - n.depth) * step);
    if (!n.parentId) continue;
    const parent = posOf.get(n.parentId);
    if (!parent) continue;
    out.push({ from: n.position, to: parent.position, start: (layout.maxDepth - n.depth) * step, duration: travel, kind: 'edge' });
  }
  let t = layout.maxDepth * step + 0.1;
  const root = layout.nodes[0];
  if (root && layout.asm.length > 0) {
    const top = layout.asm[0].position;
    const bottom = layout.asm[layout.asm.length - 1].position[1] - (layout.asmHidden > 0 ? ASM_STEP : 0);
    const entry: V3 = [ASM_X - ASM_W / 2 - 0.05, top[1] + 0.05, ASM_Z];
    out.push({ from: root.position, to: entry, start: t, duration: 0.5, kind: 'code' });
    t += 0.5;
    out.push({ from: entry, to: [ASM_X, bottom - 0.2, ASM_Z + 0.2], start: t, duration: 0.5, kind: 'code' });
    t += 0.5;
    out.push({ from: [ASM_X, bottom - 0.2, ASM_Z + 0.2], to: [CPU_POS[0], CPU_POS[1] + 0.3, CPU_POS[2] + 0.2], start: t, duration: 0.3, kind: 'code' });
    t += 0.3;
  }
  return { pulses: out, arrive: t, litAt };
}
