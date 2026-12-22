import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { Painting, codeFont } from '../../../../platform/three/kit/Painting.tsx';
import { Halo, PushButton, useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { useBenchDrag } from '../../../../platform/three/useBenchDrag.ts';
import { OP_TEXT, loopSource } from '../../engine/loops.ts';
import { STUDENTS } from '../../engine/students.ts';
import { LOOP_CASES, LOOP_QUESTIONS, liveProgram, liveTrace, loopUnlocked, type LoopAction, type LoopState } from '../../levels/loopRuntime.ts';
import { AnswerDesk, Roller, type Tool } from '../archive/AnswerDesk.tsx';
import { CodeBoard } from '../archive/CodeBoard.tsx';
import { HitBox, Plate, Rows, Counter, useChime, type At } from '../archive/parts.tsx';
import { RecordCard } from './RecordCard.tsx';
import { DESK } from './layout.ts';
import { END, LEGS, NEAR, START, alongLeg, legOf, slotOf, type Leg, type Stop } from './trailMath.ts';

const TOOLS: Readonly<Record<string, Tool>> = Object.fromEntries(LOOP_QUESTIONS.map((q) => [q.id, { kind: 'keys' }]));
/** Twelve numbered places on the card rail; only the first eight hold a card. */
export const PEGS = 12;
export const PEG = 1.04;
export const RAIL_Z = -2.7;
/** The rail stands on a box, so that the boards on the line do not hide its numbers. */
export const RAIL_Y = 0.62;
export const pegX = (k: number) => -5.3 + (k - 1) * PEG;

/* ---------------- the permanent way ---------------- */

function railGeometry(legs: readonly Leg[]) {
  const positions: number[] = [], normals: number[] = [], index: number[] = [];
  const add = (g: THREE.BufferGeometry) => {
    const base = positions.length / 3;
    positions.push(...(g.attributes.position.array as Float32Array));
    normals.push(...(g.attributes.normal.array as Float32Array));
    for (const i of g.index!.array) index.push(base + i);
    g.dispose();
  };
  const p = new THREE.Vector3(), t = new THREE.Vector3();
  for (const leg of legs)
    for (const side of [-0.19, 0.19]) {
      const pts: THREE.Vector3[] = [];
      const n = Math.max(2, Math.ceil(leg.getLength() / 0.35));
      for (let i = 0; i <= n; i += 1) {
        leg.getPointAt(i / n, p);
        leg.getTangentAt(i / n, t);
        pts.push(new THREE.Vector3(p.x - t.z * side, 0.13, p.z + t.x * side));
      }
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n * 2, 0.042, 8));
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setIndex(index);
  return g;
}
function sleepers(legs: readonly Leg[]): At[] {
  const out: At[] = [];
  const p = new THREE.Vector3(), t = new THREE.Vector3();
  for (const leg of legs) {
    const n = Math.round(leg.getLength() / 0.42);
    for (let i = 0; i < n; i += 1) {
      leg.getPointAt((i + 0.5) / n, p);
      leg.getTangentAt((i + 0.5) / n, t);
      out.push([p.x, 0.045, p.z, Math.atan2(t.x, t.z)]);
    }
  }
  return out;
}
let way: { ring: THREE.BufferGeometry; ties: At[]; leave: Record<'while' | 'repeat', { rail: THREE.BufferGeometry; ties: At[] }> } | null = null;
/** Built on the first visit and kept: every loop runs on the same rails. */
const permanentWay = () =>
  (way ??= {
    ring: railGeometry([LEGS.enter, LEGS.across, LEGS.round]),
    ties: sleepers([LEGS.enter, LEGS.across, LEGS.round]),
    leave: {
      while: { rail: railGeometry([LEGS.leave.while]), ties: sleepers([LEGS.leave.while]) },
      repeat: { rail: railGeometry([LEGS.leave.repeat]), ties: sleepers([LEGS.leave.repeat]) },
    },
  });

function Track({ kind }: { kind: 'while' | 'repeat' }) {
  const w = permanentWay();
  return (
    <group>
      <mesh geometry={w.ring} material={material('brass')} castShadow />
      <Rows at={w.ties} size={[0.62, 0.07, 0.13]} mat="walnut" tint="#5b3f2a" bevel={0.02} cast={false} />
      <mesh geometry={w.leave[kind].rail} material={material('brass')} castShadow />
      <Rows at={w.leave[kind].ties} size={[0.62, 0.07, 0.13]} mat="walnut" tint="#5b3f2a" bevel={0.02} cast={false} />
    </group>
  );
}

/* ---------------- gate and work ---------------- */

const diamond = (() => {
  const s = new THREE.Shape();
  s.moveTo(-1.62, 0);
  s.lineTo(0, 0.86);
  s.lineTo(1.62, 0);
  s.lineTo(0, -0.86);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.03, bevelSegments: 2 });
  g.translate(0, 0, -0.08);
  return g;
})();

/** A sign that comes up when something is still locked, and goes again by itself or once `open` changes. */
function useSign(open: boolean) {
  const [up, setUp] = useState(false);
  useEffect(() => {
    if (!up) return;
    const t = window.setTimeout(() => setUp(false), 2600);
    return () => window.clearTimeout(t);
  }, [up]);
  useEffect(() => setUp(false), [open]);
  const raise = () => {
    sfx('error', { gain: 0.5 });
    setUp(true);
  };
  return { up, raise };
}

/** The question on the line: a diamond, as in the flowchart, over a bar that opens or stays shut. */
function Gate({ x, state, asked, go, live, dispatch }: { x: number; state: LoopState; asked: number; go: boolean | null; live: boolean; dispatch: (a: LoopAction) => void }) {
  const g = useRef<THREE.Group>(null);
  const bar = useRef<THREE.Group>(null);
  const at = useSpring(x, 46, 11);
  const p = liveProgram(state);
  const open = loopUnlocked(state);
  const sign = useSign(open);
  const lift = useSpring(go === null ? 0 : 1, 160, 14);
  useFrame(() => {
    g.current!.position.x = at.current;
    bar.current!.rotation.z = lift.current * 1.25;
  });
  const holds = go === null ? null : p.kind === 'while' ? go : !go;
  return (
    <group ref={g} position={[x, 0, NEAR]}>
      <Block mat="blackSteel" size={[0.3, 0.1, 0.3]} position={[0, 0.05, -0.72]} />
      <mesh material={material('brass')} position={[0, 0.5, -0.72]} castShadow>
        <cylinderGeometry args={[0.07, 0.09, 1, 20]} />
      </mesh>
      <group position={[0, 1.36, -0.66]} rotation={[-0.24, 0, 0]} scale={0.92}>
        <mesh geometry={diamond} material={material('brass')} castShadow scale={[1.04, 1.06, 1]} />
        <mesh geometry={diamond} material={material('enamel', holds === null ? '#26303a' : holds ? '#2d6b4c' : '#8a3a2c')} position={[0, 0, 0.03]} />
        <Engraving text={p.kind === 'while' ? 'while' : 'until'} height={0.3} mono glow color="#d9c998" position={[0, 0.44, 0.075]} />
        <Engraving text={`Count ${OP_TEXT[p.op]}`} height={0.36} mono glow color="#fff4d8" position={[-0.24, 0.02, 0.075]} />
        <group position={[0.82, 0.02, 0.05]} scale={0.56}>
          <Roller digit={p.limit} x={0} live={live && open} onChange={(limit) => dispatch({ type: 'own', limit })} onDenied={live ? sign.raise : undefined} />
        </group>
        {sign.up ? <Plate text="盖章以后才能改终点" height={0.4} position={[0, 1.2, 0.2]} tint="#e8a08a" /> : null}
        <Engraving text={holds === null ? '判断' : holds ? '成立' : '不成立'} height={0.32} glow color={holds === null ? '#d9c998' : '#fff4d8'} position={[0, -0.42, 0.075]} />
      </group>
      <group position={[0.62, 0, -0.42]}>
        <Block mat="blackSteel" size={[0.18, 0.6, 0.18]} position={[0, 0.3, 0]} bevel={0.04} />
        <group ref={bar} position={[0, 0.52, 0]} rotation={[0, -Math.PI / 2, 0]}>
          <Block mat="enamel" tint="#c9452f" size={[1.1, 0.09, 0.07]} position={[0.5, 0, 0]} />
          <Block mat="enamel" tint="#efe6d2" size={[0.24, 0.095, 0.075]} position={[0.55, 0, 0]} />
        </group>
      </group>
      <Counter value={asked} digits={2} position={[-1.34, 0.46, -0.6]} scale={0.82} label="判断次数" />
    </group>
  );
}

/** What is done each time round: turn the card up, then move on by one stride. */
function Work({ x, state, busy, live, dispatch }: { x: number; state: LoopState; busy: boolean; live: boolean; dispatch: (a: LoopAction) => void }) {
  const g = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const at = useSpring(x, 46, 11);
  const down = useSpring(busy ? 1 : 0, busy ? 700 : 130, busy ? 30 : 15);
  const p = liveProgram(state);
  const open = loopUnlocked(state);
  const sign = useSign(open);
  useFrame(() => {
    g.current!.position.x = at.current;
    head.current!.position.y = 0.78 - 0.16 * down.current;
  });
  return (
    <group ref={g} position={[x, 0, NEAR]}>
      {[-0.62, 0.62].map((s) => (
        <mesh key={s} material={material('steel')} position={[s, 0.45, -0.68]} castShadow>
          <cylinderGeometry args={[0.055, 0.07, 0.9, 18]} />
        </mesh>
      ))}
      <group ref={head} position={[0, 0.78, 0]}>
        <Block mat="blackSteel" size={[0.9, 0.12, 0.62]} position={[0, 0.02, -0.06]} bevel={0.05} />
        <mesh position={[0, 0.02, 0.27]}>
          <boxGeometry args={[0.7, 0.05, 0.02]} />
          <meshBasicMaterial color={busy ? '#ffd98a' : '#5a4a30'} toneMapped={false} />
        </mesh>
      </group>
      <group position={[0, 1.44, -0.66]} rotation={[-0.24, 0, 0]} scale={0.92}>
        <Block mat="brass" size={[3.0, 1.24, 0.07]} bevel={0.05} />
        <Block mat="enamel" tint={busy ? '#6a4f1c' : '#26303a'} size={[2.86, 1.1, 0.07]} position={[0, 0, 0.03]} bevel={0.03} cast={false} />
        <Engraving text="翻开第 Count 张" height={0.36} glow color="#fff4d8" position={[0, 0.27, 0.072]} />
        <Engraving text="Count ← Count +" height={0.33} mono glow color="#fff4d8" position={[-0.24, -0.2, 0.072]} />
        <group position={[1.17, -0.2, 0.05]} scale={0.56}>
          <Roller digit={p.step} x={0} live={live && open} onChange={(step) => dispatch({ type: 'own', step })} onDenied={live ? sign.raise : undefined} />
        </group>
        {sign.up ? <Plate text="盖章以后才能改步长" height={0.4} position={[0, 0.92, 0.2]} tint="#e8a08a" /> : null}
      </group>
    </group>
  );
}

/* ---------------- the trolley ---------------- */

const nodeOf = (e: { readonly kind: string; readonly node?: unknown } | undefined) => e?.node as Stop | undefined;
const SHED: Leg = (() => {
  const path = new THREE.CurvePath<THREE.Vector3>();
  path.add(new THREE.LineCurve3(new THREE.Vector3(START[0] - 0.02, 0, NEAR), new THREE.Vector3(START[0], 0, NEAR)));
  return path;
})();

function Trolley({ state, live, onStep }: { state: LoopState; live: boolean; onStep: (cursor: number) => void }) {
  const events = liveTrace(state).events;
  const kind = liveProgram(state).kind;
  const open = loopUnlocked(state);
  const leg = (k: number): Leg => (k <= 1 ? SHED : legOf(kind, nodeOf(events[k - 2])!, nodeOf(events[k - 1])!));
  const car = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const wheels = useRef<(THREE.Group | null)[]>([]);
  // `k`: the leg it is on ends at event k. `t`: how far along. `goal`: 1 to arrive, 0 to roll back.
  const run = useRef({ k: state.cursor, t: 1, goal: 1, speed: 0, held: false, rolled: 0 });
  const key = `${state.caseIndex}:${state.own?.limit}:${state.own?.step}`;
  const lastKey = useRef(key);
  useEffect(() => {
    const r = run.current;
    if (r.held) return;
    const one = state.cursor === r.k + 1 && lastKey.current === key && !stageBridge.motionReduced();
    lastKey.current = key;
    Object.assign(r, one ? { k: state.cursor, t: 0, goal: 1, speed: 0 } : { k: state.cursor, t: 1, goal: 1, speed: 0 });
  }, [state.cursor, key]);
  const { hot, handlers } = useHot(live && state.cursor < events.length, 'grab');
  const start = useBenchDrag(live);
  // pushed before the guess: the brake holds, and says why
  const brake = useSign(open);
  const p = useMemo(() => new THREE.Vector3(), []);
  const tan = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, raw) => {
    const r = run.current;
    const dt = Math.min(raw, 0.05);
    const path = leg(Math.min(r.k, events.length));
    if (!r.held && r.t !== r.goal) {
      // an even roll: long legs take longer, but not in proportion
      const pace = 1 / (0.34 + 0.055 * path.getLength());
      r.t = r.goal ? Math.min(1, r.t + dt * pace) : Math.max(0, r.t - dt * pace * 1.6);
    }
    const u = r.held ? r.t : r.t * r.t * (3 - 2 * r.t);
    path.getPointAt(THREE.MathUtils.clamp(u, 0, 1), p);
    path.getTangentAt(THREE.MathUtils.clamp(u, 0.001, 0.999), tan);
    const g = car.current!;
    r.rolled += g.position.distanceTo(p);
    g.position.copy(p);
    body.current!.rotation.y = Math.atan2(-tan.z, tan.x);
    for (const w of wheels.current) if (w) w.rotation.z = -r.rolled / 0.15;
  });
  const down = (e: ThreeEvent<PointerEvent>) => {
    if (!open) {
      brake.raise();
      return start(e, { plane: new THREE.Plane(new THREE.Vector3(0, 1, 0), -e.point.y), move: () => undefined, finish: () => undefined });
    }
    const root = car.current!.parent!;
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -e.point.y);
    let k = state.cursor;
    let t = 0;
    let moved = 0;
    let grip: THREE.Vector3 | null = null;
    start(e, {
      plane,
      move(q) {
        const l = root.worldToLocal(q.clone());
        grip ??= l.clone().sub(car.current!.position);
        if (k >= events.length) return;
        l.sub(grip);
        const path = leg(k + 1);
        // the first leg only sets Count: any push does it
        const next = k === 0 ? (Math.abs(l.x - START[0]) > 0.15 ? 1 : 0) : alongLeg(path, l.x, l.z, t);
        moved = Math.max(moved, next);
        if (next === t && !run.current.held) return;
        t = next;
        Object.assign(run.current, { held: true, k: k + 1, t, goal: 1 });
        if (t > 0.93) {
          k += 1;
          t = 0;
          sfx('tick', { gain: 0.8, pitch: 0.8 });
          onStep(k);
          if (k < events.length) Object.assign(run.current, { k: k + 1, t: 0 });
          else Object.assign(run.current, { k, t: 1 });
        }
      },
      finish(commit) {
        const r = run.current;
        r.held = false;
        if (moved < 0.04 && commit) return onStep(state.cursor + 1);
        if (r.k > k) Object.assign(r, r.t > 0 ? { goal: 0 } : { k, t: 1, goal: 1 });
      },
    });
  };
  const ev = state.cursor ? events[state.cursor - 1] : null;
  const count = ev && 'count' in ev ? (ev.count as number) : null;
  return (
    <group ref={car} {...handlers} onPointerDown={live ? down : undefined}>
      {brake.up ? <Plate text="先在桌上猜几次，盖章" height={0.4} position={[0.9, 1.5, 0.3]} rotation={[-0.35, 0, 0]} tint="#e8a08a" /> : null}
      <group ref={body}>
        <Block mat="walnut" tint="#a5764c" size={[1.02, 0.12, 0.56]} position={[0, 0.34, 0]} bevel={0.04} />
        <Block mat="brass" size={[1.06, 0.05, 0.6]} position={[0, 0.27, 0]} bevel={0.02} />
        {[-0.32, 0.32].flatMap((wx, a) =>
          [-0.19, 0.19].map((wz, b) => (
            <group key={`${a}${b}`} ref={(w) => void (wheels.current[a * 2 + b] = w)} position={[wx, 0.27, wz]}>
              <mesh material={material('steel')} rotation={[Math.PI / 2, 0, 0]} castShadow>
                <cylinderGeometry args={[0.14, 0.14, 0.06, 24]} />
              </mesh>
              <mesh material={material('blackSteel')}>
                <boxGeometry args={[0.22, 0.04, 0.075]} />
              </mesh>
            </group>
          ))
        )}
      </group>
      <Counter value={count ?? 0} digits={2} position={[0, 0.78, 0.08]} scale={0.78} />
      <group position={[0, 0.16, 0]}>
        <Halo on={hot} radius={0.72} />
      </group>
      <HitBox size={[1.5, 1.4, 1.2]} position={[0, 0.6, 0]} />
    </group>
  );
}

/* ---------------- the row of cards ---------------- */

/** The finger over the row stands where Count says. Past the end of the rail it has nowhere to go. */
function Finger({ count }: { count: number | null }) {
  const ref = useRef<THREE.Group>(null);
  const x = useSpring(pegX(Math.min(PEGS + 0.95, count ?? 0.1)), 70, 13);
  const off = count !== null && count > PEGS;
  const tilt = useSpring(off ? -0.7 : 0, 60, 7);
  useFrame(() => {
    ref.current!.position.x = x.current;
    ref.current!.rotation.z = tilt.current;
  });
  return (
    <group ref={ref} position={[0, 2.5, RAIL_Z]}>
      <Block mat="brass" size={[0.34, 0.2, 0.3]} bevel={0.05} />
      <mesh material={material('brass')} position={[0, -0.24, 0]} rotation={[Math.PI, 0, 0]} castShadow>
        <coneGeometry args={[0.12, 0.34, 24]} />
      </mesh>
      {count !== null ? <Plate text={`Count ${count}`} height={0.4} position={[0, 0.36, 0.06]} tint={off ? '#e08a72' : '#e2c07c'} mono /> : null}
    </group>
  );
}

function CardRail({ opened, count }: { opened: readonly number[]; count: number | null }) {
  const pegs = useMemo(() => Array.from({ length: PEGS }, (_, i): At => [pegX(i + 1), 0.36, RAIL_Z + 0.12]), []);
  const missed = opened.filter((k) => k > STUDENTS.length);
  return (
    <group position={[0, RAIL_Y, 0]}>
      <Block mat="walnut" tint="#a08468" size={[PEGS * PEG + 0.7, RAIL_Y + 0.06, 1]} position={[pegX(6.5), -RAIL_Y / 2, RAIL_Z - 0.05]} bevel={0.06} />
      <Block mat="walnut" tint="#a08468" size={[PEGS * PEG + 0.5, 0.46, 0.7]} position={[pegX(6.5), 0.23, RAIL_Z]} bevel={0.06} />
      <Block mat="brass" size={[PEGS * PEG + 0.5, 0.05, 0.12]} position={[pegX(6.5), 0.48, RAIL_Z + 0.26]} bevel={0.02} cast={false} />
      <Rows at={pegs} size={[CARD_GAP, 0.3, 0.5]} mat="brass" tint="#9b7b46" bevel={0.03} cast={false} />
      {Array.from({ length: PEGS }, (_, i) => (
        <Engraving key={i} text={String(i + 1)} height={0.34} mono weight={700} color="#f6e8c6" glow position={[pegX(i + 1), 0.23, RAIL_Z + 0.375]} />
      ))}
      {STUDENTS.map((s, i) => (
        <group key={s.key} position={[pegX(i + 1), 1.17, RAIL_Z - 0.02]} rotation={[-0.12, 0, 0]}>
          <RecordCard id={s.key} open={opened.includes(i + 1)} />
        </group>
      ))}
      {/* a place without a card: turning it up shows that there is nothing there */}
      {missed
        .filter((k) => k <= PEGS)
        .map((k) => (
          <group key={k} position={[pegX(k), 0.95, RAIL_Z]} rotation={[-0.12, 0, 0]}>
            <Block mat="enamel" tint="#a5402e" size={[0.9, 0.62, 0.05]} bevel={0.04} />
            <Engraving text="没有卡" height={0.33} glow color="#ffe9d8" position={[0, 0, 0.03]} />
          </group>
        ))}
      {/* the overhead rail and its end stop */}
      {[pegX(0.3), pegX(PEGS + 0.75)].map((x) => (
        <mesh key={x} material={material('blackSteel')} position={[x, 1.4, RAIL_Z - 0.22]} castShadow>
          <cylinderGeometry args={[0.05, 0.06, 2.4, 16]} />
        </mesh>
      ))}
      <mesh material={material('steel')} position={[pegX(6.5), 2.62, RAIL_Z - 0.2]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.045, 0.045, PEGS * PEG + 0.6, 16]} />
      </mesh>
      <Finger count={count} />
      <Counter value={opened.length} digits={2} position={[pegX(PEGS + 1.55), 0.5, RAIL_Z + 0.2]} scale={0.95} label="翻了几张" />
    </group>
  );
}
const CARD_GAP = 0.9;

/** The loop as it is written, on a stand beside the line. The line being carried out is lit. */
function Script({ state, node, position }: { state: LoopState; node: Stop | null; position: V3 }) {
  const p = liveProgram(state);
  const lines = loopSource(p).flatMap((l) => l.split(/(?<=;) /).map((x, i) => (i ? `   ${x.trim()}` : x)));
  const on = (l: string, i: number) => (node === 'init' ? i === 0 : node === 'test' ? /while|until/.test(l) : node === 'body' ? /print|\+/.test(l) && i > 0 && !/while|until/.test(l) : false);
  return <CodeBoard lines={lines} on={lines.map(on)} position={position} />;
}

export function Trail({ state, dispatch, live, focus }: { state: LoopState; dispatch: (a: LoopAction) => void; live: boolean; focus: boolean }) {
  const p = liveProgram(state);
  const trace = liveTrace(state);
  const done = trace.events.slice(0, state.cursor);
  const ev = done.at(-1);
  const node = nodeOf(ev) ?? null;
  const count = ev && 'count' in ev ? (ev.count as number) : null;
  const opened = done.flatMap((e) => ('printed' in e && typeof e.printed === 'number' ? [e.printed] : []));
  const asked = done.filter((e) => nodeOf(e) === 'test').length;
  const holds = node === 'test' && ev && 'result' in ev ? (ev.result as boolean) : null;
  const unlocked = loopUnlocked(state);
  const step = (cursor: number) => dispatch({ type: 'cursor', cursor });

  // "run" keeps stepping until the end, or until the line is changed
  const [running, setRunning] = useState(false);
  const now = useRef({ cursor: state.cursor, step });
  now.current = { cursor: state.cursor, step };
  const end = trace.events.length;
  useEffect(() => setRunning(false), [state.caseIndex, state.own, live]);
  useEffect(() => {
    if (!running) return;
    if (state.cursor >= end) return setRunning(false);
    const t = window.setTimeout(() => now.current.step(now.current.cursor + 1), stageBridge.motionReduced() ? 160 : 620);
    return () => window.clearTimeout(t);
  }, [running, state.cursor, end]);

  useChime(state.cursor, () => {
    if (!focus || !state.cursor) return;
    if (node === 'body') sfx('relay', { pitch: 0.8 });
    else if (node === 'test') sfx(holds === (p.kind === 'while') ? 'tick' : 'toggle');
    else if (node === 'end') sfx('success', { gain: 0.6 });
    if (count !== null && count > PEGS && node === 'body') sfx('error', { gain: 0.7 });
  });

  return (
    <group>
      <Track kind={p.kind} />
      <Gate x={slotOf(p.kind, 'test')} state={state} asked={asked} go={holds === null ? null : p.kind === 'while' ? holds : !holds} live={live} dispatch={dispatch} />
      <Work x={slotOf(p.kind, 'body')} state={state} busy={node === 'body'} live={live} dispatch={dispatch} />
      <Plate text="开始" height={0.42} position={[START[0], 0.06, NEAR + 0.62]} rotation={[-1.1, 0, 0]} />
      <Plate text="结束" height={0.42} position={[END[0] + 0.62, 0.36, END[1] - 0.1]} rotation={[-0.5, 0, 0]} tint={node === 'end' ? '#f2c65c' : '#c9a364'} />
      <Trolley state={state} live={live} onStep={step} />
      <CardRail opened={opened} count={count} />
      <Script state={state} node={node} position={[-7.4, 0, 1.1]} />
      <PushButton position={[7.1, 0, 1.5]} radius={0.44} lit={running} disabled={!live || !unlocked || state.cursor >= end} color={running ? '#e8894b' : '#f5c451'} onPress={() => setRunning((r) => !r)}>
        <Plate text={running ? '停一停' : '一路开'} height={0.4} position={[0, 0.04, 0.98]} rotation={[-0.95, 0, 0]} />
      </PushButton>
      <AnswerDesk questions={LOOP_QUESTIONS} quiz={state.quiz} dispatch={dispatch} live={live} tools={TOOLS} position={DESK} onOpen={(id) => dispatch({ type: 'case', index: LOOP_CASES.findIndex((c) => c.id === id) })} />
    </group>
  );
}
