import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Block, blockGeometry } from '../../../platform/three/kit/displays.tsx';
import { material } from '../../../platform/three/kit/materials.ts';
import { useParts } from '../../../platform/three/kit/useParts.ts';
import { rng } from '../../../platform/three/textures.ts';
import { BENCH } from './layout.ts';

const LENGTH = BENCH.x1 - BENCH.x0;
const MID = (BENCH.x0 + BENCH.x1) / 2;
const WALL = -8.2;

let boardMap: THREE.CanvasTexture | null = null;
/** Painted pegboard: one hole every inch. */
function pegboard() {
  if (boardMap) return boardMap;
  const el = document.createElement('canvas');
  el.width = el.height = 512;
  const c = el.getContext('2d')!;
  c.fillStyle = '#36404a';
  c.fillRect(0, 0, 512, 512);
  const r = rng(4);
  for (let i = 0; i < 2600; i += 1) {
    c.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '0,0,0'},${r() * 0.05})`;
    c.fillRect(r() * 512, r() * 512, 1 + r() * 40, 1);
  }
  for (let y = 0; y < 8; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      const px = 32 + x * 64, py = 32 + y * 64;
      c.fillStyle = 'rgba(255,255,255,0.1)';
      c.beginPath(); c.arc(px, py + 2, 8.5, 0, 7); c.fill();
      c.fillStyle = '#12161a';
      c.beginPath(); c.arc(px, py, 7.5, 0, 7); c.fill();
    }
  }
  boardMap = new THREE.CanvasTexture(el);
  boardMap.colorSpace = THREE.SRGBColorSpace;
  boardMap.wrapS = boardMap.wrapT = THREE.RepeatWrapping;
  boardMap.anisotropy = 8;
  return boardMap;
}

/** Repeated blocks of one size and one material, drawn in a single call. */
function Rows({ at, size, mat, tint, bevel = 0.03, cast = true }: { at: readonly (readonly [number, number, number, number?])[]; size: readonly [number, number, number]; mat: Parameters<typeof material>[0]; tint?: string; bevel?: number; cast?: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);
    at.forEach(([x, y, z, r = 0], i) => ref.current!.setMatrixAt(i, m.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(0, 0, r)), one)));
    ref.current!.instanceMatrix.needsUpdate = true;
    ref.current!.computeBoundingSphere();
  }, [at]);
  return <instancedMesh ref={ref} args={[blockGeometry(size[0], size[1], size[2], bevel), material(mat, tint), at.length]} castShadow={cast} receiveShadow />;
}

function wrench(scale: number) {
  const s = new THREE.Shape();
  s.moveTo(-0.09, -1.1);
  s.lineTo(-0.11, 0.95);
  s.absarc(0, 1.25, 0.32, Math.PI * 1.32, Math.PI * 0.66, true);
  s.lineTo(-0.1, 1.24);
  s.lineTo(0.1, 1.24);
  s.absarc(0, 1.25, 0.32, Math.PI * 0.34, Math.PI * -0.32, true);
  s.lineTo(0.09, -1.1);
  s.absarc(0, -1.3, 0.24, Math.PI * 0.4, Math.PI * -1.4, true);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.09, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2, curveSegments: 20 });
  g.scale(scale, scale, 1);
  return g;
}

export function Shop() {
  const map = useParts(() => {
    const t = pegboard().clone();
    t.repeat.set((LENGTH + 40) / 5, 13 / 5);
    t.needsUpdate = true;
    return t;
  });
  const planks = useMemo(() => Array.from({ length: Math.ceil(LENGTH / 8) }, (_, i) => [BENCH.x0 + 4 + i * 8, -0.2, (BENCH.z0 + BENCH.z1) / 2] as const), []);
  // shelves and bins above the bench, a few hand tools between them
  const { bins, tools, brackets } = useMemo(() => {
    const r = rng(77);
    const palette = ['#c9572a', '#2f6f8f', '#d8a83c', '#56705a'];
    const b: { tint: string; at: [number, number, number][] }[] = palette.map((tint) => ({ tint, at: [] }));
    const br: [number, number, number][] = [];
    for (let x = BENCH.x0 - 8; x < BENCH.x1 + 8; x += 0.92) {
      if (Math.floor((x + 100) / 14) % 2) continue;
      b[Math.floor(r() * palette.length)].at.push([x, 7.55, WALL + 0.72]);
    }
    for (let x = BENCH.x0 - 8; x < BENCH.x1 + 8; x += 3.5) br.push([x, 6.92, WALL + 0.62]);
    return { bins: b, brackets: br, tools: Array.from({ length: 9 }, (_, i) => ({ x: BENCH.x0 + 8.4 + i * 14.6, s: 0.62 + r() * 0.2 })) };
  }, []);
  const spanner = useParts(() => wrench(1));
  return (
    <group>
      <Rows at={planks} size={[7.985, 0.4, BENCH.z1 - BENCH.z0]} mat="beech" tint="#b3a592" bevel={0.03} cast={false} />
      <Block mat="beech" tint="#7d6a54" size={[LENGTH, 0.62, 0.3]} position={[MID, -0.28, BENCH.z1 + 0.15]} />
      <Block mat="steel" size={[LENGTH, 0.06, 0.34]} position={[MID, 0.02, BENCH.z1 + 0.15]} cast={false} />
      {/* the arm's track */}
      <Block mat="blackSteel" size={[LENGTH, 0.1, 1.7]} position={[MID, 0.05, -3.3]} cast={false} />
      {[-0.62, 0.62].map((z) => (
        <Block key={z} mat="steel" size={[LENGTH, 0.14, 0.16]} position={[MID, 0.17, -3.3 + z]} cast={false} />
      ))}
      <mesh position={[MID, 3.6, WALL]} receiveShadow>
        <planeGeometry args={[LENGTH + 40, 13]} />
        <meshStandardMaterial map={map} roughness={0.72} metalness={0} />
      </mesh>
      <Block mat="beech" tint="#a98b69" size={[LENGTH + 30, 0.12, 1.3]} position={[MID, 6.98, WALL + 0.66]} />
      <Rows at={brackets} size={[0.12, 0.6, 1.1]} mat="blackSteel" />
      {bins.map((b) => (b.at.length ? <Rows key={b.tint} at={b.at} size={[0.82, 0.94, 0.98]} mat="plastic" tint={b.tint} bevel={0.07} /> : null))}
      {tools.map((t, i) => (
        <mesh key={i} geometry={spanner} material={material('steel')} position={[t.x, 4.6, WALL + 0.06]} rotation={[0, 0, 0.12 * (i % 3) - 0.1]} scale={t.s} castShadow />
      ))}
    </group>
  );
}
