import { useMemo } from 'react';
import { Block, Sign } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { rng } from '../../../../platform/three/textures.ts';
import { SUN_FROM, sunWindowAt } from '../archive/light.ts';
import { Beam, Rows, Stand, SunWindow, TallWindow, type At } from '../archive/parts.tsx';
import { FLOOR, PLACES, SORTING_KEEPSAKES } from './layout.ts';

const WALL = -9.2;
const LONG = FLOOR.x1 - FLOOR.x0;
const MID = (FLOOR.x0 + FLOOR.x1) / 2;
const CRATES = ['#e6c08c', '#cfa670', '#f0cf9e', '#b9925f'];
const SIGNS = [
  ['分拣一处　两份并成一份', '每次只看最前面的两条'],
  ['分拣二处　按余数进桶', '算一下，就知道在哪个桶'],
] as const;

const beams: readonly [V3, V3, number][] = [
  [[-9.5, 12, -6], [-2, 0, -6], 2.2],
  [[-3, 12, -6.5], [5, 0, -6.5], 1.6],
];

/** Pressed brick below, whitewash above, and goods on racks between the steel columns. */
function Wall() {
  const { bricks, shades, crates, tints, tags, shelves, columns } = useMemo(() => {
    const r = rng(77);
    const b: At[] = [], s: string[] = [], c: At[] = [], t: string[] = [], g: At[] = [], h: At[] = [], p: At[] = [];
    for (let row = 0; row < 7; row += 1)
      for (let x = FLOOR.x0 - 4 + (row % 2) * 0.5; x < FLOOR.x1 + 4; x += 1.0) {
        b.push([x, 0.24 + row * 0.42, WALL + 0.1]);
        s.push(['#b98468', '#c2917a', '#ab7a63', '#bd8b70'][Math.floor(r() * 4)]);
      }
    for (let x = FLOOR.x0; x <= FLOOR.x1; x += 9) p.push([x - 0.5, 6, WALL + 0.5]);
    for (const y of [3.25, 5.1]) {
      h.push([MID, y, WALL + 1.0]);
      for (let x = FLOOR.x0; x < FLOOR.x1; x += 1.18 + r() * 0.5) {
        if (r() < 0.2) continue;
        const wide = 0.9 + r() * 0.2;
        c.push([x, y + 0.56, WALL + 1.0, (r() - 0.5) * 0.12]);
        t.push(CRATES[Math.floor(r() * 4)]);
        g.push([x, y + 0.56, WALL + 1.0 + 0.52]);
        if (r() > 1 - wide * 0.2) {
          c.push([x + 0.1, y + 1.4, WALL + 0.9, (r() - 0.5) * 0.3]);
          t.push(CRATES[Math.floor(r() * 4)]);
        }
      }
    }
    return { bricks: b, shades: s, crates: c, tints: t, tags: g, shelves: h, columns: p };
  }, []);
  return (
    <group>
      <mesh position={[MID, 8, WALL]} receiveShadow>
        <planeGeometry args={[LONG + 40, 22]} />
        <meshStandardMaterial color="#d6ccb2" roughness={0.95} />
      </mesh>
      <Rows at={bricks} size={[0.97, 0.39, 0.2]} mat="paper" tint="#ffffff" tints={shades} bevel={0.03} cast={false} />
      <Block mat="granite" tint="#cfc4ac" size={[LONG + 20, 0.2, 0.5]} position={[MID, 3.05, WALL + 0.2]} bevel={0.05} cast={false} />
      <Rows at={shelves} size={[LONG + 12, 0.12, 1.3]} mat="enamel" tint="#5d7f86" bevel={0.03} />
      <Rows at={crates} size={[0.96, 0.9, 0.96]} mat="beech" tint="#ffffff" tints={tints} bevel={0.05} />
      <Rows at={tags} size={[0.5, 0.3, 0.03]} mat="paper" tint="#efe3c4" bevel={0.01} cast={false} />
      <Rows at={columns} size={[0.42, 12, 0.42]} mat="enamel" tint="#46636a" bevel={0.06} />
    </group>
  );
}

export function Sorting() {
  const slabs = useMemo(() => {
    const out: At[] = [];
    for (let x = FLOOR.x0; x < FLOOR.x1; x += 3.02) for (let z = FLOOR.z0 + 1; z < FLOOR.z1; z += 2.32) out.push([x + 1.5, -0.1, z]);
    return out;
  }, []);
  return (
    <group>
      <Rows at={slabs} size={[3, 0.2, 2.3]} mat="granite" tint="#b7a78c" bevel={0.03} cast={false} />
      <Block mat="granite" tint="#8f8269" size={[LONG, 0.5, 0.4]} position={[MID, -0.2, FLOOR.z1 + 0.1]} bevel={0.1} />
      <Wall />
      <Stand {...SORTING_KEEPSAKES.arrive} />
      {PLACES.map((x, i) => (
        <group key={x} position={[x, 0, 0]}>
          {[-8, -0.6, 6.8].map((w) => (
            <TallWindow key={w} position={[w, 10.4, WALL + 0.3]} width={3.4} height={5} />
          ))}
          <group position={[i ? 5.4 : 0.4, 5.4, WALL + 2.4]} scale={1.04}>
            <Sign position={[0, 0, 0]} title={SIGNS[i][0]} line={SIGNS[i][1]} width={4.9} />
          </group>
          {/* a factory lamp on its rod */}
          <group position={[8.4, 6.2, -2.4]}>
            <mesh material={material('blackSteel')} position={[0, 3, 0]}>
              <cylinderGeometry args={[0.04, 0.04, 6, 10]} />
            </mesh>
            <mesh material={material('enamel', '#3f6a5c')} position={[0, -0.1, 0]} castShadow>
              <coneGeometry args={[1, 0.62, 40, 1, true]} />
            </mesh>
          </group>
          {beams.map(([a, b, w], k) => (
            <Beam key={k} from={a} to={b} width={w} />
          ))}
          <SunWindow position={[sunWindowAt(0)[0], sunWindowAt(0)[1], sunWindowAt(0)[2]]} look={[sunWindowAt(0)[0] + SUN_FROM[0], sunWindowAt(0)[1] + SUN_FROM[1], sunWindowAt(0)[2] + SUN_FROM[2]]} />
        </group>
      ))}
    </group>
  );
}
