import type { Circuit, ComponentLibrary } from './contracts.ts';
import { estimateNodeSize } from './nodeSize.ts';
import { getPorts } from './ports.ts';

export interface Point {
  readonly x: number;
  readonly y: number;
}

export const COL_GAP = 230;
export const ROW_GAP = 34;
const ORIGIN_X = 60;
const ORIGIN_Y = 40;

/** Feedback inputs that do not define the left-to-right order (clocked state). */
function isFeedback(type: string, port: string): boolean {
  return (type === 'DFF' && port === 'd') || (type === 'RAM' && (port === 'd' || port === 'we'));
}

/**
 * Synchronous left-to-right layered layout: inputs in the first column, outputs in the last,
 * every other part one column right of its deepest driver; rows ordered by driver barycentre.
 * Deterministic and cheap, so auto-solve scripts and the "tidy up" button agree exactly.
 */
export function layeredLayout(circuit: Circuit, library: ComponentLibrary): Record<string, Point> {
  const nodes = circuit.nodes;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const col = new Map<string, number>();
  for (const n of nodes) col.set(n.id, n.type === 'INPUT' ? 0 : -1);

  const edges = circuit.wires.filter((w) => {
    const t = byId.get(w.target);
    return t && byId.has(w.source) && !isFeedback(t.type, w.targetHandle);
  });

  // Registers hidden inside chips still close loops, so break every cycle at its back edge
  // (DFS from the inputs, in node order) and take the longest path over what is left.
  const out = new Map<string, typeof edges>();
  for (const w of edges) out.set(w.source, [...(out.get(w.source) ?? []), w]);
  const mark = new Map<string, 1 | 2>();
  const back = new Set<string>();
  const finished: string[] = [];
  const visit = (id: string) => {
    mark.set(id, 1);
    for (const w of out.get(id) ?? []) {
      const m = mark.get(w.target);
      if (m === 1) back.add(w.id);
      else if (!m) visit(w.target);
    }
    mark.set(id, 2);
    finished.push(id);
  };
  for (const n of [...nodes].sort((a, b) => Number(b.type === 'INPUT') - Number(a.type === 'INPUT'))) if (!mark.has(n.id)) visit(n.id);
  for (const id of finished.reverse()) {
    const base = Math.max(0, col.get(id)!);
    for (const w of out.get(id) ?? []) {
      if (back.has(w.id) || byId.get(w.target)!.type === 'INPUT') continue;
      if (col.get(w.target)! < base + 1) col.set(w.target, base + 1);
    }
  }
  // Undriven parts (constants, registers) sit just left of their first consumer.
  for (const n of nodes) {
    if (col.get(n.id)! >= 0 || n.type === 'OUTPUT') continue;
    const consumers = circuit.wires.filter((w) => w.source === n.id).map((w) => col.get(w.target)!).filter((c) => c > 0);
    col.set(n.id, consumers.length ? Math.max(1, Math.min(...consumers) - 1) : 1);
  }
  let last = 0;
  for (const n of nodes) if (n.type !== 'OUTPUT') last = Math.max(last, col.get(n.id)!);
  for (const n of nodes) if (n.type === 'OUTPUT') col.set(n.id, last + 1);

  const height = (id: string) => {
    const n = byId.get(id)!;
    try {
      return estimateNodeSize(n.type, getPorts(n, library)).height;
    } catch {
      return 120;
    }
  };

  const placed: Record<string, Point> = {};
  const centre = new Map<string, number>();
  const columns = new Map<number, string[]>();
  for (const n of nodes) {
    const c = col.get(n.id)!;
    columns.set(c, [...(columns.get(c) ?? []), n.id]);
  }
  for (const c of [...columns.keys()].sort((a, b) => a - b)) {
    const ids = columns.get(c)!;
    const key = (id: string) => {
      const n = byId.get(id)!;
      if (n.type === 'INPUT') return nodes.indexOf(n);
      const srcs = circuit.wires.filter((w) => w.target === id && centre.has(w.source)).map((w) => centre.get(w.source)!);
      return srcs.length ? srcs.reduce((a, b) => a + b, 0) / srcs.length : Number.MAX_SAFE_INTEGER / 2 + nodes.indexOf(n);
    };
    const keys = new Map(ids.map((id) => [id, key(id)]));
    const ordered = byId.get(ids[0])!.type === 'INPUT' ? ids : [...ids].sort((a, b) => keys.get(a)! - keys.get(b)!);
    let y = ORIGIN_Y;
    for (const id of ordered) {
      const h = height(id);
      placed[id] = { x: ORIGIN_X + c * COL_GAP, y };
      centre.set(id, y + h / 2);
      y += h + ROW_GAP;
    }
  }
  return placed;
}
