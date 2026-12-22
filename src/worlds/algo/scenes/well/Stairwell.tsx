import { useMemo } from 'react';
import * as THREE from 'three';
import { Block, Sign } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { rng } from '../../../../platform/three/textures.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { Beam, Lamp, Rows, Stand, SunWindow, TallWindow, type At } from '../archive/parts.tsx';
import { SUN_FROM, sunWindowAt } from '../archive/light.ts';
import { FLOOR, PLACES, WELL_KEEPSAKES } from './layout.ts';

/** Centre and radius of the round shaft behind a place. */
const SHAFT = { z: -1.6, r: 11.6 } as const;
const STEPS = 46;
const RISE = 0.235;
const INNER = 8.6;
const BOOKS = ['#7a3b2a', '#3c5a4a', '#8b6a34', '#2f4a5e', '#6b2f38', '#5b4a35', '#a07c42'];
const SIGNS = [
  ['第一层　一层压一层', '先压上去的，最后才拿走'],
  ['第二层　栈和队列', '一个从顶上拿，一个从头上拿'],
] as const;

const ledge = new THREE.LatheGeometry([[SHAFT.r - 0.86, 0], [SHAFT.r, 0], [SHAFT.r, 0.1], [SHAFT.r - 0.86, 0.1], [SHAFT.r - 0.86, 0]].map(([x, y]) => new THREE.Vector2(x, y)), 96, Math.PI / 2, Math.PI);
/** Angle of a stair, from the left front, round the back, to the right front. */
const stair = (i: number, flip: number) => Math.PI + (flip > 0 ? 0.12 + (i / STEPS) * (Math.PI - 0.24) : Math.PI - 0.12 - (i / STEPS) * (Math.PI - 0.24));

function Shaft({ flip }: { flip: number }) {
  const { treads, posts, books, tints, rail, stringer } = useMemo(() => {
    const t: At[] = [], p: At[] = [], b: At[] = [], c: string[] = [];
    const rails: THREE.Vector3[] = [], under: THREE.Vector3[] = [];
    for (let i = 0; i < STEPS; i += 1) {
      const a = stair(i, flip);
      const y = 0.2 + i * RISE;
      t.push([Math.cos(a) * (INNER + 1.05), y, Math.sin(a) * (INNER + 1.05), -a]);
      p.push([Math.cos(a) * INNER, y + 0.6, Math.sin(a) * INNER, -a]);
      rails.push(new THREE.Vector3(Math.cos(a) * INNER, y + 1.2, Math.sin(a) * INNER));
      under.push(new THREE.Vector3(Math.cos(a) * INNER, y - 0.12, Math.sin(a) * INNER));
    }
    const r = rng(flip > 0 ? 5 : 11);
    for (let row = 0; row < 7; row += 1)
      for (let a = Math.PI + 0.06; a < Math.PI * 2 - 0.06; a += 0.019 + r() * 0.012) {
        const y = 0.75 + row * 1.32;
        // the stair runs in front of the shelves; no books where nobody could reach them
        if (Math.sin(a * 23 + row * 2.1) > 0.72) continue;
        b.push([Math.cos(a) * (SHAFT.r - 0.42), y + r() * 0.05, Math.sin(a) * (SHAFT.r - 0.42), -a + Math.PI / 2]);
        c.push(BOOKS[Math.floor(r() * BOOKS.length)]);
      }
    const curve = (pts: THREE.Vector3[]) => new THREE.CatmullRomCurve3(pts);
    return { treads: t, posts: p, books: b, tints: c, rail: new THREE.TubeGeometry(curve(rails), 220, 0.055, 12), stringer: new THREE.TubeGeometry(curve(under), 220, 0.13, 8) };
  }, [flip]);
  const shelves = useMemo(() => Array.from({ length: 8 }, (_, i) => 0.16 + i * 1.32), []);
  return (
    <group position={[0.4, 0, SHAFT.z]}>
      <mesh receiveShadow position={[0, 7, 0]}>
        <cylinderGeometry args={[SHAFT.r + 0.1, SHAFT.r + 0.1, 18, 96, 1, true, Math.PI / 2, Math.PI]} />
        <meshStandardMaterial color="#5a4330" roughness={0.85} side={THREE.BackSide} />
      </mesh>
      {shelves.map((y) => (
        <mesh key={y} geometry={ledge} position={[0, y, 0]} receiveShadow castShadow material={material('walnut', '#c2a688')} />
      ))}
      <Rows at={books} size={[0.19, 0.98, 0.6]} mat="plastic" tint="#ffffff" tints={tints} bevel={0.03} cast={false} />
      <Rows at={treads} size={[2.2, 0.09, 0.66]} mat="beech" tint="#a88a6a" bevel={0.03} />
      <Rows at={posts} size={[0.05, 1.2, 0.05]} mat="iron" tint="#2b2620" bevel={0.015} />
      <mesh geometry={rail} material={material('brass')} castShadow />
      <mesh geometry={stringer} material={material('iron', '#2f2922')} castShadow />
    </group>
  );
}

const beams: readonly [V3, V3, number][] = [
  [[-9, 12, -5.5], [-1.5, 0, -5.5], 2.4],
  [[-4, 12, -6], [3.5, 0, -6], 1.7],
  [[2, 12, -6.5], [9, 0, -6.5], 2.2],
];

/** The stairwell of the archive: shelves all the way round, an iron stair, stone underfoot. */
export function Stairwell() {
  const { tiles, tones } = useMemo(() => {
    const t: At[] = [], c: string[] = [];
    const r = rng(3);
    const s = 2.35;
    for (let x = FLOOR.x0; x < FLOOR.x1; x += s)
      for (let z = FLOOR.z1; z > FLOOR.z0; z -= s) {
        t.push([x + s / 2, -0.1, z - s / 2]);
        const dark = (Math.round((x - FLOOR.x0) / s) + Math.round((FLOOR.z1 - z) / s)) % 2;
        const k = 0.94 + r() * 0.06;
        c.push(`#${new THREE.Color(dark ? '#7f8a7c' : '#c4b797').multiplyScalar(k).getHexString()}`);
      }
    return { tiles: t, tones: c };
  }, []);
  return (
    <group>
      <Rows at={tiles} size={[2.34, 0.2, 2.34]} mat="ceramic" tint="#ffffff" tints={tones} bevel={0.02} cast={false} />
      <Block mat="walnut" tint="#a58a70" size={[FLOOR.x1 - FLOOR.x0 + 2, 0.6, 0.36]} position={[(FLOOR.x0 + FLOOR.x1) / 2, -0.22, FLOOR.z1 + 0.18]} bevel={0.1} />
      {[-13, 13.5, 40].map((x) => (
        <group key={x} position={[x, 0, -5.4]}>
          <Block mat="walnut" tint="#8d6f52" size={[3.0, 16, 3.4]} position={[0, 8, 0]} bevel={0.14} />
          <Block mat="walnut" tint="#a08468" size={[3.4, 0.7, 3.8]} position={[0, 0.35, 0]} bevel={0.12} />
          <TallWindow position={[0, 8.6, 1.76]} width={1.8} height={5.4} />
        </group>
      ))}
      <Stand {...WELL_KEEPSAKES.arrive} />
      {PLACES.map((x, i) => (
        <group key={x} position={[x, 0, 0]}>
          <Shaft flip={i ? -1 : 1} />
          <group position={[i ? -2.6 : 6.3, 3.6, -7.4]} scale={1.12}>
            <Sign position={[0, 0, 0]} title={SIGNS[i][0]} line={SIGNS[i][1]} width={4.9} />
          </group>
          <Lamp position={[8.6, 0, -1.6]} scale={1.4} />
          {beams.map(([a, b, w], k) => (
            <Beam key={k} from={a} to={b} width={w} />
          ))}
          <SunWindow position={[sunWindowAt(0)[0], sunWindowAt(0)[1], sunWindowAt(0)[2]]} look={[sunWindowAt(0)[0] + SUN_FROM[0], sunWindowAt(0)[1] + SUN_FROM[1], sunWindowAt(0)[2] + SUN_FROM[2]]} />
        </group>
      ))}
    </group>
  );
}
