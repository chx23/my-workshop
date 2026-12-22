import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { rng } from '../../../../platform/three/textures.ts';
import { FAN } from './fan.ts';
import { REACH } from './layout.ts';

/** The mural quadrant: an enamelled half wheel with one brass arc for every step from the start. */
const RIM = REACH + 0.42;
const half = (() => {
  const s = new THREE.Shape();
  s.moveTo(-RIM, -0.42);
  s.lineTo(-RIM, 0);
  s.absarc(0, 0, RIM, Math.PI, 0, true);
  s.lineTo(RIM, -0.42);
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: 0.18, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2, curveSegments: 72 });
})();
const rim = new THREE.TorusGeometry(RIM + 0.02, 0.11, 12, 120, Math.PI);

let chart: THREE.CanvasTexture | null = null;
/** Faint star chart etched into the enamel: hour circles, a scale of degrees and a few figures. */
function chartTexture() {
  if (chart) return chart;
  const el = document.createElement('canvas');
  el.width = 2048;
  el.height = 1024;
  const c = el.getContext('2d')!;
  const px = 1024 / RIM;
  c.translate(1024, 1024);
  c.lineCap = 'round';
  for (let i = 0; i <= 180; i += 1) {
    const a = (i / 180) * Math.PI;
    const long = i % 10 === 0 ? 0.26 : i % 5 === 0 ? 0.17 : 0.09;
    c.strokeStyle = `rgba(233,205,150,${i % 5 === 0 ? 0.8 : 0.5})`;
    c.lineWidth = i % 10 === 0 ? 4 : 2.4;
    const r1 = (RIM - 0.05) * px;
    const r0 = r1 - long * px;
    c.beginPath();
    c.moveTo(Math.cos(a) * r0, -Math.sin(a) * r0);
    c.lineTo(Math.cos(a) * r1, -Math.sin(a) * r1);
    c.stroke();
  }
  const r = rng(12);
  c.strokeStyle = 'rgba(160,190,235,0.16)';
  c.lineWidth = 2;
  for (let i = 1; i < 12; i += 1) {
    const a = (i / 12) * Math.PI;
    c.beginPath();
    c.moveTo(Math.cos(a) * 0.7 * px, -Math.sin(a) * 0.7 * px);
    c.lineTo(Math.cos(a) * (RIM - 0.4) * px, -Math.sin(a) * (RIM - 0.4) * px);
    c.stroke();
  }
  for (let k = 0; k < 11; k += 1) {
    const a0 = 0.2 + r() * 2.7;
    const d0 = (1.6 + r() * (RIM - 2.4)) * px;
    let x = Math.cos(a0) * d0, y = -Math.sin(a0) * d0;
    const n = 3 + Math.floor(r() * 4);
    for (let i = 0; i < n; i += 1) {
      const nx = x + (r() - 0.5) * 1.5 * px, ny = y + (r() - 0.5) * 1.1 * px;
      if (i && Math.hypot(nx, ny) < (RIM - 0.5) * px && ny < -20) {
        c.strokeStyle = 'rgba(190,210,245,0.2)';
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(nx, ny);
        c.stroke();
        x = nx;
        y = ny;
      }
      c.fillStyle = 'rgba(225,235,255,0.42)';
      c.beginPath();
      c.arc(x, y, 3 + r() * 4, 0, 7);
      c.fill();
    }
  }
  chart = new THREE.CanvasTexture(el);
  chart.colorSpace = THREE.SRGBColorSpace;
  chart.anisotropy = 8;
  return chart;
}

const sheet = (() => {
  const g = new THREE.CircleGeometry(RIM - 0.01, 96, 0, Math.PI);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i += 1) uv.setXY(i, p.getX(i) / RIM / 2 + 0.5, p.getY(i) / RIM);
  return g;
})();

export function Wheel({ radii }: { radii: readonly number[] }) {
  const n = radii.length;
  const map = useMemo(chartTexture, []);
  const arcs = useMemo(() => Array.from({ length: n }, (_, i) => new THREE.TorusGeometry(radii[i], n > 14 ? 0.012 : 0.02, 6, 72, FAN.to - FAN.from).rotateZ(FAN.from)), [n, radii]);
  useEffect(() => () => arcs.forEach((g) => g.dispose()), [arcs]);
  const every = n > 13 ? 3 : n > 8 ? 2 : 1;
  return (
    <group>
      <mesh geometry={half} material={material('enamel', '#1f3558')} position={[0, 0, -0.2]} receiveShadow />
      <mesh geometry={sheet} position={[0, 0, 0.034]} receiveShadow>
        <meshStandardMaterial map={map} transparent depthWrite={false} roughness={0.6} polygonOffset polygonOffsetFactor={-2} />
      </mesh>
      <mesh geometry={rim} material={material('brass')} position={[0, 0, -0.05]} castShadow />
      <Block mat="brass" size={[RIM * 2 + 0.3, 0.16, 0.34]} position={[0, -0.42, -0.06]} bevel={0.04} />
      {arcs.map((g, i) => (
        <mesh key={i} geometry={g} material={material('brass', i % 2 ? '#a98a55' : undefined)} position={[0, 0, 0.07]} />
      ))}
      {arcs.map((_, i) =>
        (i + 1) % every === 0 || i === 0 ? (
          <Engraving key={i} text={String(i + 1)} height={0.33} weight={700} color="#f2dcaa" position={[radii[i], 0.24, 0.06]} />
        ) : null
      )}
      <Engraving text="第几层" height={0.33} weight={650} color="#f2dcaa" align="right" position={[RIM - 0.1, -0.17, 0.06]} />
      <mesh rotation={[Math.PI / 2, 0, 0]} material={material('brass')} position={[0, 0, 0.1]} castShadow>
        <cylinderGeometry args={[0.3, 0.36, 0.16, 32]} />
      </mesh>
    </group>
  );
}

/** Visited states, dropped into buckets by the remainder of their number: how a repeat is caught. */
export function Buckets({ keys, count, width, hot }: { keys: readonly number[]; count: number; width: number; hot?: number | null }) {
  const discs = useRef<THREE.InstancedMesh>(null);
  const fill = useMemo(() => {
    const f = Array.from({ length: count }, () => 0);
    for (const k of keys) f[k % count] += 1;
    return f;
  }, [keys, count]);
  const step = width / count;
  const show = 9;
  useLayoutEffect(() => {
    const mesh = discs.current!;
    const m = new THREE.Matrix4();
    const most = Math.max(1, ...fill);
    let n = 0;
    fill.forEach((v, b) => {
      // one disc a state while they fit, then the stack shows the share of the fullest bucket
      const tall = most <= show ? v : Math.ceil((v / most) * show);
      for (let i = 0; i < tall; i += 1) {
        m.makeTranslation((b - (count - 1) / 2) * step, 0.1 + i * 0.062, 0);
        mesh.setMatrixAt(n, m);
        n += 1;
      }
    });
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [fill, count, step]);
  const r = Math.min(0.42, step * 0.4);
  return (
    <group>
      <instancedMesh ref={discs} args={[undefined, undefined, count * show]} material={material('ceramic', '#f0dcae')} castShadow>
        <cylinderGeometry args={[r * 0.72, r * 0.72, 0.05, 20]} />
      </instancedMesh>
      {fill.map((v, b) => (
        <group key={b} position={[(b - (count - 1) / 2) * step, 0, 0]}>
          <mesh material={material('copper', hot === b ? '#ffc79a' : undefined)} position={[0, 0.05, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[r, r * 0.88, 0.1, 28]} />
          </mesh>
          <mesh material={material('glass')} position={[0, 0.4, 0]}>
            <cylinderGeometry args={[r, r, 0.6, 28, 1, true]} />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0.7, 0]} material={material('copper', hot === b ? '#ffc79a' : undefined)}>
            <torusGeometry args={[r, 0.035, 8, 32]} />
          </mesh>
          <Block mat="brass" size={[Math.min(0.6, step * 0.8), 0.32, 0.04]} position={[0, -0.14, 0.5]} bevel={0.015} />
          <Engraving text={String(v)} height={0.3} weight={700} color="#241606" position={[0, -0.14, 0.523]} />
        </group>
      ))}
    </group>
  );
}
