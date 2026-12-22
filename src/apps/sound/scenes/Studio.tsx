import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import { Block, blockGeometry } from '../../../platform/three/kit/displays.tsx';
import { material, type MaterialName } from '../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../platform/three/primitives.tsx';
import { DESK, ROOM } from './layout.ts';

type Spot = readonly [x: number, y: number, z: number];

/** Repeated blocks of one size and one material, drawn in a single call. */
export function Rows({ at, size, mat, tint, bevel = 0.03, cast = false }: { at: readonly Spot[]; size: V3; mat: MaterialName; tint?: string; bevel?: number; cast?: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    at.forEach((p, i) => ref.current!.setMatrixAt(i, m.makeTranslation(...p)));
    ref.current!.instanceMatrix.needsUpdate = true;
    ref.current!.computeBoundingSphere();
  }, [at]);
  return <instancedMesh ref={ref} args={[blockGeometry(size[0], size[1], size[2], bevel), material(mat, tint), at.length]} castShadow={cast} receiveShadow />;
}

const LENGTH = ROOM.x1 - ROOM.x0, MID = (ROOM.x0 + ROOM.x1) / 2;
const BAY = 7.5;

/** Walnut fins and felt cushions by turns, a shelf of warm light above: a room built to swallow echoes. */
export function Studio() {
  const { fins, cushions, posts, boards, floor } = useMemo(() => {
    const fins: Spot[] = [], cushions: Spot[] = [], posts: Spot[] = [], floor: Spot[] = [], boards: Spot[] = [];
    let i = 0;
    for (let x = ROOM.x0 - 10; x < ROOM.x1 + 10; x += BAY, i += 1) {
      posts.push([x, 3.6, ROOM.wall + 0.2]);
      // fins of three depths: a wall that throws sound every way but straight back
      if (i % 2 === 0) for (let k = 0; k < 17; k += 1) fins.push([x + 0.46 + k * 0.41, 3.4, ROOM.wall + 0.1 + ((k * 7) % 5) * 0.07]);
      else for (let r = 0; r < 4; r += 1) for (let c = 0; c < 3; c += 1) cushions.push([x + 1.42 + c * 2.33, -0.6 + r * 2.45, ROOM.wall + 0.16]);
    }
    for (let x = ROOM.x0 - 6; x < ROOM.x1 + 8; x += 7) for (let k = 0; k < 6; k += 1) floor.push([x + (k % 2) * 3.5, ROOM.floor - 0.1, ROOM.wall + 0.9 + k * 1.9]);
    for (let x = ROOM.x0; x < ROOM.x1 + 8; x += 8) boards.push([x, -0.16, (DESK.z0 + DESK.z1) / 2]);
    return { fins, cushions, posts, boards, floor };
  }, []);
  return (
    <group>
      <Block mat="walnut" tint="#5a4638" size={[LENGTH + 30, 14, 0.2]} position={[MID, 4, ROOM.wall - 0.2]} cast={false} />
      <Rows at={fins} size={[0.22, 11.6, 0.34]} mat="walnut" tint="#b79678" bevel={0.03} cast />
      <Rows at={cushions} size={[2.2, 2.32, 0.42]} mat="felt" tint="#74402a" bevel={0.16} cast />
      <Rows at={posts} size={[0.36, 12.4, 0.6]} mat="walnut" tint="#7d6553" bevel={0.05} cast />
      <Rows at={floor} size={[6.98, 0.2, 1.88]} mat="walnut" tint="#8d7a69" bevel={0.02} />
      {/* a cornice with a lamp behind it */}
      <Block mat="walnut" tint="#8a705b" size={[LENGTH + 30, 0.4, 1.2]} position={[MID, 9.3, ROOM.wall + 0.5]} />
      <mesh position={[MID, 9.07, ROOM.wall + 0.8]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[LENGTH + 30, 0.3]} />
        <meshBasicMaterial color="#ffcf8f" toneMapped={false} />
      </mesh>
      {/* the long console */}
      <Rows at={boards} size={[7.985, 0.32, DESK.z1 - DESK.z0]} mat="walnut" bevel={0.03} />
      <Block mat="rubber" tint="#241812" size={[LENGTH + 10, 0.5, 0.62]} position={[MID, -0.02, DESK.z1 + 0.2]} bevel={0.24} />
      <Block mat="walnut" tint="#a08068" size={[LENGTH + 10, 2.2, 0.2]} position={[MID, -1.3, DESK.z0 + 0.1]} cast={false} />
      <Block mat="brass" size={[LENGTH + 10, 0.05, 0.08]} position={[MID, 0.02, DESK.z0 + 0.04]} cast={false} />
    </group>
  );
}

const beam = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  blending: THREE.AdditiveBlending,
  uniforms: { color: { value: new THREE.Color('#ffcf8c') }, power: { value: 0.17 } },
  vertexShader: 'varying float down; varying float face; void main(){ down = uv.y; vec3 n = normalize(normalMatrix * normal); vec4 p = modelViewMatrix * vec4(position, 1.0); face = abs(dot(n, normalize(-p.xyz))); gl_Position = projectionMatrix * p; }',
  fragmentShader: 'uniform vec3 color; uniform float power; varying float down; varying float face; void main(){ float a = pow(max(face, 0.0), 2.2) * smoothstep(0.0, 0.5, down) * (1.0 - 0.6 * smoothstep(0.45, 0.95, down)) * power; gl_FragColor = vec4(color * a, 1.0);\n#include <colorspace_fragment>\n }',
});

/** A hanging lamp and the cone of light under it. */
export function Spot({ position, drop, spread }: { position: V3; drop: number; spread: number }) {
  return (
    <group position={[...position]}>
      <mesh material={material('blackSteel')} position={[0, 2.4, 0]}>
        <cylinderGeometry args={[0.03, 0.03, 4.4, 10]} />
      </mesh>
      <mesh material={material('brass')} position={[0, 0.26, 0]} castShadow>
        <cylinderGeometry args={[0.2, 0.62, 0.62, 40, 1, true]} />
      </mesh>
      <mesh position={[0, 0.0, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.52, 40]} />
        <meshBasicMaterial color="#ffe3b4" toneMapped={false} side={THREE.DoubleSide} />
      </mesh>
      <mesh material={beam} position={[0, -drop / 2, 0]} renderOrder={8}>
        <cylinderGeometry args={[0.5, spread, drop, 48, 1, true]} />
      </mesh>
    </group>
  );
}

/** The lamp over the door of every studio: lit while the tape is being written. */
export function OnAir({ position, lit, text = '正在录音' }: { position: V3; lit: boolean; text?: string }) {
  return (
    <group position={[...position]}>
      <Block mat="brass" size={[2.9, 0.92, 0.34]} bevel={0.08} />
      <Block mat="enamel" tint={lit ? '#8d1a10' : '#2a1210'} size={[2.68, 0.7, 0.34]} position={[0, 0, 0.03]} bevel={0.05} cast={false} />
      <Engraving glow text={text} height={0.52} weight={700} color={lit ? '#ffe1c8' : '#7c4a3c'} position={[0, 0, 0.215]} />
    </group>
  );
}
