import { useMemo } from 'react';
import { Block, Sign } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { rng } from '../../../../platform/three/textures.ts';
import { SUN_FROM, sunWindowAt } from '../archive/light.ts';
import { Beam, Lamp, Rows, SunWindow, TallWindow, type At } from '../archive/parts.tsx';
import { VAULT_KEEPSAKES } from './layout.ts';

const GREEN = '#5f7a66';
const SPINES = ['#d8c8a0', '#c7b283', '#b9a06a', '#8f6f48', '#a9b29a', '#c98f6a', '#7f8f94'];

/** One end of a rolling stack: enamelled steel, a brass handwheel, a card with what is inside. */
function RollingStack({ x, z, open }: { x: number; z: number; open: number }) {
  return (
    <group position={[x, 0, z]}>
      <Block mat="enamel" tint={GREEN} size={[1.5, 6.4, 4]} position={[0, 3.2, -2]} bevel={0.06} />
      <Block mat="enamel" tint="#8ba08c" size={[1.24, 5.9, 0.05]} position={[0, 3.25, 0.01]} bevel={0.02} cast={false} />
      <Block mat="blackSteel" size={[1.56, 0.3, 4.1]} position={[0, 0.15, -2]} bevel={0.04} />
      <group position={[0, 2.1, 0.26]} rotation={[0, 0, open]}>
        <mesh material={material('brass')} castShadow>
          <torusGeometry args={[0.46, 0.05, 14, 48]} />
        </mesh>
        {[0, 1, 2].map((k) => (
          <group key={k} rotation={[0, 0, (k * Math.PI * 2) / 3]}>
            <Block mat="brass" size={[0.06, 0.46, 0.05]} position={[0, 0.23, 0]} bevel={0.02} />
          </group>
        ))}
        <mesh material={material('blackSteel')} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.1, 0.12, 0.3, 24]} />
        </mesh>
      </group>
      <Block mat="brass" size={[0.86, 0.5, 0.05]} position={[0, 4.6, 0.05]} bevel={0.02} cast={false} />
      <Block mat="paper" tint="#efe3c4" size={[0.74, 0.38, 0.03]} position={[0, 4.6, 0.07]} bevel={0.01} cast={false} />
    </group>
  );
}

/** Pigeonholes to the ceiling, each with its rolls and folders. */
function Pigeonholes() {
  const { uprights, boards, rolls, folders, tints, tones } = useMemo(() => {
    const u: At[] = [], b: At[] = [], r: At[] = [], f: At[] = [], t: string[] = [], c: string[] = [];
    const rand = rng(23);
    for (let i = 0; i <= 11; i += 1) u.push([-6.6 + i * 1.24, 3.3, -8.4]);
    for (let j = 0; j <= 8; j += 1) b.push([0.2, 0.1 + j * 0.86, -8.4]);
    for (let i = 0; i < 11; i += 1)
      for (let j = 0; j < 8; j += 1) {
        const x = -6.0 + i * 1.24, y = 0.17 + j * 0.86;
        const kind = rand();
        if (kind < 0.16) continue;
        if (kind < 0.5)
          for (let k = 0; k < 4 + Math.floor(rand() * 3); k += 1) {
            r.push([x - 0.36 + (k % 4) * 0.22 + (k > 3 ? 0.11 : 0), y + 0.1 + (k > 3 ? 0.19 : 0), -8.0 + rand() * 0.16]);
            t.push(SPINES[Math.floor(rand() * 3)]);
          }
        else
          for (let k = 0, w = 0; w < 0.95 && k < 9; k += 1) {
            const s = 0.09 + rand() * 0.06;
            f.push([x - 0.46 + w, y + 0.34, -8.1, 0, 0, rand() > 0.86 ? -0.13 : 0]);
            c.push(SPINES[Math.floor(rand() * SPINES.length)]);
            w += s + 0.02;
          }
      }
    return { uprights: u, boards: b, rolls: r, folders: f, tints: t, tones: c };
  }, []);
  return (
    <group>
      <Block mat="walnut" tint="#7a5c42" size={[14, 7.2, 0.2]} position={[0.2, 3.5, -9.0]} bevel={0.04} cast={false} />
      <Rows at={uprights} size={[0.09, 6.9, 1.1]} mat="walnut" tint="#a08468" bevel={0.02} />
      <Rows at={boards} size={[13.8, 0.09, 1.1]} mat="walnut" tint="#a08468" bevel={0.02} />
      <Rows at={rolls} size={[0.19, 0.19, 0.9]} mat="paper" tint="#ffffff" tints={tints} bevel={0.09} cast={false} />
      <Rows at={folders} size={[0.1, 0.66, 0.72]} mat="paper" tint="#ffffff" tints={tones} bevel={0.02} cast={false} />
      <Block mat="walnut" tint="#c2a688" size={[14.4, 0.3, 1.5]} position={[0.2, 7.06, -8.4]} bevel={0.08} />
    </group>
  );
}

const beams: readonly [V3, V3, number][] = [
  [[-9, 12, -5.5], [-1.5, 0, -5.5], 2.2],
  [[-3.5, 12, -6], [4, 0, -6], 1.6],
];

export function Vault() {
  const boards = useMemo(() => {
    const out: At[] = [];
    for (let i = 0; i < 26; i += 1) for (let k = 0; k < 3; k += 1) out.push([-16 + (i % 2) * 2.2 + k * 14, -0.1, 8.2 - i * 0.86]);
    return out;
  }, []);
  return (
    <group>
      <Rows at={boards} size={[13.98, 0.2, 0.85]} mat="walnut" tint="#a58c70" bevel={0.015} cast={false} />
      <Block mat="walnut" tint="#a58a70" size={[48, 0.6, 0.36]} position={[2, -0.22, 8.8]} bevel={0.1} />
      <mesh position={[2, 9, -9.4]} receiveShadow>
        <planeGeometry args={[60, 20]} />
        <meshStandardMaterial color="#b9c0a4" roughness={0.95} />
      </mesh>
      <Pigeonholes />
      {[-13.4, -11.8, -9.0].map((x, i) => (
        <RollingStack key={x} x={x} z={-4.6 + i * 0.12} open={i * 0.7} />
      ))}
      {[9.2, 10.8, 13.2].map((x, i) => (
        <RollingStack key={x} x={x} z={-4.4 - i * 0.1} open={1.1 - i * 0.5} />
      ))}
      {/* the rails they roll on */}
      {[-5.4, -7.6].map((z) => (
        <Block key={z} mat="steel" size={[46, 0.05, 0.12]} position={[2, 0.02, z]} bevel={0.01} cast={false} />
      ))}
      {[-7.4, -0.2, 7.0].map((x) => (
        <TallWindow key={x} position={[x, 10.2, -9.1]} width={3.4} height={5} />
      ))}
      <group position={[5.7, 5.5, -7.6]} scale={1.06}>
        <Sign position={[0, 0, 0]} title="书库　同一片格子" line="排成表、串成链、长成树" width={4.7} />
      </group>
      {/* what came with you stands below; what you will take away above */}
      <group position={[VAULT_KEEPSAKES.arrive.position[0], 0, VAULT_KEEPSAKES.arrive.position[2]]} rotation={[0, 0.3, 0]}>
        <Block mat="walnut" tint="#a08468" size={[3.9, 0.5, 1.7]} position={[0, 0.25, 0]} bevel={0.07} />
        <Block mat="walnut" tint="#a08468" size={[3.9, 0.12, 1.5]} position={[0, 3.36, -0.4]} bevel={0.04} />
        {[-1.86, 1.86].map((x) => (
          <Block key={x} mat="walnut" tint="#8d6f52" size={[0.14, 3.4, 1.3]} position={[x, 1.7, -0.5]} bevel={0.04} />
        ))}
      </group>
      <Lamp position={[8.9, 0, -2.4]} scale={1.4} />
      {beams.map(([a, b, w], k) => (
        <Beam key={k} from={a} to={b} width={w} />
      ))}
      <SunWindow position={[sunWindowAt(0)[0], sunWindowAt(0)[1], sunWindowAt(0)[2]]} look={[sunWindowAt(0)[0] + SUN_FROM[0], sunWindowAt(0)[1] + SUN_FROM[1], sunWindowAt(0)[2] + SUN_FROM[2]]} />
    </group>
  );
}
