/*
 * Pure geometry + timing helpers for the 3D chip board (no three.js, so they unit-test in node).
 *  - traces: every wire becomes a flat, slightly raised metal strip; all strips are merged into
 *    one buffer so the whole board's wiring is a single draw call.
 *  - pins: one short metal lead per port, from under the package body down to the trace.
 *  - power schedule: when a level is passed, power spreads from the inputs along the wires; each
 *    chip lights when the first pulse reaches it.
 */

export type P3 = readonly [number, number, number];

export interface TraceSpec {
  /** Polyline on the board (y is ignored; traces sit on the board surface). */
  readonly points: readonly P3[];
  readonly width: number;
  /** Seconds after the pass when the power pulse leaves this trace's source. */
  readonly start: number;
}

export interface TraceBuffers {
  readonly position: Float32Array;
  readonly normal: Float32Array;
  /** Distance along the wire from its source end (drives the travelling pulse). */
  readonly dist: Float32Array;
  readonly start: Float32Array;
  readonly index: Uint32Array;
  /** Vertex range of each trace, for per-wire attributes such as the signal state. */
  readonly ranges: readonly { readonly first: number; readonly count: number }[];
}

/** Total length of a polyline in the board plane. */
export function polylineLength(points: readonly P3[]): number {
  let len = 0;
  for (let i = 1; i < points.length; i += 1) len += Math.hypot(points[i][0] - points[i - 1][0], points[i][2] - points[i - 1][2]);
  return len;
}

const VERTS_PER_SEGMENT = 20;
const INDICES_PER_SEGMENT = 30;

/**
 * Builds the merged trace mesh: each segment is a flat box (top, two sides, two end caps; the
 * bottom lies on the board and is skipped). Segments are stretched by half a width at both ends
 * so corners close. Trace `i` sits a hair above trace `i - 1` so overlapping strips never z-fight.
 */
export function buildTraces(specs: readonly TraceSpec[], base: number, thickness: number): TraceBuffers {
  let segments = 0;
  for (const s of specs) segments += Math.max(0, s.points.length - 1);
  const position = new Float32Array(segments * VERTS_PER_SEGMENT * 3);
  const normal = new Float32Array(segments * VERTS_PER_SEGMENT * 3);
  const dist = new Float32Array(segments * VERTS_PER_SEGMENT);
  const start = new Float32Array(segments * VERTS_PER_SEGMENT);
  const index = new Uint32Array(segments * INDICES_PER_SEGMENT);
  const ranges: { first: number; count: number }[] = [];
  let v = 0;
  let k = 0;

  const vertex = (x: number, y: number, z: number, n: P3, d: number, t0: number) => {
    position[v * 3] = x;
    position[v * 3 + 1] = y;
    position[v * 3 + 2] = z;
    normal[v * 3] = n[0];
    normal[v * 3 + 1] = n[1];
    normal[v * 3 + 2] = n[2];
    dist[v] = d;
    start[v] = t0;
    v += 1;
    return v - 1;
  };
  /** Adds a quad facing `n` (winding chosen from the corner order so it is always front-facing). */
  const quad = (a: number, b: number, c: number, d: number, n: P3) => {
    const ax = position[a * 3], ay = position[a * 3 + 1], az = position[a * 3 + 2];
    const ux = position[b * 3] - ax, uy = position[b * 3 + 1] - ay, uz = position[b * 3 + 2] - az;
    const wx = position[c * 3] - ax, wy = position[c * 3 + 1] - ay, wz = position[c * 3 + 2] - az;
    const cx = uy * wz - uz * wy, cy = uz * wx - ux * wz, cz = ux * wy - uy * wx;
    const flip = cx * n[0] + cy * n[1] + cz * n[2] < 0;
    const tri = flip ? [a, c, b, b, c, d] : [a, b, c, c, b, d];
    for (const i of tri) index[k++] = i;
  };

  specs.forEach((spec, wi) => {
    const first = v;
    const top = base + thickness + (wi % 9) * 0.0016;
    const half = spec.width / 2;
    let along = 0;
    for (let i = 1; i < spec.points.length; i += 1) {
      const p = spec.points[i - 1];
      const q = spec.points[i];
      const len = Math.hypot(q[0] - p[0], q[2] - p[2]);
      if (len < 1e-6) continue;
      const dx = (q[0] - p[0]) / len;
      const dz = (q[2] - p[2]) / len;
      // side direction (perpendicular in the board plane)
      const sx = -dz;
      const sz = dx;
      const ax = p[0] - dx * half, az = p[2] - dz * half;
      const bx = q[0] + dx * half, bz = q[2] + dz * half;
      const d0 = Math.max(0, along - half);
      const d1 = along + len + half;
      const t0 = spec.start;
      const up: P3 = [0, 1, 0];
      const left: P3 = [sx, 0, sz];
      const right: P3 = [-sx, 0, -sz];
      const back: P3 = [-dx, 0, -dz];
      const fwd: P3 = [dx, 0, dz];
      // top
      quad(
        vertex(ax + sx * half, top, az + sz * half, up, d0, t0),
        vertex(ax - sx * half, top, az - sz * half, up, d0, t0),
        vertex(bx + sx * half, top, bz + sz * half, up, d1, t0),
        vertex(bx - sx * half, top, bz - sz * half, up, d1, t0),
        up
      );
      // sides
      quad(
        vertex(ax + sx * half, top, az + sz * half, left, d0, t0),
        vertex(bx + sx * half, top, bz + sz * half, left, d1, t0),
        vertex(ax + sx * half, base, az + sz * half, left, d0, t0),
        vertex(bx + sx * half, base, bz + sz * half, left, d1, t0),
        left
      );
      quad(
        vertex(ax - sx * half, top, az - sz * half, right, d0, t0),
        vertex(bx - sx * half, top, bz - sz * half, right, d1, t0),
        vertex(ax - sx * half, base, az - sz * half, right, d0, t0),
        vertex(bx - sx * half, base, bz - sz * half, right, d1, t0),
        right
      );
      // end caps
      quad(
        vertex(ax + sx * half, top, az + sz * half, back, d0, t0),
        vertex(ax - sx * half, top, az - sz * half, back, d0, t0),
        vertex(ax + sx * half, base, az + sz * half, back, d0, t0),
        vertex(ax - sx * half, base, az - sz * half, back, d0, t0),
        back
      );
      quad(
        vertex(bx + sx * half, top, bz + sz * half, fwd, d1, t0),
        vertex(bx - sx * half, top, bz - sz * half, fwd, d1, t0),
        vertex(bx + sx * half, base, bz + sz * half, fwd, d1, t0),
        vertex(bx - sx * half, base, bz - sz * half, fwd, d1, t0),
        fwd
      );
      along += len;
    }
    ranges.push({ first, count: v - first });
  });

  return {
    position: position.subarray(0, v * 3),
    normal: normal.subarray(0, v * 3),
    dist: dist.subarray(0, v),
    start: start.subarray(0, v),
    index: index.subarray(0, k),
    ranges,
  };
}

/** Writes one value per trace into a per-vertex attribute array. */
export function fillPerTrace(target: Float32Array, ranges: TraceBuffers['ranges'], values: readonly number[]): void {
  ranges.forEach((r, i) => target.fill(values[i] ?? 0, r.first, r.first + r.count));
}

export interface PowerEdge {
  readonly source: string;
  readonly target: string;
  /** Seconds the pulse needs to run along the wire. */
  readonly travel: number;
}

/**
 * When each node powers up after a pass: sources light at 0; a node lights `pause` seconds after
 * the first pulse arrives on any of its wires (shortest path, so feedback loops are fine). Nodes
 * that no pulse reaches light last, together.
 */
export function powerSchedule(ids: readonly string[], sources: readonly string[], edges: readonly PowerEdge[], pause: number): Map<string, number> {
  const time = new Map<string, number>();
  const out = new Map<string, PowerEdge[]>();
  for (const e of edges) out.set(e.source, [...(out.get(e.source) ?? []), e]);
  const open = new Set<string>();
  for (const s of sources) {
    if (!ids.includes(s)) continue;
    time.set(s, 0);
    open.add(s);
  }
  // Dijkstra over a small graph (tens of nodes): linear scan for the next closest node.
  const done = new Set<string>();
  while (open.size > 0) {
    let best: string | null = null;
    for (const id of open) if (best === null || (time.get(id) ?? Infinity) < (time.get(best) ?? Infinity)) best = id;
    if (best === null) break;
    open.delete(best);
    done.add(best);
    const t = time.get(best) ?? 0;
    for (const e of out.get(best) ?? []) {
      if (done.has(e.target)) continue;
      const arrive = t + e.travel + pause;
      if (arrive < (time.get(e.target) ?? Infinity)) {
        time.set(e.target, arrive);
        open.add(e.target);
      }
    }
  }
  const last = Math.max(0, ...time.values());
  for (const id of ids) if (!time.has(id)) time.set(id, last + pause);
  return time;
}

export interface PinSpec {
  readonly from: P3;
  readonly to: P3;
}

/**
 * Leads for one package: each starts under the body edge at `lift` height and bends down to the
 * port point on the board, so the trace meets it end to end.
 */
export function pinLeads(centre: P3, depth: number, inputs: readonly P3[], outputs: readonly P3[], lift: number, inset = 0.06): PinSpec[] {
  const near = centre[2] - depth / 2;
  const far = centre[2] + depth / 2;
  return [
    ...inputs.map((p): PinSpec => ({ from: [p[0], lift, near + inset], to: [p[0], p[1], Math.min(p[2], near - 0.04)] })),
    ...outputs.map((p): PinSpec => ({ from: [p[0], lift, far - inset], to: [p[0], p[1], Math.max(p[2], far + 0.04)] })),
  ];
}
