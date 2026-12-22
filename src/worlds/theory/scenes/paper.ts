import * as THREE from 'three';

/** The endless paper tape: geometry of a ribbon through space and its printed cells. */

export interface Knot {
  readonly at: readonly [number, number, number];
  /** Direction across the ribbon; need not be unit length or exactly square to it. */
  readonly across: readonly [number, number, number];
  readonly width: number;
}

/**
 * A ribbon through the knots. `u` counts cells from `u0`, so the same texture runs on without a
 * seam from one piece to the next; far away the cells may be stretched (`cell` grows with distance).
 */
export function ribbon(knots: readonly Knot[], u0: number, cell = 1, segments = 160): THREE.BufferGeometry {
  const line = new THREE.CatmullRomCurve3(knots.map((k) => new THREE.Vector3(...k.at)), false, 'centripetal');
  const pos: number[] = [], uv: number[] = [], index: number[] = [];
  const p = new THREE.Vector3(), t = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), last = new THREE.Vector3();
  let u = u0;
  for (let i = 0; i <= segments; i += 1) {
    const s = i / segments;
    line.getPoint(s, p);
    line.getTangent(s, t);
    const f = s * (knots.length - 1);
    const k = Math.min(knots.length - 2, Math.floor(f));
    const w = f - k;
    const smooth = w * w * (3 - 2 * w);
    a.set(...knots[k].across).lerp(b.set(...knots[k + 1].across), smooth);
    a.addScaledVector(t, -a.dot(t)).normalize();
    const half = (knots[k].width + (knots[k + 1].width - knots[k].width) * smooth) / 2;
    if (i > 0) u += p.distanceTo(last) / (cell * half * 2 / knots[0].width);
    last.copy(p);
    pos.push(p.x - a.x * half, p.y - a.y * half, p.z - a.z * half, p.x + a.x * half, p.y + a.y * half, p.z + a.z * half);
    uv.push(u, 0, u, 1);
    if (i < segments) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

let map: THREE.CanvasTexture | null = null;
/** One cell: warm paper, a printed rule at its edge, sprocket holes along both sides. */
export function paperMap(): THREE.CanvasTexture {
  if (map) return map;
  const el = document.createElement('canvas');
  el.width = el.height = 256;
  const c = el.getContext('2d')!;
  c.fillStyle = '#e8dcc0';
  c.fillRect(0, 0, 256, 256);
  let seed = 7;
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 900; i += 1) {
    c.fillStyle = `rgba(${r() < 0.5 ? '120,90,50' : '255,250,235'},${r() * 0.07})`;
    c.fillRect(r() * 256, r() * 256, 2 + r() * 16, 1);
  }
  c.fillStyle = 'rgba(92,64,34,0.75)';
  c.fillRect(0, 26, 3, 204);
  c.fillRect(253, 26, 3, 204);
  c.fillStyle = 'rgba(92,64,34,0.35)';
  c.fillRect(0, 25, 256, 2);
  c.fillRect(0, 229, 256, 2);
  c.fillStyle = '#1b1510';
  for (const x of [32, 96, 160, 224]) for (const y of [13, 243]) {
    c.beginPath();
    c.arc(x, y, 6.5, 0, 7);
    c.fill();
  }
  map = new THREE.CanvasTexture(el);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.anisotropy = 16;
  return map;
}

/** A toothed clock wheel, its teeth slanted like those of an escapement when `rake` is set. */
export function gear(teeth: number, r: number, depth: number, thick: number, spokes = 5, rake = 0): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i += 1) {
    const a = i * step;
    const at = (f: number, rad: number) => [Math.cos(a + f * step) * rad, Math.sin(a + f * step) * rad] as const;
    const pts = [at(0, r), at(0.2 + rake, r + depth), at(0.45 + rake, r + depth), at(0.65, r)];
    pts.forEach(([x, y], k) => (i === 0 && k === 0 ? s.moveTo(x, y) : s.lineTo(x, y)));
  }
  s.closePath();
  const inner = r * 0.8;
  const hub = r * 0.24;
  for (let i = 0; i < spokes; i += 1) {
    const h = new THREE.Path();
    const a0 = (i / spokes) * Math.PI * 2 + 0.16;
    const a1 = ((i + 1) / spokes) * Math.PI * 2 - 0.16;
    h.absarc(0, 0, inner, a0, a1, false);
    h.absarc(0, 0, hub, a1 - 0.12, a0 + 0.12, true);
    s.holes.push(h);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 1, curveSegments: 10 });
  g.translate(0, 0, -thick / 2);
  return g;
}
