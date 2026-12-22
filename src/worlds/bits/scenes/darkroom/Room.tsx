import { useMemo } from 'react';
import * as THREE from 'three';
import { rng } from '../../../../platform/three/textures.ts';
import { Block, Sign } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { useParts } from '../../../../platform/three/kit/useParts.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { BEAM, BENCH, STATIONS } from './layout.ts';
import { Blocks, LIT, Many } from './parts.tsx';

const SIGNS = [
  ['第一台　冲印机', '字符和颜色，都变成字节'],
  ['第二台　分拣台', '常见的短写，重复的合写'],
  ['第三台　存储楼', '近的快而小，远的慢而大'],
] as const;

const WALL = -9;
const LENGTH = BENCH.x1 - BENCH.x0;
const MID = (BENCH.x0 + BENCH.x1) / 2;
const SLAB = 7;

const bottle = new THREE.LatheGeometry(
  ([[0, 0], [0.3, 0], [0.33, 0.05], [0.33, 0.62], [0.27, 0.78], [0.11, 0.9], [0.1, 1.06], [0.13, 1.08], [0.13, 1.15], [0, 1.15]] as const).map(([x, y]) => new THREE.Vector2(x, y)),
  28
);
const cap = new THREE.CylinderGeometry(0.14, 0.14, 0.18, 20);
const cage = new THREE.TorusGeometry(0.62, 0.035, 8, 40);
const dome = new THREE.CapsuleGeometry(0.42, 0.66, 8, 28);

/** A red darkroom lamp in a wire cage: the source of the red in this room. */
function Safelight({ position }: { position: V3 }) {
  return (
    <group position={[...position]}>
      <Block mat="iron" size={[1.5, 2.1, 0.2]} position={[0, 0, 0]} bevel={0.06} />
      <mesh geometry={dome} material={LIT.red} position={[0, -0.05, 0.42]} />
      {[-0.42, 0, 0.42].map((y) => (
        <mesh key={y} geometry={cage} material={material('blackSteel')} position={[0, y - 0.05, 0.42]} rotation={[Math.PI / 2, 0, 0]} />
      ))}
      <Block mat="blackSteel" size={[1.1, 0.24, 1.2]} position={[0, 0.98, 0.5]} bevel={0.06} />
      <mesh material={material('blackSteel')} position={[0, 2.4, 0]}>
        <cylinderGeometry args={[0.07, 0.07, 2.9, 12]} />
      </mesh>
    </group>
  );
}

/** A viewing box on the wall: the cold light of this room. */
function ViewingBox({ position, width = 5, height = 3 }: { position: V3; width?: number; height?: number }) {
  return (
    <group position={[...position]}>
      <Block mat="aluminium" tint="#8f979f" size={[width + 0.3, height + 0.3, 0.36]} bevel={0.05} />
      <mesh material={LIT.cold} position={[0, 0, 0.185]}>
        <planeGeometry args={[width, height]} />
      </mesh>
      <Block mat="blackSteel" size={[width + 0.1, 0.16, 0.12]} position={[0, height / 2 - 0.02, 0.24]} />
    </group>
  );
}

export function Room() {
  const { slabs, tiles, panels, posts, bottles, caps, hangers } = useMemo(() => {
    const r = rng(41);
    const span = (step: number, extra: number) => Array.from({ length: Math.ceil((LENGTH + extra * 2) / step) }, (_, i) => BENCH.x0 - extra + (i + 0.5) * step);
    const shelf = STATIONS.flatMap((s) => Array.from({ length: 13 }, (_, i) => [s + 9.2 + i * 0.8 + r() * 0.08, 4.36, WALL + 0.86 + r() * 0.1] as const));
    return {
      slabs: span(SLAB, 0).map((x) => [x, -0.3, (BENCH.z0 + BENCH.z1) / 2] as const),
      tiles: [0, 1, 2, 3].flatMap((row) => span(1.7, 12).map((x) => [x + (row % 2) * 0.85, 0.42 + row * 0.86, WALL] as const)),
      panels: span(4.2, 12).map((x) => [x, 7.2, WALL - 0.04] as const),
      posts: span(4.2, 12).map((x) => [x + 2.1, 7.2, WALL + 0.06] as const),
      bottles: [0, 1, 2].map((k) => shelf.filter((_, i) => (i * 7 + 3) % 3 === k)),
      caps: shelf.map(([x, y, z]) => [x, y + 1.17, z] as const),
      hangers: span(6.25, 2).filter((x) => x < STATIONS[2] - 8 || x > STATIONS[2] + 3).map((x) => [x, BEAM.y + 1.5, BEAM.z] as const),
    };
  }, []);
  const rod = useParts(() => new THREE.CylinderGeometry(0.05, 0.05, 2.7, 12));
  return (
    <group>
      <Blocks at={slabs} size={[SLAB - 0.012, 0.6, BENCH.z1 - BENCH.z0]} mat="granite" bevel={0.01} cast={false} />
      <Block mat="walnut" size={[LENGTH, 0.7, 0.34]} position={[MID, -0.28, BENCH.z1 + 0.17]} />
      <Block mat="brass" size={[LENGTH, 0.05, 0.4]} position={[MID, 0.075, BENCH.z1 + 0.17]} cast={false} />

      {/* wet wall: glazed tiles below, walnut above */}
      <Block mat="iron" tint="#141a1a" size={[LENGTH + 26, 4.2, 0.1]} position={[MID, 1.7, WALL - 0.1]} cast={false} />
      <Blocks at={tiles} size={[1.66, 0.82, 0.12]} mat="ceramic" tint="#2b413e" bevel={0.05} cast={false} />
      <Blocks at={panels} size={[4.2, 7.2, 0.2]} mat="walnut" tint="#7a6250" bevel={0.01} cast={false} />
      <Blocks at={posts} size={[0.24, 7.2, 0.26]} mat="walnut" tint="#4d3c30" />
      <Block mat="walnut" tint="#5b4838" size={[LENGTH + 26, 0.22, 0.44]} position={[MID, 3.66, WALL + 0.14]} />
      <Block mat="brass" size={[LENGTH + 26, 0.05, 0.06]} position={[MID, 3.5, WALL + 0.34]} cast={false} />

      {/* chemicals, on a shelf between two machines */}
      {STATIONS.map((s) => (
        <group key={s}>
          <Block mat="walnut" tint="#6b5341" size={[11, 0.14, 1.1]} position={[s + 14, 4.28, WALL + 0.8]} />
          <ViewingBox position={[s + 11.4, 7.1, WALL + 0.3]} width={4.4} height={2.5} />
          <Safelight position={[s - 9.4, 6.5, WALL + 0.3]} />
        </group>
      ))}
      {bottles.map((b, i) => (
        <Many key={i} at={b} geometry={bottle} mat="ceramic" tint={['#7a3c14', '#8a8f86', '#3a2413'][i]} />
      ))}
      <Many at={caps} geometry={cap} mat="plastic" tint="#17191d" />

      {/* the rail everything travels on */}
      {/* it stops where the building stands, and goes on behind it */}
      {([[BENCH.x0 - 6, STATIONS[2] - 7.6], [STATIONS[2] + 2.75, BENCH.x1 + 4]] as const).map(([a, b]) => (
        <group key={a} position={[(a + b) / 2, BEAM.y, BEAM.z]}>
          <Block mat="blackSteel" size={[b - a, 0.2, 0.26]} bevel={0.04} />
          <Block mat="steel" size={[b - a, 0.06, 0.42]} position={[0, -0.11, 0]} cast={false} />
        </group>
      ))}
      <Many at={hangers} geometry={rod} mat="blackSteel" />
      {SIGNS.map(([title, line], i) => (
        <group key={title} position={[STATIONS[i] + [0.4, 0.4, 6.8][i], [7.95, 7.9, 7.8][i], WALL + 0.2]} scale={1.2}>
          <Sign position={[0, 0, 0]} title={title} line={line} />
        </group>
      ))}
    </group>
  );
}
