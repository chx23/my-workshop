import { useMemo } from 'react';
import { Block, Sign } from '../../../../platform/three/kit/displays.tsx';
import { rng } from '../../../../platform/three/textures.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { Beam, Lamp, Rows, Stand, SunWindow, TallWindow, type At } from '../archive/parts.tsx';
import { SUN_FROM, sunWindowAt } from '../archive/light.ts';
import { HALL_KEEPSAKES, PLACES, TABLE, WALL_Z } from './layout.ts';

const LENGTH = TABLE.x1 - TABLE.x0;
const MID = (TABLE.x0 + TABLE.x1) / 2;
const SIGNS = [
  ['第一处　说清步骤', '先判断，还是先动手'],
  ['第二处　找人', '一张张翻，或从正中间抽'],
  ['第三处　排好', '每次抽一张，插进排好的那段'],
  ['第四处　画成地形', '数据变多，步数怎样长'],
] as const;

const BOOKS = ['#7a3b2a', '#3c5a4a', '#8b6a34', '#2f4a5e', '#6b2f38', '#5b4a35', '#a07c42'];

/** Card cabinets: a brass label frame and a cup pull on every drawer. */
function Cabinets() {
  const { drawers, labels, pulls, books, tints } = useMemo(() => {
    const d: At[] = [], l: At[] = [], p: At[] = [], b: At[] = [], t: string[] = [];
    const r = rng(41);
    for (let x = TABLE.x0 - 10; x < TABLE.x1 + 12; x += 1.62)
      for (let row = 0; row < 7; row += 1) {
        const y = -1.2 + row * 0.78;
        // a drawer here and there was not pushed home
        const signed = row > 3 && PLACES.some((s) => Math.abs(x - s - 1.4) < 7);
        const z = WALL_Z + 1.02 + (r() > 0.93 && !signed ? 0.16 + r() * 0.35 : 0);
        d.push([x, y, z]);
        l.push([x, y + 0.13, z + 0.3]);
        p.push([x, y - 0.19, z + 0.33]);
      }
    for (let x = TABLE.x0 - 10; x < TABLE.x1 + 12; x += 0.2 + r() * 0.16) {
      if (Math.sin(x * 0.63) > 0.25) continue;
      b.push([x, 4.75 + r() * 0.12, WALL_Z + 0.75, 0, 0, r() > 0.9 ? 0.16 : 0]);
      t.push(BOOKS[Math.floor(r() * BOOKS.length)]);
    }
    return { drawers: d, labels: l, pulls: p, books: b, tints: t };
  }, []);
  return (
    <group>
      <Block mat="walnut" tint="#a08468" size={[LENGTH + 26, 5.9, 1.2]} position={[MID, 1.12, WALL_Z + 0.4]} bevel={0.05} />
      <Rows at={drawers} size={[1.52, 0.7, 0.6]} mat="beech" tint="#a88a6a" bevel={0.05} />
      <Rows at={labels} size={[0.74, 0.26, 0.03]} mat="paper" tint="#efe3c4" bevel={0.01} cast={false} />
      <Rows at={pulls} size={[0.34, 0.12, 0.14]} mat="brass" bevel={0.05} />
      <Block mat="walnut" tint="#c2a688" size={[LENGTH + 26, 0.24, 1.7]} position={[MID, 4.2, WALL_Z + 0.6]} bevel={0.07} />
      <Block mat="brass" size={[LENGTH + 26, 0.07, 0.07]} position={[MID, 3.98, WALL_Z + 1.52]} bevel={0.02} cast={false} />
      <Rows at={books} size={[0.18, 0.92, 0.7]} mat="plastic" tint="#ffffff" tints={tints} bevel={0.03} cast={false} />
    </group>
  );
}

function Ladder({ x }: { x: number }) {
  const rungs = useMemo(() => Array.from({ length: 9 }, (_, i): At => [0, -2 + i * 0.72, -i * 0.118]), []);
  return (
    <group position={[x, 0.4, WALL_Z + 2.6]}>
      {[-0.42, 0.42].map((s) => (
        <Block key={s} mat="beech" tint="#c79a66" size={[0.1, 7, 0.14]} position={[s, 0.9, -0.44]} rotation={[-0.163, 0, 0]} bevel={0.03} />
      ))}
      <Rows at={rungs} size={[0.84, 0.07, 0.16]} mat="beech" tint="#b98c5a" bevel={0.02} />
    </group>
  );
}

const beams: readonly [V3, V3, number][] = [
  [[-9.5, 11.5, -5.5], [-1.5, 0, -5.5], 2.6],
  [[-4.5, 11.5, -6], [3.5, 0, -6], 1.8],
  [[1.5, 11.5, -6.5], [9, 0, -6.5], 2.4],
];

export function Hall() {
  const planks = useMemo(() => {
    const n = 5;
    const d = (TABLE.z1 - TABLE.z0) / n;
    return Array.from({ length: Math.ceil(LENGTH / 9) * n }, (_, i): At => [TABLE.x0 + 4.5 + Math.floor(i / n) * 9 + (i % 2) * 1.6, -0.2, TABLE.z0 + (i % n + 0.5) * d]);
  }, []);
  return (
    <group>
      <Rows at={planks} size={[8.98, 0.4, (TABLE.z1 - TABLE.z0) / 5 - 0.012]} mat="beech" tint="#b9a184" bevel={0.02} cast={false} />
      <Block mat="beech" tint="#8d7658" size={[LENGTH, 0.3, TABLE.z1 - TABLE.z0]} position={[MID, -0.17, (TABLE.z0 + TABLE.z1) / 2]} cast={false} />
      <Block mat="walnut" tint="#a58a70" size={[LENGTH + 2, 0.6, 0.36]} position={[MID, -0.22, TABLE.z1 + 0.18]} bevel={0.1} />
      <Block mat="walnut" tint="#8a6242" size={[LENGTH + 2, 0.5, 0.3]} position={[MID, -0.2, TABLE.z0 - 0.15]} bevel={0.1} />
      <mesh position={[MID, -4.4, -6]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[LENGTH + 40, 14]} />
        <meshStandardMaterial color="#5c422c" roughness={0.6} />
      </mesh>
      <mesh position={[MID, 9, WALL_Z]} receiveShadow>
        <planeGeometry args={[LENGTH + 40, 16]} />
        <meshStandardMaterial color="#d8c6a0" roughness={0.95} />
      </mesh>
      <Cabinets />
      {Array.from({ length: 15 }, (_, i) => (
        <TallWindow key={i} position={[TABLE.x0 - 4 + i * 8.4, 9.2, WALL_Z + 0.25]} width={3.2} height={7} />
      ))}
      {/* a box lifts what was carried in over the script stand */}
      <Stand {...HALL_KEEPSAKES.arrive} />
      {PLACES.map((x, i) => (
        <group key={x} position={[x, 0, 0]}>
          {/* at the fourth place beside the terrain, which grows tall enough to hide what hangs behind it */}
          <group position={[i === 3 ? -8.4 : -1.2, i === 2 ? 3.95 : 3.1, WALL_Z + 1.62]} scale={i === 3 ? 1.22 : 1.15}>
            <Sign position={[0, 0, 0]} title={SIGNS[i][0]} line={SIGNS[i][1]} />
          </group>
          <Ladder x={7.6} />
          <Lamp position={[i === 3 ? -9 : 8.4, 0, -2.6]} scale={1.5} />
          {beams.map(([a, b, w], k) => (
            <Beam key={k} from={a} to={b} width={w} />
          ))}
          <SunWindow position={[sunWindowAt(0)[0], sunWindowAt(0)[1], sunWindowAt(0)[2]]} look={[sunWindowAt(0)[0] + SUN_FROM[0], sunWindowAt(0)[1] + SUN_FROM[1], sunWindowAt(0)[2] + SUN_FROM[2]]} />
        </group>
      ))}
    </group>
  );
}
