/**
 * A tree trained flat on a half wheel, like a fruit tree on a trellis. The root sits at the hub,
 * depth d on the d-th arc, and every subtree owns a slice of the fan.
 */
export interface FanNode {
  readonly parent: number | null;
  readonly depth: number;
}

/**
 * Where each node stands in the fan: 0 is the left end of the arc, 1 the right end. A subtree's
 * slice grows with its weight; by default that is its number of leaves, so nothing overlaps.
 */
export function fanAngles(nodes: readonly FanNode[], weigh?: (id: number) => number): number[] {
  const kids: number[][] = nodes.map(() => []);
  // re-parented nodes may come before their parent, so depth decides the order, not the index
  const order = nodes.map((_, i) => i).sort((a, b) => nodes[a].depth - nodes[b].depth || a - b);
  for (const i of order) {
    const p = nodes[i].parent;
    if (p !== null) kids[p].push(i);
  }
  const weight = nodes.map(() => 0);
  for (let k = order.length - 1; k >= 0; k -= 1) {
    const i = order[k];
    weight[i] = weigh ? weigh(i) : kids[i].length ? kids[i].reduce((s, c) => s + weight[c], 0) : 1;
  }
  const out = nodes.map(() => 0.5);
  const slice: [number, number][] = nodes.map(() => [0, 1]);
  for (const i of order) {
    const [a, b] = slice[i];
    out[i] = (a + b) / 2;
    const total = kids[i].reduce((s, c) => s + weight[c], 0) || 1;
    let at = a;
    for (const c of kids[i]) {
      const w = ((b - a) * weight[c]) / total;
      slice[c] = [at, at + w];
      at += w;
    }
  }
  return out;
}

/**
 * Places a second search over the same states on the first one's fan: a state both have seen stands
 * at the same angle, so the narrow tree is visibly a part of the wide one.
 */
export function anglesOnMap(nodes: readonly (FanNode & { readonly key: string })[], map: ReadonlyMap<string, number>): number[] {
  const out: number[] = nodes.map(() => 0.5);
  const order = nodes.map((_, i) => i).sort((a, b) => nodes[a].depth - nodes[b].depth || a - b);
  const strays = new Map<number, number>();
  for (const i of order) {
    const known = map.get(nodes[i].key);
    const p = nodes[i].parent ?? 0;
    // the other tree may have reached it from the far side; then it stays with its own parent
    if (known !== undefined && (nodes[i].depth < 3 || Math.abs(known - out[p]) < 0.14)) {
      out[i] = known;
      continue;
    }
    const k = strays.get(p) ?? 0;
    strays.set(p, k + 1);
    const side = (k % 2 ? -1 : 1) * Math.ceil((k + 1) / 2);
    out[i] = Math.min(1, Math.max(0, out[p] + (side * 0.012 * 6) / Math.max(6, nodes[i].depth)));
  }
  return out;
}

export const FAN = { from: 0.05 * Math.PI, to: 0.95 * Math.PI } as const;

/** A point of the fan in the plane of the wheel, hub at the origin. */
export function fanPoint(angle01: number, radius: number): readonly [number, number] {
  const a = Math.PI - (FAN.from + (FAN.to - FAN.from) * angle01);
  return [Math.cos(a) * radius, Math.sin(a) * radius];
}

/** Closest pair on one arc decides how large the nodes may be drawn. */
export function nodeSize(nodes: readonly FanNode[], angles: readonly number[], ring: (depth: number) => number, max: number, min = 0.05): number {
  const last = new Map<number, number>();
  let gap = Infinity;
  const order = nodes.map((_, i) => i).sort((a, b) => angles[a] - angles[b]);
  const span = FAN.to - FAN.from;
  let deepest = 1;
  for (const i of order) {
    const d = nodes[i].depth;
    if (d === 0) continue;
    deepest = Math.max(deepest, d);
    const before = last.get(d);
    if (before !== undefined) gap = Math.min(gap, (angles[i] - before) * span * ring(d));
    last.set(d, angles[i]);
  }
  return Math.min(max, Math.max(min, Math.min(gap * 0.86, (ring(2) - ring(1)) * 0.86)));
}
