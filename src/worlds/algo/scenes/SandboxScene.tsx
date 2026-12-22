import type { LevelViewProps } from '../../../platform/contracts.ts';
import { Block } from '../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import { material } from '../../../platform/three/kit/materials.ts';
import { ALGO_NAME, arrayAt, runOf, type SandboxAction, type SandboxState } from '../levels/sandboxRuntime.ts';
import { Glide, Plate } from './archive/parts.tsx';
import { Hall } from './hall/Hall.tsx';
import { PLACES } from './hall/layout.ts';

/*
 * The player's own numbers as posts on the reading table, each as tall as its value. A search
 * sinks everything that is out of play; the sort lets two posts change places.
 */

const DX = 0.82;
const TALL = 3.4;
const Z = -0.4;

export function SandboxScene({ state }: LevelViewProps<SandboxState, SandboxAction>) {
  const run = runOf(state);
  const cursor = Math.min(state.cursor, run.events.length);
  const ev = cursor > 0 ? run.events[cursor - 1] : null;
  const a = arrayAt(state, run.events, cursor);
  const max = Math.max(1, ...a);
  const x = (i: number) => (i - (a.length - 1) / 2) * DX;
  const live = (i: number) => (ev?.kind === 'probe' ? i >= ev.lo && i <= ev.hi : true);
  const hot = new Set<number>(ev?.kind === 'probe' || ev?.kind === 'found' ? [ev.index] : ev?.kind === 'compare' ? [ev.j - 1, ev.j] : ev?.kind === 'swap' ? [ev.i, ev.j] : []);
  const sorted = ev?.kind === 'pass' ? ev.pass : -1;
  // equal numbers are told apart by counting them from the left
  const seen = new Map<number, number>();
  const probe = ev?.kind === 'probe' || ev?.kind === 'found' ? ev.index : null;
  return (
    <group>
      <Hall />
      <group position={[PLACES[1] + 1.1, 0, 0]}>
        <Block mat="walnut" tint="#a08468" size={[Math.max(2, a.length) * DX + 0.8, 0.3, 1.5]} position={[0, 0.15, Z]} bevel={0.07} />
        {a.map((v, i) => {
          const copy = seen.get(v) ?? 0;
          seen.set(v, copy + 1);
          const h = 0.6 + (v / max) * TALL;
          const found = ev?.kind === 'found' && ev.index === i;
          const tint = found ? '#9fce86' : hot.has(i) ? '#f2c65c' : i <= sorted ? '#a9c7a6' : live(i) ? '#e2c89a' : '#9c8a6e';
          return (
            <Glide key={`${v}-${copy}`} at={[x(i), 0.3 + h / 2 - (live(i) ? 0 : h * 0.55), Z + (hot.has(i) ? 0.3 : 0)]} rate={8}>
              <Block mat="beech" tint={tint} size={[0.66, h, 0.66]} bevel={0.05} />
              <Block mat="brass" size={[0.7, 0.1, 0.7]} position={[0, h / 2, 0]} bevel={0.03} />
              <Engraving text={String(v)} height={0.46} weight={700} color="#1d1208" position={[0, h / 2 - 0.34, 0.34]} />
            </Glide>
          );
        })}
        {probe !== null ? (
          <Glide at={[x(probe), 1.5 + (a[probe] / max) * TALL, Z + 0.3]} rate={9}>
            <mesh material={material('brass', '#ffdf9a')} rotation={[Math.PI, 0, 0]} castShadow>
              <coneGeometry args={[0.18, 0.5, 24]} />
            </mesh>
          </Glide>
        ) : null}
        <Plate text={`${ALGO_NAME[state.algo]}：${a.length ? (ev ? ev.note : '按播放，一步步看它怎么走。') : '先在下面写几个数。'}`} height={0.5} width={10.4} position={[0, 0.2, 2.9]} rotation={[-0.8, 0, 0]} />
      </group>
    </group>
  );
}
