import type { Circuit } from '../engine/contracts.ts';

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** Finds an empty spot near `centre` in the editor. */
export function freeSpot(circuit: Circuit, centre: Point): Point {
  const taken = (x: number, y: number) => circuit.nodes.some((n) => Math.abs(n.position.x - x) < 150 && Math.abs(n.position.y - y) < 90);
  for (let r = 0; r < 12; r += 1) {
    for (let k = 0; k <= r * 4; k += 1) {
      const angle = (k / Math.max(1, r * 4)) * Math.PI * 2;
      const x = Math.round(centre.x + Math.cos(angle) * r * 120);
      const y = Math.round(centre.y + Math.sin(angle) * r * 80);
      if (!taken(x, y)) return { x, y };
    }
  }
  return centre;
}

/** Where a part let go at depth `z` and width `x` of the wired board belongs in the editor. */
export function editorSpot(circuit: Circuit, rows: readonly { readonly z: number; readonly x: number }[], board: { readonly width: number; readonly depth: number }, x: number, z: number): Point {
  const parts = circuit.nodes.filter((n) => n.type !== 'INPUT' && n.type !== 'OUTPUT');
  const ends = (type: string, fallback: number) => {
    const xs = circuit.nodes.filter((n) => n.type === type).map((n) => n.position.x);
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : fallback;
  };
  const stops = [{ z: board.depth / 2, x: ends('INPUT', 60) }, ...rows, { z: -board.depth / 2, x: ends('OUTPUT', 700) }];
  // dropped onto an existing row it joins that row; between two rows it opens a new one
  const row = rows.find((r) => Math.abs(r.z - z) < 0.6);
  let ex = row?.x ?? stops[0].x;
  if (!row) {
    for (let i = 1; i < stops.length; i += 1) {
      if (z < stops[i].z && i < stops.length - 1) continue;
      const [a, b] = [stops[i - 1], stops[i]];
      ex = a.x + ((b.x - a.x) * (a.z - z)) / Math.max(0.01, a.z - b.z);
      break;
    }
  }
  const ys = parts.map((n) => n.position.y);
  const [lo, hi] = ys.length ? [Math.min(...ys), Math.max(...ys)] : [160, 160];
  const mid = (lo + hi) / 2;
  const ey = mid + (hi - lo > 200 ? (x / (board.width - 3)) * (hi - lo) : x * 62);
  const base = { x: Math.round(ex), y: Math.round(ey) };
  // keep the depth the hand chose, look for room sideways
  for (let k = 0; k < 24; k += 1) {
    const y = base.y + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 46;
    if (!circuit.nodes.some((n) => Math.abs(n.position.x - base.x) < 130 && Math.abs(n.position.y - y) < 84)) return { x: base.x, y };
  }
  return freeSpot(circuit, base);
}
