import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { blockGeometry } from '../three/kit/displays.tsx';
import { material, type MaterialName } from '../three/kit/materials.ts';
import type { V3 } from '../three/primitives.tsx';

interface Put {
  readonly at?: V3;
  readonly rot?: V3;
  readonly tint?: string;
}
type Mat = MaterialName | THREE.Material;

/**
 * Builds a machine from many small solid parts and joins everything made of one material into one
 * mesh: a hundred screws, ribs and rails cost a single draw. Moving parts get a forge of their own.
 */
export class Forge {
  private readonly bins = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly one = new THREE.Vector3(1, 1, 1);

  add(mat: Mat, geometry: THREE.BufferGeometry, { at = [0, 0, 0], rot = [0, 0, 0], tint }: Put = {}): this {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    g.clearGroups();
    g.applyMatrix4(this.m.compose(new THREE.Vector3(...at), this.q.setFromEuler(this.e.set(...rot)), this.one));
    const key = typeof mat === 'string' ? material(mat, tint) : mat;
    const bin = this.bins.get(key);
    if (bin) bin.push(g);
    else this.bins.set(key, [g]);
    return this;
  }
  block(mat: Mat, size: V3, at?: V3, put: Put & { r?: number } = {}): this {
    return this.add(mat, blockGeometry(size[0], size[1], size[2], put.r), { ...put, at });
  }
  /** A cylinder along y; `r2` is the lower radius. */
  rod(mat: Mat, r: number, h: number, at?: V3, put: Put & { r2?: number; sides?: number; open?: boolean } = {}): this {
    return this.once(mat, new THREE.CylinderGeometry(r, put.r2 ?? r, h, put.sides ?? (r > 0.4 ? 48 : 20), 1, put.open ?? false), { ...put, at });
  }
  /** A ring lying in the xz plane. */
  ring(mat: Mat, r: number, wire: number, at?: V3, put: Put & { sides?: number } = {}): this {
    const g = new THREE.TorusGeometry(r, wire, 10, put.sides ?? (r > 0.5 ? 64 : 32));
    g.rotateX(Math.PI / 2);
    return this.once(mat, g, { ...put, at });
  }
  ball(mat: Mat, r: number, at?: V3, put: Put = {}): this {
    return this.once(mat, new THREE.SphereGeometry(r, 28, 20), { ...put, at });
  }
  /** Turned on a lathe: pairs of radius and height, from the top centre outwards and down (then up the inside, if hollow). */
  turned(mat: Mat, profile: readonly (readonly [number, number])[], at?: V3, put: Put & { sides?: number } = {}): this {
    return this.once(mat, new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)).reverse(), put.sides ?? 56), { ...put, at });
  }
  /** Cut from sheet: a shape in the xy plane, `depth` thick towards +z. */
  cut(mat: Mat, shape: THREE.Shape, depth: number, at?: V3, put: Put & { bevel?: number; curve?: number } = {}): this {
    const b = put.bevel ?? 0.02;
    return this.once(mat, new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.001, depth - b * 2), bevelEnabled: b > 0, bevelSize: b, bevelThickness: b, bevelSegments: 2, curveSegments: put.curve ?? 28 }), { ...put, at });
  }
  tube(mat: Mat, points: readonly V3[], r: number, put: Put & { steps?: number; closed?: boolean; tension?: number } = {}): this {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), put.closed ?? false, 'catmullrom', put.tension ?? 0.5);
    return this.once(mat, new THREE.TubeGeometry(curve, put.steps ?? points.length * 8, r, 8, put.closed ?? false), put);
  }
  private once(mat: Mat, g: THREE.BufferGeometry, put: Put): this {
    this.add(mat, g, put);
    g.dispose();
    return this;
  }

  done(): readonly Piece[] {
    return [...this.bins].map(([mat, parts]) => {
      const geometry = mergeGeometries(parts);
      parts.forEach((p) => p.dispose());
      geometry.computeBoundingSphere();
      return { geometry, material: mat };
    });
  }
}
export interface Piece {
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.Material;
}

/** Everything forged is kept for the life of the page, like the shared materials it is made of. */
const works = new Map<string, readonly Piece[]>();
const unseen = () => undefined;

/** A finished casting. Hovering and clicking go to a plain box around the exhibit, never to these meshes. */
export function Forged({ name, make, cast = true }: { name: string; make: (f: Forge) => void; cast?: boolean }) {
  let pieces = works.get(name);
  if (!pieces) {
    const f = new Forge();
    make(f);
    works.set(name, (pieces = f.done()));
  }
  return pieces.map((p, i) => <mesh key={i} geometry={p.geometry} material={p.material} castShadow={cast} receiveShadow raycast={unseen} />);
}

/** A disc with a hole, for reels, dials and dishes. */
export function washer(outer: number, inner: number): THREE.Shape {
  const s = new THREE.Shape();
  s.absarc(0, 0, outer, 0, Math.PI * 2, false);
  if (inner > 0) {
    const h = new THREE.Path();
    h.absarc(0, 0, inner, 0, Math.PI * 2, true);
    s.holes.push(h);
  }
  return s;
}
export function roundedRect(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = w / 2, y = h / 2;
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y);
  s.absarc(x - r, -y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x, y - r);
  s.absarc(x - r, y - r, r, 0, Math.PI / 2, false);
  s.lineTo(-x + r, y);
  s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-x, -y + r);
  s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

/** Light that comes out of a thing: lamps, filaments, lit edges. Kept and shared like every other material. */
const lamps = new Map<string, THREE.MeshBasicMaterial>();
export function lamp(tint: string, power = 1): THREE.MeshBasicMaterial {
  const key = `${tint}:${power}`;
  let m = lamps.get(key);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(power), toneMapped: false });
    lamps.set(key, m);
  }
  return m;
}
/** A canvas drawn once and kept, for prints that belong to one machine. */
export function printed(width: number, height: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void): THREE.CanvasTexture {
  const el = document.createElement('canvas');
  el.width = width;
  el.height = height;
  draw(el.getContext('2d', { willReadFrequently: true })!, width, height);
  const t = new THREE.CanvasTexture(el);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
