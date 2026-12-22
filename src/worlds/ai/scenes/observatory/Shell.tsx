import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { rng } from '../../../../platform/three/textures.ts';

/**
 * What the three floors of the observatory have in common: plank floor, a wall of chart drawers,
 * tall windows onto the night, and the ribs of the dome. The wall runs along x behind the benches.
 */

let sky: THREE.CanvasTexture | null = null;
/** Night behind the glass: a gradient, a faint milky band and stars. Drawn once, kept. */
export function nightSky(): THREE.CanvasTexture {
  if (sky) return sky;
  const el = document.createElement('canvas');
  el.width = 1024;
  el.height = 1024;
  const c = el.getContext('2d')!;
  const g = c.createLinearGradient(0, 0, 0, 1024);
  g.addColorStop(0, '#0a1536');
  g.addColorStop(0.65, '#1b3163');
  g.addColorStop(1, '#3a5486');
  c.fillStyle = g;
  c.fillRect(0, 0, 1024, 1024);
  const r = rng(77);
  for (let i = 0; i < 900; i += 1) {
    const t = r();
    const x = t * 1024 + (r() - 0.5) * 260;
    const y = 900 - t * 820 + (r() - 0.5) * 260;
    c.fillStyle = `rgba(170,190,240,${0.02 + r() * 0.03})`;
    c.beginPath();
    c.arc(x, y, 10 + r() * 40, 0, 7);
    c.fill();
  }
  for (let i = 0; i < 620; i += 1) {
    const s = r();
    c.fillStyle = `rgba(${225 + r() * 30},${230 + r() * 20},255,${0.35 + s * 0.6})`;
    c.beginPath();
    c.arc(r() * 1024, r() * 1024, 0.6 + s ** 6 * 3, 0, 7);
    c.fill();
  }
  sky = new THREE.CanvasTexture(el);
  sky.colorSpace = THREE.SRGBColorSpace;
  return sky;
}

const pane = new THREE.MeshBasicMaterial({ toneMapped: false, color: '#c3cbe0' });
const arch = (() => {
  const s = new THREE.Shape();
  s.moveTo(-1.5, 0);
  s.lineTo(-1.5, 4.6);
  s.absarc(0, 4.6, 1.5, Math.PI, 0, true);
  s.lineTo(1.5, 0);
  s.closePath();
  const g = new THREE.ShapeGeometry(s, 24);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i += 1) uv.setXY(i, (p.getX(i) + 1.5) / 6.2, p.getY(i) / 6.2);
  return g;
})();
const reveal = (() => {
  const outer = new THREE.Shape();
  outer.moveTo(-1.82, -0.32);
  outer.lineTo(-1.82, 4.6);
  outer.absarc(0, 4.6, 1.82, Math.PI, 0, true);
  outer.lineTo(1.82, -0.32);
  outer.closePath();
  const hole = new THREE.Path();
  hole.moveTo(-1.5, 0);
  hole.lineTo(-1.5, 4.6);
  hole.absarc(0, 4.6, 1.5, Math.PI, 0, true);
  hole.lineTo(1.5, 0);
  hole.closePath();
  outer.holes.push(hole);
  return new THREE.ExtrudeGeometry(outer, { depth: 0.34, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2, curveSegments: 24 });
})();

function NightWindow({ x, y, z, scale = 1 }: { x: number; y: number; z: number; scale?: number }) {
  useMemo(() => {
    pane.map = nightSky();
    pane.needsUpdate = true;
  }, []);
  return (
    <group position={[x, y, z]} scale={scale}>
      <mesh geometry={arch} material={pane} position={[0, 0, 0.02]} />
      <mesh geometry={reveal} material={material('walnut', '#8a6a4c')} castShadow receiveShadow />
      <Block mat="walnut" tint="#6b513a" size={[0.1, 6.1, 0.14]} position={[0, 3.05, 0.12]} />
      {[1.5, 3, 4.6].map((h) => (
        <Block key={h} mat="walnut" tint="#6b513a" size={[3, 0.09, 0.14]} position={[0, h, 0.12]} />
      ))}
      <Block mat="walnut" size={[4, 0.16, 0.6]} position={[0, -0.36, 0.3]} />
    </group>
  );
}

function instances(ref: React.RefObject<THREE.InstancedMesh | null>, place: (m: THREE.Matrix4, i: number) => void) {
  const mesh = ref.current!;
  const m = new THREE.Matrix4();
  for (let i = 0; i < mesh.count; i += 1) {
    place(m, i);
    mesh.setMatrixAt(i, m);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
}

/** Cabinets of shallow chart drawers, with a brass pull on each. */
export function Drawers({ x0, x1, y, z, rows = 5 }: { x0: number; x1: number; y: number; z: number; rows?: number }) {
  const w = 1.9;
  const h = 0.56;
  const cols = Math.floor((x1 - x0) / w);
  const n = cols * rows;
  const fronts = useRef<THREE.InstancedMesh>(null);
  const pulls = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const at = (i: number) => [x0 + ((i % cols) + 0.5) * w, y + (Math.floor(i / cols) + 0.5) * h] as const;
    instances(fronts, (m, i) => m.makeTranslation(at(i)[0], at(i)[1], z));
    instances(pulls, (m, i) => m.makeTranslation(at(i)[0], at(i)[1], z + 0.13));
  }, [cols, x0, y, z]);
  return (
    <group>
      <Block mat="walnut" tint="#4c382a" size={[cols * w + 0.3, rows * h + 0.3, 0.9]} position={[x0 + (cols * w) / 2, y + (rows * h) / 2, z - 0.42]} />
      <instancedMesh ref={fronts} args={[undefined, undefined, n]} material={material('walnut', '#9c7853')} receiveShadow>
        <boxGeometry args={[w - 0.07, h - 0.06, 0.14]} />
      </instancedMesh>
      <instancedMesh ref={pulls} args={[undefined, undefined, n]} material={material('brass')}>
        <boxGeometry args={[0.34, 0.06, 0.09]} />
      </instancedMesh>
      <Block mat="walnut" size={[cols * w + 0.6, 0.16, 1.3]} position={[x0 + (cols * w) / 2, y + rows * h + 0.2, z - 0.36]} />
    </group>
  );
}

/** Ribs of the dome, leaning in over the room, with the rail the slit runs on. */
function Ribs({ x0, x1, z, y }: { x0: number; x1: number; z: number; y: number }) {
  const step = 3.4;
  const n = Math.ceil((x1 - x0) / step) + 1;
  const rib = useMemo(() => {
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 5.4, 0.6), new THREE.Vector3(0, 9.4, 6.6));
    return new THREE.TubeGeometry(curve, 18, 0.13, 6);
  }, []);
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => instances(ref, (m, i) => m.makeTranslation(x0 + i * step, y, z)), [x0, y, z]);
  return (
    <group>
      <instancedMesh ref={ref} args={[rib, material('walnut', '#7a5c41'), n]} />
      <Block mat="walnut" tint="#7a5c41" size={[x1 - x0, 0.42, 0.66]} position={[(x0 + x1) / 2, y, z + 0.1]} />
      <Block mat="brass" size={[x1 - x0, 0.07, 0.12]} position={[(x0 + x1) / 2, y + 0.02, z + 0.48]} cast={false} />
    </group>
  );
}

export interface ShellProps {
  readonly x0: number;
  readonly x1: number;
  /** Where the wall stands. */
  readonly z?: number;
  readonly floor?: number;
  readonly windows: readonly number[];
  readonly drawers?: boolean;
}

export function Shell({ x0, x1, z = -8.4, floor = -3.4, windows, drawers = true }: ShellProps) {
  const mid = (x0 + x1) / 2;
  const w = x1 - x0;
  return (
    <group>
      <mesh position={[mid, floor, 6]} rotation={[-Math.PI / 2, 0, 0]} material={material('walnut', '#a98a6a')} receiveShadow>
        <planeGeometry args={[w, 34]} />
      </mesh>
      <mesh position={[mid, floor + 9, z]} material={material('felt', '#5d6b86')} receiveShadow>
        <planeGeometry args={[w, 18]} />
      </mesh>
      <mesh position={[mid, floor + 22, z + 2]} rotation={[0.5, 0, 0]} material={material('felt', '#33405c')}>
        <planeGeometry args={[w, 12]} />
      </mesh>
      {drawers ? <Drawers x0={x0} x1={x1} y={-1.9} z={z + 1} /> : null}
      <Ribs x0={x0} x1={x1} z={z + 0.4} y={9.2} />
      {windows.map((x) => (
        <NightWindow key={x} x={x} y={1.9} z={z + 0.06} />
      ))}
    </group>
  );
}
