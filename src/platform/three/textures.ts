import * as THREE from 'three';

/** Deterministic PRNG (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Draws Manhattan-routed copper traces with 45° jogs, vias and pads onto a 2D canvas.
 * `base` is the grey level of bare silicon (also the emissive floor when used as an emissive map).
 */
export function drawCircuit(ctx: CanvasRenderingContext2D, size: number, opts: { seed: number; traces: number; base: number; line: number }): void {
  const r = rng(opts.seed);
  const g = Math.round(opts.base * 255);
  ctx.fillStyle = `rgb(${g},${g},${g})`;
  ctx.fillRect(0, 0, size, size);
  const grid = size / 32;
  const snap = (v: number) => Math.round(v / grid) * grid;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < opts.traces; i += 1) {
    const bright = 150 + Math.floor(r() * 105);
    ctx.strokeStyle = `rgb(${bright},${bright},${bright})`;
    ctx.lineWidth = opts.line * (r() < 0.2 ? 2.2 : 1);
    let x = snap(r() * size);
    let y = snap(r() * size);
    ctx.beginPath();
    ctx.moveTo(x, y);
    let dir = Math.floor(r() * 4);
    const segs = 2 + Math.floor(r() * 5);
    for (let s = 0; s < segs; s += 1) {
      const len = grid * (2 + Math.floor(r() * 8));
      const dx = [1, 0, -1, 0][dir] * len;
      const dy = [0, 1, 0, -1][dir] * len;
      x += dx;
      y += dy;
      ctx.lineTo(x, y);
      // 45° jog, then turn
      if (r() < 0.6) {
        const j = grid * (1 + Math.floor(r() * 2));
        const turn = r() < 0.5 ? 1 : 3;
        const nd = (dir + turn) % 4;
        x += ([1, 0, -1, 0][dir] + [1, 0, -1, 0][nd]) * j;
        y += ([0, 1, 0, -1][dir] + [0, 1, 0, -1][nd]) * j;
        ctx.lineTo(x, y);
        dir = nd;
      }
    }
    ctx.stroke();
    // vias at both ends
    ctx.fillStyle = ctx.strokeStyle;
    ctx.beginPath();
    ctx.arc(x, y, opts.line * 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  // pad rows
  for (let p = 0; p < opts.traces / 12; p += 1) {
    const px = snap(r() * size);
    const py = snap(r() * size);
    const n = 3 + Math.floor(r() * 6);
    const horiz = r() < 0.5;
    ctx.fillStyle = 'rgb(235,235,235)';
    for (let k = 0; k < n; k += 1) {
      const w = grid * 0.55;
      ctx.fillRect(px + (horiz ? k * grid * 0.9 : 0), py + (horiz ? 0 : k * grid * 0.9), w, w);
    }
  }
}

const cache = new Map<string, THREE.CanvasTexture>();

/** Shared tiling trace texture (1 tile ≈ 2.5 world units on extruded / box UVs). */
export function circuitTexture(kind: 'block' | 'die' = 'block'): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const hit = cache.get(kind);
  if (hit) return hit;
  const size = kind === 'die' ? 1024 : 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  drawCircuit(ctx, size, kind === 'die' ? { seed: 11, traces: 260, base: 0.16, line: 2.2 } : { seed: 3, traces: 90, base: 0.42, line: 2.4 });
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.NoColorSpace;
  if (kind === 'block') tex.repeat.set(0.4, 0.4);
  cache.set(kind, tex);
  return tex;
}
