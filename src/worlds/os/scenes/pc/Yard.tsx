import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { Halo, useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Carry, type Dock } from '../../../../platform/three/kit/handling.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { PSTATE_NAMES, TRANSITIONS, type DrillMove, type PState, type TransitionName } from '../../engine/process.ts';
import { O02_PIDS, type O02Action, type O02State } from '../../levels/O02.runtime.ts';
import { ribbonGeometry, useClock } from '../parts.tsx';
import { PADS, PAD_IDS, PAD_TOP, ROUTES, STICK_Z } from './layout.ts';
import { chipX } from './Memory.tsx';
import { born, discovered } from './pcMath.ts';
import { Robot } from '../Robot.tsx';

const NAMES = Object.keys(ROUTES) as TransitionName[];
const ribbons = Object.fromEntries(NAMES.map((n) => [n, ribbonGeometry(ROUTES[n].path, 0.13)])) as Record<TransitionName, THREE.BufferGeometry>;
const DOCKS: readonly Dock[] = PAD_IDS.map((id) => ({ id, at: PADS[id].at, radius: Math.max(...PADS[id].size) * 0.55 }));

/** A transition appears on the board the first time the player makes it. */
function Route({ name, known, fresh }: { name: TransitionName; known: boolean; fresh: boolean }) {
  const k = useSpring(known ? 1 : 0, 90, 14);
  const group = useRef<THREE.Group>(null);
  const paint = useRef<THREE.MeshBasicMaterial>(null);
  const [cold, warm] = useMemo(() => [new THREE.Color('#c08a3a'), new THREE.Color('#ffd98c')], []);
  const heat = useSpring(fresh ? 1 : 0, 30, 10);
  useFrame(() => {
    group.current!.visible = k.current > 0.02;
    group.current!.scale.y = Math.max(0.01, k.current);
    paint.current!.color.copy(cold).lerp(warm, heat.current).multiplyScalar(Math.min(1, k.current));
  });
  const [lx, lz] = ROUTES[name].label;
  const text = TRANSITIONS[name].label;
  return (
    <group ref={group} visible={false}>
      <mesh geometry={ribbons[name]} position={[0, 0.03, 0]}>
        <meshBasicMaterial ref={paint} toneMapped={false} />
      </mesh>
      <group position={[lx, 0.2, lz]} rotation={[-0.75, 0, 0]}>
        <Block mat="paper" tint="#d9caa6" size={[0.3 + text.length * 0.285, 0.42, 0.04]} bevel={0.02} />
        <Engraving text={text} weight={700} height={0.36} color="#20150a" position={[0, 0, 0.026]} />
      </group>
    </group>
  );
}

/** What stands on each place, apart from the processor, which is a machine of its own. */
function PadBody({ id }: { id: PState }) {
  const [w, d] = PADS[id].size;
  if (id === 'new')
    return (
      <group>
        <Block mat="ceramic" tint="#e8e2d2" size={[w, 0.2, d]} position={[0, 0.1, 0]} bevel={0.08} />
        <Block mat="rubber" tint="#2b3138" size={[w - 0.34, 0.02, d - 0.34]} position={[0, 0.2, 0]} bevel={0.01} cast={false} />
      </group>
    );
  if (id === 'ready')
    return (
      <group>
        <Block mat="ceramic" tint="#e8e2d2" size={[w, 0.24, 0.94]} position={[0, 0.12, 0.05]} bevel={0.06} />
        <Block mat="ceramic" tint="#cfc7b3" size={[w, 0.5, 0.2]} position={[0, 0.25, -0.52]} bevel={0.05} />
        {[-1.2, 0, 1.2].map((x) => (
          <Block key={x} mat="rubber" tint="#22272c" size={[0.98, 0.02, 0.66]} position={[x, 0.24, 0.05]} bevel={0.01} cast={false} />
        ))}
        {[-0.6, 0.6].map((x) => (
          <Block key={x} mat="brass" size={[0.06, 0.12, 0.8]} position={[x, 0.28, 0.05]} bevel={0.02} />
        ))}
      </group>
    );
  if (id === 'waiting')
    return (
      <group>
        <Block mat="felt" tint="#2c4a63" size={[w, 0.18, d - 0.3]} position={[0, 0.1, 0]} bevel={0.08} />
        <Block mat="walnut" size={[w + 0.1, 0.5, 0.16]} position={[0, 0.3, -0.86]} bevel={0.05} />
        {[-1, 1].map((s) => (
          <Block key={s} mat="walnut" size={[0.14, 0.34, d - 0.2]} position={[(s * (w + 0.1)) / 2, 0.2, -0.02]} bevel={0.04} />
        ))}
      </group>
    );
  if (id === 'terminated')
    return (
      <group>
        <Block mat="iron" size={[w, 0.14, d - 0.3]} position={[0, 0.07, 0]} bevel={0.04} />
        {Array.from({ length: 11 }, (_, i) => (
          <Block key={i} mat="blackSteel" size={[0.12, 0.04, d - 0.5]} position={[(i - 5) * 0.27, 0.15, 0]} bevel={0.01} cast={false} />
        ))}
      </group>
    );
  return null;
}

/** A striped gate that shoots up in front of a place that may not be entered. */
function Gate({ at, tick }: { at: PState | null; tick: number }) {
  const t = useClock(tick);
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    const s = t.current;
    const k = s < 0.16 ? s / 0.16 : s < 1.5 ? 1 : Math.max(0, 1 - (s - 1.5) / 0.3);
    ref.current!.visible = Boolean(at) && k > 0.01;
    ref.current!.position.y = -0.85 + 0.85 * k;
  });
  const p = PADS[at ?? 'ready'];
  const w = p.size[0];
  return (
    <group ref={ref} visible={false}>
      <group position={[p.at[0], 0.62, p.at[2] + p.size[1] / 2 + 0.02]}>
        <Block mat="enamel" tint="#efe6d6" size={[w, 0.3, 0.09]} bevel={0.03} />
        {Array.from({ length: Math.round(w / 0.5) }, (_, i) => (
          <mesh key={i} position={[(i + 0.5) * 0.5 - w / 2, 0, 0.05]} rotation={[0, 0, -0.5]}>
            <planeGeometry args={[0.16, 0.3]} />
            <meshStandardMaterial color="#c8392b" roughness={0.6} />
          </mesh>
        ))}
        {[-1, 1].map((s) => (
          <Block key={s} mat="blackSteel" size={[0.1, 0.8, 0.1]} position={[s * (w / 2 - 0.08), -0.26, -0.06]} bevel={0.03} />
        ))}
      </group>
    </group>
  );
}

function Pad({ id, armed, over, name, onEnter }: { id: PState; armed: boolean; over: boolean; name: boolean; onEnter: () => void }) {
  const { at, size } = PADS[id];
  const { hot, handlers } = useHot(armed);
  const glow = useRef<THREE.MeshBasicMaterial>(null);
  const k = useSpring(over || hot ? 1 : armed ? 0.28 : 0, 160, 22);
  const [off, on] = useMemo(() => [new THREE.Color('#141a18'), new THREE.Color('#ffcf74')], []);
  useFrame(() => {
    glow.current!.color.copy(off).lerp(on, k.current);
  });
  const [w, d] = [size[0] + 0.24, size[1] + 0.24];
  return (
    <group position={[at[0], 0, at[2]]} {...handlers} onClick={armed ? (e: ThreeEvent<MouseEvent>) => (e.stopPropagation(), e.delta < 6 && onEnter()) : undefined}>
      <PadBody id={id} />
      <mesh position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[w, d]} />
        <meshBasicMaterial ref={glow} toneMapped={false} />
      </mesh>
      <mesh visible={false} position={[0, 0.3, 0]}>
        <boxGeometry args={[w, 0.5, d]} />
      </mesh>
      {id !== 'running' && name ? (
        <group position={[0, 0.2, size[1] / 2 + 0.34]} rotation={[-0.72, 0, 0]}>
          <Block mat="enamel" tint="#1b2a2a" size={[1.24, 0.5, 0.06]} bevel={0.03} />
          <Engraving text={PSTATE_NAMES[id]} weight={700} height={0.44} color="#f3e6c8" position={[0, 0, 0.035]} />
        </group>
      ) : null}
    </group>
  );
}

/** Seats fill in the order of arrival, so the front of the queue is who has waited longest. */
function seatOf(log: readonly DrillMove[], states: Readonly<Record<string, PState>>, here: readonly string[], pid: string): V3 {
  const s = states[pid];
  const since = (p: string) => log.map((m) => m.pid).lastIndexOf(p);
  const line = here.filter((p) => states[p] === s).sort((a, b) => since(a) - since(b));
  const pad = PADS[s];
  const [dx, dz] = pad.seats[Math.min(line.indexOf(pid), pad.seats.length - 1)];
  return [pad.at[0] + dx, PAD_TOP[s], pad.at[2] + dz];
}

function Walker({ index, state, seat, picked, live, attempt, tick, onOver, onDrop, onTap }: {
  index: number;
  state: PState;
  seat: V3;
  picked: boolean;
  live: boolean;
  /** Where it was refused, if it was the one. */
  attempt: PState | null;
  tick: number;
  onOver: (id: string | null) => void;
  onDrop: (id: string | null) => void;
  onTap: () => void;
}) {
  const lunge = useRef<THREE.Group>(null);
  const t = useClock(tick);
  const [out, setOut] = useState(() => stageBridge.motionReduced());
  useEffect(() => {
    const id = window.setTimeout(() => setOut(true), 380);
    return () => window.clearTimeout(id);
  }, []);
  const size = useSpring(out ? 1 : 0.35, 60, 11);
  useFrame(() => {
    const g = lunge.current!;
    const u = attempt ? Math.min(1, t.current / 0.6) : 1;
    // it runs at the gate and is thrown back
    const k = u < 1 ? Math.sin(Math.PI * Math.sqrt(u)) * 0.42 : 0;
    const to = attempt ? PADS[attempt].at : seat;
    g.position.set((to[0] - seat[0]) * k, Math.sin(Math.PI * u) * 0.35 * (attempt ? 1 : 0), (to[2] - seat[2]) * k);
    g.scale.setScalar(size.current);
  });
  return (
    <Carry at={out ? seat : [chipX(index * 2 + 0.5), 0.9, STICK_Z[2] + 0.3]} docks={DOCKS} lift={0.8} disabled={!live} onOver={onOver} onDrop={onDrop} onTap={onTap}>
      {({ hot, held }) => (
        <group ref={lunge} name={O02_PIDS[index]}>
          <Halo on={hot || picked} radius={0.56} y={0.03} />
          <Robot index={index} name={O02_PIDS[index]} state={state} raised={held} />
          <mesh visible={false} position={[0, 0.75, 0]}>
            <boxGeometry args={[1.1, 1.7, 0.8]} />
          </mesh>
        </group>
      )}
    </Carry>
  );
}

export function Yard({ state, log, states, next, live, shown, named, closing, dispatch }: {
  state: O02State;
  /** What is on show: the player's log, or a part of it while the closing scene replays it. */
  log: readonly DrillMove[];
  states: Readonly<Record<string, PState>>;
  next: number;
  live: boolean;
  /** False while the machine is still being started. */
  shown: boolean;
  named: boolean;
  /** Everything is over: a robot can still be pointed at, but not moved. */
  closing: boolean;
  dispatch: (a: O02Action) => void;
}) {
  const [over, setOver] = useState<string | null>(null);
  const known = useMemo(() => discovered(state.log), [state.log]);
  const last = useMemo(() => (log.length ? [...discovered(log)].find((t) => TRANSITIONS[t].to === log[log.length - 1].to && !discovered(log.slice(0, -1)).has(t)) ?? null : null), [log]);
  const here = shown ? O02_PIDS.filter((p) => born(p, next)) : [];
  const tried = state.lastTry;
  const first = useRef(state.errorTick);
  useEffect(() => {
    if (state.errorTick !== first.current) sfx('error', { gain: 0.6 });
    first.current = state.errorTick;
  }, [state.errorTick]);
  return (
    <group>
      {PAD_IDS.map((id) => (
        <Pad key={id} id={id} armed={live && !closing && state.selected !== null} over={over === id} name={named} onEnter={() => dispatch({ type: 'moveSelected', to: id })} />
      ))}
      {NAMES.map((n) => (
        <Route key={n} name={n} known={shown && known.has(n)} fresh={last === n} />
      ))}
      <Gate at={state.errorTick ? (tried?.to ?? null) : null} tick={state.errorTick} />
      {here.map((pid) => {
        const i = O02_PIDS.indexOf(pid);
        return (
          <Walker
            key={pid}
            index={i}
            state={states[pid]}
            seat={seatOf(log, states, here, pid)}
            picked={state.selected === pid}
            live={live}
            attempt={state.errorTick && tried?.pid === pid ? tried.to : null}
            tick={state.errorTick}
            onOver={setOver}
            onDrop={(d) => (closing ? dispatch({ type: 'select', pid }) : d && dispatch({ type: 'move', pid, to: d as PState }))}
            onTap={() => dispatch({ type: 'select', pid: state.selected === pid && !closing ? null : pid })}
          />
        );
      })}
      {/* the cable the waiting bench listens on */}
      {[0, 1, 2, 3].map((i) => (
        <group key={i}>
          <Block mat="rubber" tint={i === 0 ? '#8d3a30' : '#7b8086'} size={[0.07, 0.04, 6.2]} position={[7.05 + i * 0.08, 0.05, 3.4]} bevel={0.01} cast={false} />
        </group>
      ))}
      <Block mat="plastic" tint="#1d2126" size={[0.6, 0.22, 0.34]} position={[7.17, 0.12, 6.5]} bevel={0.04} />
      <mesh material={material('plastic', '#1d2126')} position={[7.17, 0.12, 0.3]}>
        <boxGeometry args={[0.6, 0.24, 0.3]} />
      </mesh>
    </group>
  );
}
