import type { WorldId } from '../contracts.ts';
import { rng } from '../three/textures.ts';

/**
 * Point clouds the home-page electron swarm morphs between: one emblem per world, plus a free
 * flock and a single seed point (the first bit, before the swarm bursts open). Every cloud has
 * exactly `n` points, ~10 units wide, centred on the origin in the XY plane (the swarm group
 * turns it to face the camera). Deterministic for a given (shape, n).
 */
export type ShapeId = WorldId | 'cloud' | 'seed';

type P3 = [number, number, number];
type Sampler = (r: () => number) => P3;
interface Part {
  readonly w: number;
  readonly s: Sampler;
}

const jit = (r: () => number, a: number) => (r() * 2 - 1) * a;

function boxVolume(c: P3, size: P3): Sampler {
  return (r) => [c[0] + jit(r, size[0] / 2), c[1] + jit(r, size[1] / 2), c[2] + jit(r, size[2] / 2)];
}

/** Points on the 12 edges of a box (a wireframe cube). */
function boxEdges(c: P3, size: P3, thick = 0.05): Sampler {
  return (r) => {
    const e = Math.floor(r() * 12);
    const axis = Math.floor(e / 4);
    const s1 = e & 1 ? 1 : -1;
    const s2 = e & 2 ? 1 : -1;
    const t = r() * 2 - 1;
    const p: P3 = [0, 0, 0];
    p[axis] = t * (size[axis] / 2);
    const o1 = (axis + 1) % 3;
    const o2 = (axis + 2) % 3;
    p[o1] = (s1 * size[o1]) / 2;
    p[o2] = (s2 * size[o2]) / 2;
    return [c[0] + p[0] + jit(r, thick), c[1] + p[1] + jit(r, thick), c[2] + p[2] + jit(r, thick)];
  };
}

function boxSurface(c: P3, size: P3): Sampler {
  const areas = [size[1] * size[2], size[0] * size[2], size[0] * size[1]];
  const total = areas[0] + areas[1] + areas[2];
  return (r) => {
    const pick = r() * total;
    const axis = pick < areas[0] ? 0 : pick < areas[0] + areas[1] ? 1 : 2;
    const p: P3 = [jit(r, size[0] / 2), jit(r, size[1] / 2), jit(r, size[2] / 2)];
    p[axis] = ((r() < 0.5 ? -1 : 1) * size[axis]) / 2;
    return [c[0] + p[0], c[1] + p[1], c[2] + p[2]];
  };
}

function sphereShell(c: P3, rad: number, thick = 0.06): Sampler {
  return (r) => {
    const u = r() * 2 - 1;
    const th = r() * Math.PI * 2;
    const s = Math.sqrt(1 - u * u);
    const k = rad + jit(r, thick);
    return [c[0] + k * s * Math.cos(th), c[1] + k * u, c[2] + k * s * Math.sin(th)];
  };
}

function segment(a: P3, b: P3, thick = 0.05): Sampler {
  return (r) => {
    const t = r();
    return [a[0] + (b[0] - a[0]) * t + jit(r, thick), a[1] + (b[1] - a[1]) * t + jit(r, thick), a[2] + (b[2] - a[2]) * t + jit(r, thick)];
  };
}

/** Ring in the XY plane; `gaps` cuts it into that many arcs. */
function ring(c: P3, rad: number, thick: number, gaps = 0, phase = 0): Sampler {
  return (r) => {
    let th = r() * Math.PI * 2;
    if (gaps > 0) {
      const slot = (Math.PI * 2) / gaps;
      th = Math.floor(th / slot) * slot + (th % slot) * 0.82 + phase;
    }
    const k = rad + jit(r, thick);
    return [c[0] + Math.cos(th) * k, c[1] + Math.sin(th) * k, c[2] + jit(r, thick)];
  };
}

function inPolygon(x: number, y: number, poly: readonly [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Filled 2D polygon extruded to `depth`. */
function polygonFill(poly: readonly [number, number][], depth: number): Sampler {
  const xs = poly.map((p) => p[0]);
  const ys = poly.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return (r) => {
    for (let k = 0; k < 64; k += 1) {
      const x = x0 + r() * (x1 - x0);
      const y = y0 + r() * (y1 - y0);
      if (inPolygon(x, y, poly)) return [x, y, jit(r, depth / 2)];
    }
    return [poly[0][0], poly[0][1], 0];
  };
}

/** Outline of a 2D polygon. */
function polygonStroke(poly: readonly [number, number][], thick: number): Sampler {
  const lens = poly.map((p, i) => Math.hypot(poly[(i + 1) % poly.length][0] - p[0], poly[(i + 1) % poly.length][1] - p[1]));
  const total = lens.reduce((a, b) => a + b, 0);
  return (r) => {
    let d = r() * total;
    let i = 0;
    while (d > lens[i] && i < lens.length - 1) {
      d -= lens[i];
      i += 1;
    }
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const t = lens[i] ? d / lens[i] : 0;
    return [a[0] + (b[0] - a[0]) * t + jit(r, thick), a[1] + (b[1] - a[1]) * t + jit(r, thick), jit(r, thick * 2)];
  };
}

/* ---------------- emblems ---------------- */

function bits(): Part[] {
  const pattern = [1, 0, 1, 1, 0, 0, 1, 0];
  return pattern.map((b, i) => {
    const c: P3 = [(i - 3.5) * 1.35, 0, 0];
    return b ? { w: 1.6, s: boxVolume(c, [1, 1, 1]) } : { w: 0.7, s: boxEdges(c, [1, 1, 1]) };
  });
}

function nandGate(): Part[] {
  // body: flat back, semicircular nose, pointing right
  const body: [number, number][] = [];
  body.push([-3, -2.2], [0, -2.2]);
  for (let k = 0; k <= 24; k += 1) {
    const a = -Math.PI / 2 + (k / 24) * Math.PI;
    body.push([Math.cos(a) * 2.2, Math.sin(a) * 2.2]);
  }
  body.push([0, 2.2], [-3, 2.2]);
  return [
    { w: 3.6, s: polygonStroke(body, 0.06) },
    { w: 1, s: polygonFill(body, 0.4) },
    { w: 0.8, s: ring([2.75, 0, 0], 0.5, 0.06) },
    { w: 0.6, s: segment([-5, 1.2, 0], [-3, 1.2, 0]) },
    { w: 0.6, s: segment([-5, -1.2, 0], [-3, -1.2, 0]) },
    { w: 0.7, s: segment([3.25, 0, 0], [5, 0, 0]) },
  ];
}

function cpuPackage(): Part[] {
  const parts: Part[] = [
    { w: 3, s: boxSurface([0, 0, 0], [5.2, 5.2, 0.7]) },
    { w: 1.2, s: boxEdges([0, 0, 0.36], [2.6, 2.6, 0.02], 0.04) },
  ];
  for (let q = 0; q < 4; q += 1) parts.push({ w: 0.35, s: boxVolume([(q % 2) - 0.5, Math.floor(q / 2) - 0.5, 0.4], [0.8, 0.8, 0.08]) });
  for (let i = 0; i < 8; i += 1) {
    const t = (i - 3.5) * 0.6;
    parts.push({ w: 0.12, s: boxVolume([t, 3.1, 0], [0.22, 1, 0.12]) });
    parts.push({ w: 0.12, s: boxVolume([t, -3.1, 0], [0.22, 1, 0.12]) });
    parts.push({ w: 0.12, s: boxVolume([3.1, t, 0], [1, 0.22, 0.12]) });
    parts.push({ w: 0.12, s: boxVolume([-3.1, t, 0], [1, 0.22, 0.12]) });
  }
  return parts;
}

function syntaxTree(): Part[] {
  const nodes: P3[] = [
    [0, 3, 0],
    [-2.6, 1, 0],
    [2.6, 1, 0],
    [-3.9, -1, 0],
    [-1.3, -1, 0],
    [1.3, -1, 0],
    [3.9, -1, 0],
    [-1.9, -3, 0],
    [-0.7, -3, 0],
  ];
  const edges: [number, number][] = [
    [0, 1],
    [0, 2],
    [1, 3],
    [1, 4],
    [2, 5],
    [2, 6],
    [4, 7],
    [4, 8],
  ];
  return [
    ...nodes.map((c, i) => ({ w: i === 0 ? 1.3 : 0.9, s: sphereShell(c, i === 0 ? 0.6 : 0.45) })),
    ...edges.map(([a, b]) => ({ w: 0.45, s: segment(nodes[a], nodes[b], 0.04) })),
  ];
}

function scheduler(): Part[] {
  return [
    { w: 3, s: ring([0, 0, 0], 4.3, 0.08, 8) },
    { w: 2, s: ring([0, 0, 0], 3.0, 0.07, 5, 0.3) },
    { w: 1.2, s: ring([0, 0, 0], 1.7, 0.06, 3, 0.7) },
    { w: 0.7, s: sphereShell([0, 0, 0], 0.5) },
    ...[0, 1, 2, 3].map((k) => ({ w: 0.3, s: sphereShell([Math.cos(k * 1.57 + 0.4) * 4.3, Math.sin(k * 1.57 + 0.4) * 4.3, 0], 0.28) })),
  ];
}

function sortedBars(): Part[] {
  const n = 11;
  return Array.from({ length: n }, (_, i) => {
    const h = 0.6 + (i / (n - 1)) * 5.4;
    return { w: 0.4 + h * 0.3, s: boxVolume([(i - (n - 1) / 2) * 0.92, -3 + h / 2, 0], [0.6, h, 0.6]) };
  });
}

function neuralNet(): Part[] {
  const layers = [4, 6, 6, 3];
  const pos: P3[][] = layers.map((n, li) => Array.from({ length: n }, (_, k) => [(li - 1.5) * 3, (k - (n - 1) / 2) * 1.25, 0] as P3));
  const parts: Part[] = [];
  pos.forEach((layer) => layer.forEach((c) => parts.push({ w: 0.8, s: sphereShell(c, 0.36) })));
  for (let li = 0; li < pos.length - 1; li += 1) {
    for (const a of pos[li]) for (const b of pos[li + 1]) parts.push({ w: 0.09, s: segment(a, b, 0.02) });
  }
  return parts;
}

function turingTape(): Part[] {
  const parts: Part[] = [];
  const ones = new Set([1, 2, 4, 7, 8]);
  for (let i = 0; i < 11; i += 1) {
    const c: P3 = [(i - 5) * 1, -1, 0];
    parts.push({ w: 0.55, s: boxEdges(c, [0.9, 0.9, 0.5], 0.03) });
    if (ones.has(i)) parts.push({ w: 0.3, s: boxVolume(c, [0.3, 0.3, 0.3]) });
  }
  // read / write head: a downward prism above the middle cell
  const head: [number, number][] = [
    [-0.9, 2.2],
    [0.9, 2.2],
    [0, 0.25],
  ];
  parts.push({ w: 1.6, s: polygonFill(head, 0.8) }, { w: 0.9, s: polygonStroke(head, 0.05) });
  parts.push({ w: 0.5, s: segment([0, 2.2, 0], [0, 3.4, 0], 0.08) });
  return parts;
}

function cloud(): Part[] {
  return [
    {
      w: 1,
      s: (r) => {
        // flattened ellipsoid, denser towards the middle
        const u = r() * 2 - 1;
        const th = r() * Math.PI * 2;
        const s = Math.sqrt(1 - u * u);
        const k = Math.pow(r(), 0.6);
        return [Math.cos(th) * s * 8 * k, u * 2.6 * k, Math.sin(th) * s * 5 * k];
      },
    },
  ];
}

const BUILDERS: Record<Exclude<ShapeId, 'seed'>, () => Part[]> = {
  bits,
  logic: nandGate,
  cpu: cpuPackage,
  compiler: syntaxTree,
  os: scheduler,
  algo: sortedBars,
  ai: neuralNet,
  theory: turingTape,
  cloud,
};

const cache = new Map<string, Float32Array>();

export function buildShape(id: ShapeId, n: number): Float32Array {
  const key = `${id}:${n}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const out = new Float32Array(n * 3);
  const r = rng(n * 31 + id.length * 977 + id.charCodeAt(0));
  if (id === 'seed') {
    for (let i = 0; i < n; i += 1) out.set([jit(r, 0.05), jit(r, 0.05), jit(r, 0.05)], i * 3);
  } else {
    const parts = BUILDERS[id]();
    const total = parts.reduce((a, p) => a + p.w, 0);
    let i = 0;
    parts.forEach((p, k) => {
      const count = k === parts.length - 1 ? n - i : Math.round((p.w / total) * n);
      for (let j = 0; j < count && i < n; j += 1, i += 1) out.set(p.s(r), i * 3);
    });
    while (i < n) {
      out.set(parts[0].s(r), i * 3);
      i += 1;
    }
  }
  cache.set(key, out);
  return out;
}

export const WORLD_SHAPES: readonly WorldId[] = ['bits', 'logic', 'cpu', 'compiler', 'os', 'algo', 'ai', 'theory'];
