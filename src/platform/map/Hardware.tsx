import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { V3 } from '../three/primitives.tsx';
import { rng } from '../three/textures.ts';

export const STEEL = '#8392a4',
  COPPER = '#d59250',
  GOLD = '#ffc778',
  GRAPHITE = '#26313e',
  CERAMIC = '#414d5b';
type Part = [V3, V3, string, number?];

/** One draw per family of repeated components, including the radial solder pads. */
export function Parts({ parts, metal = 0.76, rough = 0.33 }: { parts: Part[]; metal?: number; rough?: number }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = mesh.current!;
    const obj = new THREE.Object3D();
    const color = new THREE.Color();
    parts.forEach(([pos, size, hex, angle], i) => {
      obj.position.set(...pos);
      obj.scale.set(...size);
      obj.rotation.y = angle ?? 0;
      obj.updateMatrix();
      m.setMatrixAt(i, obj.matrix);
      m.setColorAt(i, color.set(hex));
    });
    m.count = parts.length;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
  }, [parts]);
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, parts.length]} castShadow receiveShadow>
      <boxGeometry />
      <meshStandardMaterial metalness={metal} roughness={rough} envMapIntensity={1.5} />
    </instancedMesh>
  );
}

function chamfer(path: THREE.Path, r: number, cut: number) {
  path.moveTo(-r, -r + cut);
  for (const [x, y] of [
    [-r + cut, -r],
    [r - cut, -r],
    [r, -r + cut],
    [r, r - cut],
    [r - cut, r],
    [-r + cut, r],
    [-r, r - cut],
    [-r, -r + cut],
  ])
    path.lineTo(x, y);
}

export function Frame({ outer, inner, y, height, color }: { outer: number; inner: number; y: number; height: number; color: string }) {
  const shape = useMemo(() => {
    const s = new THREE.Shape();
    chamfer(s, outer, 0.82);
    if (inner > 0) {
      const h = new THREE.Path();
      chamfer(h, inner, 0.82);
      s.holes.push(h);
    }
    return s;
  }, [outer, inner]);
  const options = useMemo(
    () => ({ depth: height, bevelSize: Math.min(0.055, (outer - inner) / 5), bevelThickness: Math.min(0.06, height / 3), bevelSegments: 2 }),
    [height, outer, inner]
  );
  return (
    <mesh position={[0, y, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow castShadow>
      <extrudeGeometry args={[shape, options]} />
      <meshStandardMaterial color={color} metalness={0.84} roughness={0.29} envMapIntensity={1.65} />
    </mesh>
  );
}

export function MicroCells({ w, d, seed, high }: { w: number; d: number; seed: number; high: boolean }) {
  const parts = useMemo(() => {
    const r = rng(91 + seed);
    const out: Part[] = [];
    const nx = Math.floor(w / 1.34),
      nz = Math.floor(d / 1.34);
    const sx = (w - 0.36) / nx,
      sz = (d - 0.36) / nz;
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        const x = (i - (nx - 1) / 2) * sx,
          z = (j - (nz - 1) / 2) * sz;
        const c = ['#3e5063', '#1d2c40', '#506073', '#33404d'][Math.floor(r() * 4)];
        const h = r() * 0.13 + 0.04;
        out.push([[x, h / 2, z], [sx - 0.09, h, sz - 0.09], c]);
        const n = high ? 7 : 3;
        if ((i + j + seed) % 3) {
          for (let k = 0; k < n; k++)
            out.push([
              [x + ((k - (n - 1) / 2) * sx) / (n + 2), h + 0.02, z],
              [(sx / (n + 2)) * 0.55, 0.038, sz * 0.68],
              k % 4 === 0 ? COPPER : STEEL,
            ]);
        } else {
          out.push([[x, h + 0.08, z], [sx * 0.56, 0.15, sz * 0.52], GRAPHITE]);
          for (const t of [-1, 1])
            for (let k = 0; k < n; k++)
              out.push([[x + ((k - (n - 1) / 2) * sx) / (n + 3), h + 0.045, z + t * sz * 0.3], [0.05, 0.08, 0.23], GOLD]);
        }
      }
    return out;
  }, [w, d, seed, high]);
  return <Parts parts={parts} />;
}
