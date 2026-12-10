/**
 * Radial "chandelier" layout for search trees: the root hangs at the top, depth d sits on a ring
 * of radius d·ringGap at height −d·levelGap, and every subtree owns an angular slice
 * proportional to its number of leaves. BFS fills the rings evenly (a full cone); DFS draws a
 * single long arm spiralling down.
 */

export interface TreeNodeLike {
  readonly id: number;
  readonly parent: number | null;
  readonly children: readonly number[];
}

export type Vec3 = [number, number, number];

export interface RadialOptions {
  readonly ringGap: number;
  readonly levelGap: number;
  /** Angle span in radians (2π for a full circle). */
  readonly span: number;
  /** Angle where the span starts. */
  readonly start: number;
  readonly top: number;
}

export function radialLayout(nodes: readonly TreeNodeLike[], include: (id: number) => boolean, opts: RadialOptions): Map<number, Vec3> {
  const out = new Map<number, Vec3>();
  if (nodes.length === 0 || !include(0)) return out;
  const kids = (id: number) => nodes[id].children.filter(include);
  const leaves = new Map<number, number>();
  const count = (id: number): number => {
    const ks = kids(id);
    const n = ks.length === 0 ? 1 : ks.reduce((s, k) => s + count(k), 0);
    leaves.set(id, n);
    return n;
  };
  count(0);
  const place = (id: number, depth: number, a0: number, a1: number) => {
    const mid = (a0 + a1) / 2;
    const r = depth * opts.ringGap;
    out.set(id, [Math.cos(mid) * r, opts.top - depth * opts.levelGap, Math.sin(mid) * r]);
    let a = a0;
    const total = leaves.get(id) as number;
    for (const k of kids(id)) {
      const w = ((a1 - a0) * (leaves.get(k) as number)) / total;
      place(k, depth + 1, a, a + w);
      a += w;
    }
  };
  place(0, 0, opts.start, opts.start + opts.span);
  return out;
}
