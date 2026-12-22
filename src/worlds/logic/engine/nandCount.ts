import type { CircuitGraph, ComponentLibrary, GateType, NodeType } from './contracts.ts';
import { flattenGraph } from './netlist.ts';

/** NAND gates needed to build one bit of each gate, the way this world's first lessons build them. */
const NANDS: Partial<Record<NodeType, number>> = { NAND: 1, NOT: 1, AND: 2, OR: 3, XOR: 4, XNOR: 5 } satisfies Partial<Record<GateType, number>>;

/**
 * NAND gates inside a circuit once every chip is opened up. With `output`, only the gates that
 * feed that OUTPUT pin are counted. Wiring parts (split, join, constants) cost nothing.
 */
export function nandCount(graph: CircuitGraph, library: ComponentLibrary, output?: string): number {
  const { nodes, wires } = flattenGraph(graph, library);
  let counted = new Set(nodes.map((n) => n.id));
  if (output !== undefined) {
    counted = new Set();
    const from = new Map<string, string[]>();
    for (const w of wires) from.set(w.to.id, [...(from.get(w.to.id) ?? []), w.from.id]);
    const open = nodes.filter((n) => n.root && n.node.id === output).map((n) => n.id);
    while (open.length) {
      const id = open.pop()!;
      if (counted.has(id)) continue;
      counted.add(id);
      open.push(...(from.get(id) ?? []));
    }
  }
  return nodes.reduce((sum, n) => sum + (counted.has(n.id) ? (NANDS[n.node.type] ?? 0) * (n.node.bits ?? 1) : 0), 0);
}
