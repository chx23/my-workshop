import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { PushButton, ThrowLever, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { Carry } from '../../../../platform/three/kit/handling.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { DECIDERS, SAMPLE_PROGRAMS } from '../../engine/halting.ts';
import { CONCLUSIONS, REQUIRED_DEFEATS, diagonalFor, roundCorrect, standoff, tableFor, verdictOf, type Bit, type T03Action, type T03State } from '../../levels/T03.runtime.ts';
import { Jewel, Plate, Press, Print, useGeometry } from '../kit.tsx';
import { Riser } from './Desk.tsx';
import { gear } from '../paper.ts';

const JUDGE: V3 = [-3.55, 0, -1.7];
const WHEEL: V3 = [3.35, 2.05, -1.7];
const FACTS: V3 = [6.75, 0, -1.5];
const SLOT: V3 = [-3.55, 0.86, 0.35];

/** Short enough for a plate; the strip below gives each in full. */
const SHORT: Readonly<Record<string, string>> = {
  smarter: '换一台更聪明的判官就行了',
  impossible: '哪台判官都会栽，停不停没法判断',
  illegal: '捣蛋机不算正经机器，这次不算',
};
const RULE_LINES: Readonly<Record<string, readonly [string, string]>> = {
  optimist: ['不管看到什么说明书', '一律说：会停'],
  pessimist: ['不管看到什么说明书', '一律说：不停'],
  nowhile: ['说明书里有 while 就说不停', '没有就说会停'],
  simulate: ['照着说明书先试跑一千步', '停了说会停，没停说不停'],
  static: ['找出永远变不了的 while', '找到说不停，找不到说会停'],
};

/** Counts up one stage after another once `key` changes; anything already there on arrival stands finished. */
function useStages(key: string | null, delays: readonly number[]): number {
  const n = delays.length;
  const [stage, setStage] = useState(n);
  const first = useRef(true);
  useEffect(() => {
    if (first.current || key === null || stageBridge.motionReduced()) {
      first.current = false;
      setStage(n);
      return;
    }
    setStage(0);
    let t = 0;
    const ids = delays.map((d, i) => window.setTimeout(() => setStage(i + 1), (t += d)));
    return () => ids.forEach((id) => window.clearTimeout(id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return stage;
}

/* ---------------- manuals ---------------- */

function Manual({ title, lines, hot, mark }: { title: string; lines: readonly string[]; hot: boolean; mark: 'right' | 'wrong' | null }) {
  const short = lines.length < 4;
  return (
    <group rotation={[-0.92, 0, 0]}>
      <Block mat="walnut" tint="#6d4b36" size={[1.94, 1.76, 0.09]} position={[0, 0, -0.05]} bevel={0.03} />
      <Block mat="paper" tint={hot ? '#fbeecb' : '#d2c6a8'} size={[1.84, 1.64, 0.05]} position={[0.02, 0, 0.01]} bevel={0.015} cast={false} />
      <Print text={title} height={0.3} color="#7a3d12" position={[0, 0.64, 0.04]} />
      {lines.map((l, i) => (
        <group key={i} position={[-0.9 + (l.length - l.trimStart().length) * 0.03, 0.36 - i * (short ? 0.33 : 0.262), 0.04]} scale={[short ? 0.7 : 0.86, 1, 1]}>
          <Print text={l.trim()} mono weight={700} height={short ? 0.31 : 0.265} color="#241608" align="left" />
        </group>
      ))}
      {mark ? (
        <group position={[0.76, 0.64, 0.05]}>
          <Jewel position={[0, 0, 0]} radius={0.1} color={mark === 'right' ? '#43d17c' : '#ff6a4d'} on />
        </group>
      ) : null}
    </group>
  );
}

const SAMPLE_LINES = SAMPLE_PROGRAMS.map((p) => p.text.split('\n'));
const TRICK_LINES = ['X = halting(Y);', 'while X not 0 do;', 'end;'];

/* ---------------- lamps with a place to bet ---------------- */

function BetLamp({ position, text, color, on, bet, live, onBet }: { position: V3; text: string; color: string; on: boolean; bet: boolean; live: boolean; onBet: () => void }) {
  return (
    <group position={[...position]}>
      <Press onPress={onBet} disabled={!live} reach={[1.7, 1.7, 0.4]}>
        {(hot) => (
          <>
            <Block mat={hot ? 'brass' : 'blackSteel'} size={[1.5, 1.44, 0.14]} position={[0, -0.08, -0.06]} bevel={0.08} />
            <Jewel position={[0, 0.14, 0.03]} radius={0.38} color={color} on={on ? 1 : hot ? 0.18 : 0} />
            <Print text={text} height={0.42} glow color={on ? color : '#d9c79c'} position={[0, -0.54, 0.02]} />
          </>
        )}
      </Press>
      {bet ? (
        <group position={[0.62, 0.66, 0.12]} rotation={[0, 0, -0.16]}>
          <Block mat="ceramic" tint="#7fd6e6" size={[0.68, 0.36, 0.05]} bevel={0.04} />
          <Print text="我猜" height={0.32} color="#062a33" weight={700} position={[0, 0, 0.03]} />
        </group>
      ) : null}
    </group>
  );
}

/* ---------------- wires ---------------- */

const wireIdle = { green: new THREE.MeshPhysicalMaterial({ color: '#1f5a3b', roughness: 0.5, clearcoat: 0.6 }), red: new THREE.MeshPhysicalMaterial({ color: '#6b2418', roughness: 0.5, clearcoat: 0.6 }) };
const wireLive = { green: new THREE.MeshStandardMaterial({ color: '#54e08d', emissive: '#2fd07a', emissiveIntensity: 1.6 }), red: new THREE.MeshStandardMaterial({ color: '#ff7a5e', emissive: '#ff4a2a', emissiveIntensity: 1.6 }) };

function Wire({ points, tone, live }: { points: readonly V3[]; tone: 'green' | 'red'; live: boolean }) {
  const g = useGeometry(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.35), 60, 0.07, 10), [points]);
  return <mesh geometry={g} material={live ? wireLive[tone] : wireIdle[tone]} castShadow />;
}

const CROSS_GREEN: readonly V3[] = [[-1.5, 2.75, -0.9], [-0.9, 2.9, -0.5], [-0.3, 2.5, -0.35], [0.6, 1.55, -0.3], [1.3, 1.05, -0.6], [1.75, 0.95, -1.1]];
const CROSS_RED: readonly V3[] = [[-1.5, 1.9, -0.9], [-0.9, 1.7, -0.6], [-0.2, 2.1, -0.5], [0.6, 3.1, -0.45], [1.3, 3.75, -0.7], [2.3, 3.9, -1.2]];

/* ---------------- the wheel ---------------- */

const rim = new THREE.TorusGeometry(1.5, 0.15, 18, 80);
const spoke = new THREE.BoxGeometry(0.12, 2.8, 0.1);
const hub = new THREE.CylinderGeometry(0.3, 0.3, 0.5, 32).rotateX(Math.PI / 2);
const weight = new THREE.SphereGeometry(0.17, 24, 16);

/** The machine that is being judged. It turns until its brake falls. */
function Wheel({ spin, braked }: { spin: 'still' | 'run' | 'coast'; braked: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const v = useRef(0);
  const shoe = useRef<THREE.Group>(null);
  const press = useSpring(braked ? 1 : 0, 300, 22);
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05);
    const want = spin === 'run' ? 5.4 : spin === 'coast' ? 3.2 : 0;
    if (stageBridge.motionReduced()) v.current = 0;
    else v.current += (want - v.current) * (1 - Math.exp(-dt * (want ? 2.4 : 5)));
    ref.current!.rotation.z -= v.current * dt;
    shoe.current!.position.y = 1.94 - press.current * 0.17;
  });
  return (
    <group position={[...WHEEL]}>
      {[-1, 1].map((s) => (
        <group key={s}>
          <Block mat="iron" size={[0.24, 2.2, 0.3]} position={[s * 0.5, -1.0, -0.42]} rotation={[0, 0, s * 0.4]} bevel={0.05} />
        </group>
      ))}
      <Block mat="iron" size={[3.6, 0.3, 1.5]} position={[0, -1.92, 0]} bevel={0.08} />
      <Block mat="brass" size={[3.64, 0.06, 1.54]} position={[0, -1.76, 0]} bevel={0.02} />
      {[-1, 1].map((s) => (
        <Block key={s} mat="brass" size={[0.16, 4.0, 0.2]} position={[s * 1.78, 0.1, -0.1]} bevel={0.04} />
      ))}
      <Block mat="brass" size={[3.74, 0.18, 0.26]} position={[0, 2.14, -0.1]} bevel={0.04} />
      <group ref={ref}>
        <mesh geometry={rim} material={material('iron', '#7c838c')} castShadow />
        {[0, 1, 2].map((i) => (
          <mesh key={i} geometry={spoke} material={material('brass')} rotation={[0, 0, (i * Math.PI) / 3]} castShadow />
        ))}
        <mesh geometry={hub} material={material('brass', '#e2b662')} castShadow />
        <mesh geometry={weight} material={material('copper', '#ff9a4d')} position={[0, 1.5, 0.12]} />
      </group>
      <group ref={shoe} position={[0, 1.94, 0]}>
        <Block mat="blackSteel" size={[0.9, 0.22, 0.42]} bevel={0.06} />
        <Block mat="steel" size={[0.14, 0.4, 0.14]} position={[0, 0.26, 0]} bevel={0.03} />
      </group>
    </group>
  );
}

/* ---------------- what was said against what was done ---------------- */

/** Two rods push against each other: they meet only when word and deed agree. */
function Standoff({ state }: { state: 'waiting' | 'agree' | 'jam' }) {
  const ref = useRef<THREE.Group>(null);
  const push = useSpring(state === 'waiting' ? 0 : 1, 210, 15);
  const left = useRef<THREE.Group>(null);
  const right = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const shake = state === 'jam' && !stageBridge.motionReduced() ? Math.sin(clock.elapsedTime * 47) * 0.022 : 0;
    left.current!.position.x = -0.86 + push.current * 0.34 + shake;
    right.current!.position.x = 0.86 - push.current * 0.34 + shake;
    ref.current!.rotation.z = shake * 0.6;
  });
  const color = state === 'jam' ? '#ff6a4d' : state === 'agree' ? '#54e08d' : '#d9c79c';
  return (
    <group position={[0.42, 4.28, -1.2]}>
      <group ref={ref}>
        <Block mat="walnut" tint="#a07e62" size={[2.9, 1.0, 0.3]} position={[0, 0, -0.16]} bevel={0.1} />
        <Block mat="blackSteel" size={[1.0, 0.86, 0.1]} position={[0, 0, 0.02]} bevel={0.08} />
        <Print text={state === 'jam' ? '≠' : state === 'agree' ? '=' : '?'} height={0.86} glow weight={700} color={color} position={[0, 0.02, 0.08]} />
        <group ref={left}>
          <Block mat="brass" size={[0.7, 0.24, 0.16]} position={[-0.1, 0, 0.06]} bevel={0.04} />
        </group>
        <group ref={right}>
          <Block mat="brass" size={[0.7, 0.24, 0.16]} position={[0.1, 0, 0.06]} bevel={0.04} />
        </group>
        <Print text="说的" height={0.34} glow color="#f0dcb4" position={[-1.0, 0.31, 0.01]} />
        <Print text="做的" height={0.34} glow color="#f0dcb4" position={[1.0, 0.31, 0.01]} />
      </group>
    </group>
  );
}

function Judge({ index, says, thinking, bet, live, onBet }: { index: number; says: Bit | null; thinking: boolean; bet: Bit | null; live: boolean; onBet: (b: Bit) => void }) {
  const d = DECIDERS[index];
  const big = useGeometry(() => gear(26, 0.42, 0.06, 0.08, 5), []);
  const small = useGeometry(() => gear(14, 0.22, 0.06, 0.08, 4), []);
  const a = useRef<THREE.Mesh>(null);
  const b = useRef<THREE.Mesh>(null);
  const turns = useRef(0);
  // changing the judge turns the name plate over
  const face = useRef(0);
  const seen = useRef(index);
  if (seen.current !== index) {
    seen.current = index;
    face.current += 1;
  }
  const flip = useSpring(face.current * Math.PI * 2, 90, 15);
  const plate = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (thinking && !stageBridge.motionReduced()) turns.current += Math.min(dt, 0.05) * 7;
    a.current!.rotation.z = turns.current;
    b.current!.rotation.z = -turns.current * 1.86;
    plate.current!.rotation.x = flip.current;
  });
  const [one, two] = RULE_LINES[d.id];
  return (
    <group position={[...JUDGE]}>
      <Block mat="walnut" tint="#b58a68" size={[4.3, 3.9, 1.5]} position={[0, 2.05, 0]} bevel={0.1} />
      <Block mat="iron" size={[4.7, 0.3, 1.9]} position={[0, 0.12, 0]} bevel={0.08} />
      <Block mat="brass" size={[4.5, 0.14, 1.66]} position={[0, 4.02, 0]} bevel={0.05} />
      <Block mat="walnut" tint="#8d6c52" size={[3.2, 0.3, 1.2]} position={[0, 4.2, 0]} bevel={0.08} />
      {[-1, 1].map((s) => (
        <Block key={s} mat="brass" size={[0.12, 3.7, 0.12]} position={[s * 2.08, 2.05, 0.74]} bevel={0.03} />
      ))}
      <group ref={plate} position={[0, 4.62, 0.5]}>
        <Plate text={`判官：${d.name}`} width={3.3} height={0.62} size={0.5} />
        <group rotation={[Math.PI, 0, 0]} position={[0, 0, -0.08]}>
          <Block mat="brass" size={[3.3, 0.62, 0.04]} bevel={0.02} />
        </group>
      </group>
      {/* how it decides */}
      <Block mat="blackSteel" size={[3.9, 1.0, 0.08]} position={[0, 3.36, 0.76]} bevel={0.05} />
      <Engraving key={one} glow text={one} height={0.36} color="#e9cf9a" position={[0, 3.56, 0.81]} />
      <Engraving key={two} glow text={two} height={0.36} color="#ffd48a" position={[0, 3.15, 0.81]} />
      <BetLamp position={[-0.95, 2.02, 0.82]} text="会停" color="#54e08d" on={says === 1} bet={bet === 1} live={live} onBet={() => onBet(1)} />
      <BetLamp position={[0.95, 2.02, 0.82]} text="不停" color="#ff6a4d" on={says === 0} bet={bet === 0} live={live} onBet={() => onBet(0)} />
      <mesh ref={a} geometry={big} material={material('brass', '#e2b662')} position={[-2.26, 2.6, 0.3]} rotation={[0, 0, 0]} castShadow />
      <mesh ref={b} geometry={small} material={material('copper')} position={[-2.26, 1.86, 0.3]} castShadow />
      {/* the slot for a manual */}
      <Block mat="blackSteel" size={[2.3, 0.5, 0.12]} position={[0, 0.82, 0.74]} bevel={0.05} />
      <Block mat="brass" size={[2.5, 0.12, 1.5]} position={[0, 0.42, 1.5]} bevel={0.04} />
      <Print text="说明书放这里" height={0.36} glow color="#f0dcb4" position={[0, 0.84, 0.81]} />
    </group>
  );
}

/** Act three: a judge that claims to know which machines stop, and the machine built to spite it. */
export function JudgeBench({ state, dispatch, live, closing }: { state: T03State; dispatch: (a: T03Action) => void; live: boolean; closing: boolean }) {
  const d = DECIDERS[state.decider];
  const v = verdictOf(state);
  const diag = diagonalFor(d);
  const table = tableFor(d);
  const won = roundCorrect(d, v);
  const trials = state.trials[d.id] ?? [];
  const defeated = DECIDERS.filter((x) => roundCorrect(x, verdictOf(state, x.id))).length;

  /* at the end the judge keeps changing its mind on its own */
  const [doubt, setDoubt] = useState(0);
  useEffect(() => {
    if (!closing || stageBridge.motionReduced()) return;
    const id = window.setInterval(() => setDoubt((n) => n + 1), 1700);
    return () => window.clearInterval(id);
  }, [closing]);
  const shown = useMemo(() => standoff({ ...state, flips: state.flips + doubt }), [state, doubt]);

  const sample = !v.built ? state.tray : null;
  const key = v.ran ? `ran${d.id}${state.flips}${doubt}` : sample !== null ? `try${d.id}${sample}${state.tick}` : null;
  const quick = state.flips + doubt > 0;
  // slot, thought, wire, wheel, comparison
  const stage = useStages(key, quick ? [60, 160, 160, 420, 200] : [420, 620, 420, 900, 300]);

  const saysNow: Bit | null = v.ran ? (stage >= 2 ? shown.says : null) : sample !== null && stage >= 2 ? table.predictions[sample] : null;
  const stopsReally = v.ran ? shown.stops : sample !== null ? table.cells[sample][sample] === 'halts' : false;
  const factKnown = (v.ran || sample !== null) && stage >= 4;
  const spin = v.ran || sample !== null ? (stage < 3 ? 'still' : stopsReally ? (stage < 4 && !v.ran ? 'coast' : 'still') : 'run') : 'still';
  const match = !factKnown || stage < 5 ? 'waiting' : (saysNow === 1) === stopsReally ? 'agree' : 'jam';

  useEffect(() => {
    if (key === null) return;
    if (stage === 2) sfx('relay', { gain: 0.8 });
    if (stage === 3 && !stopsReally) sfx('whoosh', { gain: 0.5 });
    if (stage === 5 && match !== 'waiting') sfx(match === 'jam' ? 'error' : 'success', { gain: 0.55 });
    // only when a stage is reached
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  const say = (b: Bit) => (b ? '会停' : '不停');
  const did = stopsReally ? '停了' : '一直转';
  let line: { text: string; tone: string };
  if (v.ran && stage < 5) line = { text: '说明书进了它自己的入口……', tone: '#ffd48a' };
  else if (v.ran && won && quick) line = { text: `改口说${say(shown.says)}，线一反，它就${did}。又错了`, tone: '#ff9a7c' };
  else if (v.ran && won) line = { text: `判官说${say(shown.says)}，它偏偏${did}。判官错了`, tone: '#8df0b4' };
  else if (v.ran) line = { text: v.says !== diag.says ? `和你猜的不同：${d.name}亮的是${say(diag.says)}` : `线是反接的：判官说${say(diag.says)}，它就${did}`, tone: '#ff9a7c' };
  else if (v.built && v.says === null) line = { text: '把捣蛋机自己的说明书给判官看，会亮哪盏灯？点那盏', tone: '#ffd48a' };
  else if (v.built && v.actual === null) line = { text: `假如判官说${say(v.says!)}，线又是反接的，轮子会怎样？点右边`, tone: '#ffd48a' };
  else if (v.built) line = { text: '猜好了。把说明书送进它自己的入口', tone: '#ffd48a' };
  else if (sample !== null && stage >= 5) line = { text: `判官说${say(table.predictions[sample])}，真的跑起来${did}。这次${match === 'agree' ? '说对了' : '说错了'}`, tone: match === 'agree' ? '#8df0b4' : '#ff9a7c' };
  else if (sample !== null) line = { text: '判官在看说明书……', tone: '#ffd48a' };
  else line = { text: '这台判官看一眼说明书，就说得出机器会不会停。给它一本试试', tone: '#ffd48a' };

  const ready = v.built && !v.ran && v.says !== null && v.actual !== null;
  return (
    <group>
      <Judge index={state.decider} says={saysNow} thinking={key !== null && stage === 1} bet={v.built ? v.says : null} live={live && v.built && !v.ran} onBet={(value) => dispatch({ type: 'says', value })} />
      <Wheel spin={spin} braked={factKnown && stopsReally} />
      <Standoff state={match} />

      {/* what really happens */}
      <group position={[...FACTS]} rotation={[0, -0.2, 0]}>
        <Block mat="walnut" tint="#a07e62" size={[2.1, 4.1, 0.24]} position={[0, 2.05, -0.16]} bevel={0.08} />
        <Block mat="iron" size={[2.4, 0.2, 1.1]} position={[0, 0.1, 0]} bevel={0.05} />
        <Print text="轮子真的" height={0.4} glow color="#f0dcb4" position={[0, 3.78, 0]} />
        <BetLamp position={[0, 2.78, 0.04]} text="停了" color="#54e08d" on={factKnown && stopsReally} bet={v.built && v.actual === 1} live={live && v.built && !v.ran} onBet={() => dispatch({ type: 'actual', value: 1 })} />
        <BetLamp position={[0, 1.18, 0.04]} text="一直转" color="#ff6a4d" on={factKnown && !stopsReally} bet={v.built && v.actual === 0} live={live && v.built && !v.ran} onBet={() => dispatch({ type: 'actual', value: 0 })} />
      </group>

      {/* wiring it the wrong way round makes the trickster */}
      <Riser up={v.built} depth={3.4}>
        <Wire points={CROSS_GREEN} tone="green" live={v.ran && stage >= 3 && saysNow === 1} />
        <Wire points={CROSS_RED} tone="red" live={v.ran && stage >= 3 && saysNow === 0} />
        <Plate text="判官说会停，就一直转" position={[-0.1, 0.62, 0.3]} rotation={[-0.4, 0, 0]} width={2.9} height={0.4} size={0.33} color="#8df0b4" />
        <Plate text="判官说不停，就刹车" position={[-0.1, 0.2, 0.52]} rotation={[-0.4, 0, 0]} width={2.9} height={0.4} size={0.33} color="#ffb09a" />
      </Riser>
      <Riser up={!v.built} depth={2.2}>
        <ThrowLever position={[2.35, 0.02, 1.35]} on={false} length={1.35} color="#d9662b" disabled={!live || v.built} onThrow={(on) => on && dispatch({ type: 'build' })}>
          <Plate text="接成捣蛋机" position={[0.2, 0.2, 0.86]} rotation={[-0.75, 0, 0]} width={2.2} height={0.46} size={0.4} />
        </ThrowLever>
      </Riser>

      {/* manuals */}
      <Riser up={!v.built} depth={1.8}>
        <Block mat="walnut" tint="#8d6c52" size={[8.1, 0.24, 1.2]} position={[-3.13, 0.1, 3.15]} bevel={0.06} />
        {SAMPLE_PROGRAMS.map((p, i) => {
          const inSlot = state.tray === i;
          const home: V3 = [-6.1 + i * 1.98, 0.72, 3.05];
          const tried = trials.includes(i) && !(inSlot && stage < 5);
          return (
            <Carry
              key={p.id}
              at={inSlot ? SLOT : home}
              docks={[{ id: 'slot', at: SLOT, radius: 1.5 }]}
              disabled={!live || v.built}
              onDrop={(dock) => dock && dispatch({ type: 'try', sample: i })}
              onTap={() => dispatch({ type: 'try', sample: i })}
            >
              {({ hot }) => <Manual title={`说明书 ${i + 1}`} lines={SAMPLE_LINES[i]} hot={hot} mark={tried ? (table.predictions[i] === (table.cells[i][i] === 'halts' ? 1 : 0) ? 'right' : 'wrong') : null} />}
            </Carry>
          );
        })}
      </Riser>
      <Riser up={v.built} depth={1.8}>
        <Carry at={v.ran ? SLOT : [-3.55, 0.78, 3.0]} docks={[{ id: 'slot', at: SLOT, radius: 1.5 }]} disabled={!live || !ready} onDrop={(dock) => dock && dispatch({ type: 'run' })} onTap={() => dispatch({ type: 'run' })}>
          {({ hot }) => (
            <group scale={1.12}>
              <Manual title="捣蛋机的说明书" lines={TRICK_LINES} hot={hot || ready} mark={null} />
            </group>
          )}
        </Carry>
      </Riser>
      <Riser up={v.built && !v.ran} depth={1.8}>
        <Plate text={ready ? '拖进入口，或者点它' : '这就是它自己的说明书'} position={[-0.85, 0.5, 3.0]} rotation={[-0.8, 0, 0]} width={3.0} height={0.44} size={0.36} />
      </Riser>
      <Riser up={v.ran && stage >= 5} depth={1.6}>
        <PushButton position={[-1.6, 0.1, 3.2]} rotation={[0.3, 0, 0]} radius={0.42} color={won ? '#f5c451' : '#ff9a4d'} lit disabled={!live} onPress={() => dispatch(won ? { type: 'flip' } : { type: 'retry' })} />
        <Plate text={won ? (state.flips ? `改口 ${state.flips} 次，错 ${state.flips + 1} 次` : '让判官改口') : '拿出来，重新猜'} position={[0.2, 0.36, 3.2]} rotation={[-0.75, 0, 0]} width={2.6} height={0.46} size={0.38} />
      </Riser>

      {/* judges to choose from */}
      <group position={[-7.75, 0, -1.6]} rotation={[0, 0.2, 0]}>
        <Block mat="walnut" tint="#a07e62" size={[2.6, 4.3, 0.3]} position={[0, 2.15, -0.2]} bevel={0.08} />
        <Print text={`拆穿 ${defeated} / ${REQUIRED_DEFEATS}`} height={0.42} glow color={defeated >= REQUIRED_DEFEATS ? '#8df0b4' : '#f0dcb4'} position={[0, 3.92, -0.03]} />
        {DECIDERS.map((x, i) => {
          const on = i === state.decider;
          const xv = verdictOf(state, x.id);
          return (
            <group key={x.id} position={[0, 3.3 - i * 0.7, on ? 0.16 : 0.04]}>
              <Press onPress={() => dispatch({ type: 'pick', index: i })} disabled={!live || on} sound="relay">
                {(hot) => (
                  <>
                    <Block mat={on ? 'brass' : 'iron'} tint={on ? '#ffd587' : hot ? '#a89468' : undefined} size={[2.3, 0.58, 0.24]} bevel={0.05} />
                    <Block mat="enamel" tint={on ? '#3a2408' : '#14201f'} size={[2.14, 0.44, 0.05]} position={[0, 0, 0.12]} bevel={0.03} cast={false} />
                    <Print text={x.name} height={0.4} glow color={on ? '#ffd27a' : '#cdbb92'} position={[0.18, 0, 0.15]} />
                    <Jewel position={[-0.86, 0, 0.16]} radius={0.12} color={roundCorrect(x, xv) ? '#43d17c' : '#ff6a4d'} on={xv.ran} />
                  </>
                )}
              </Press>
            </group>
          );
        })}
      </group>

      {/* so what follows? */}
      <Riser up={defeated >= REQUIRED_DEFEATS || state.conclusion !== null} depth={2.2}>
        <group position={[4.3, 0.78, 2.75]} rotation={[-0.62, 0, 0]}>
          <Block mat="walnut" tint="#b08a68" size={[5.7, 1.86, 0.24]} position={[0, 0, -0.16]} bevel={0.08} />
          {CONCLUSIONS.map((c, i) => {
            const on = state.conclusion === c.id;
            return (
              <group key={c.id} position={[0, 0.58 - i * 0.58, on ? 0.08 : 0]}>
                <Press onPress={() => dispatch({ type: 'conclude', id: c.id })} disabled={!live} sound="relay">
                  {(hot) => (
                    <>
                      <Block mat="ceramic" tint={on ? '#e8d096' : hot ? '#d9cba6' : '#a99e86'} size={[5.4, 0.5, 0.08]} bevel={0.04} />
                      <Jewel position={[-2.42, 0, 0.05]} radius={0.11} color="#ffb340" on={on} />
                      <Print text={SHORT[c.id]} height={0.36} color="#1f1407" position={[0.18, 0, 0.045]} />
                    </>
                  )}
                </Press>
              </group>
            );
          })}
        </group>
      </Riser>

      <group position={[-0.35, 6.15, -2.0]}>
        <Block mat="blackSteel" size={[9.9, 0.7, 0.2]} position={[0, 0, -0.1]} bevel={0.06} />
        {[-1, 1].map((s) => (
          <Block key={s} mat="brass" size={[9.94, 0.05, 0.24]} position={[0, s * 0.35, -0.08]} cast={false} />
        ))}
        <Engraving key={line.text} glow text={line.text} height={0.42} color={line.tone} position={[0, 0, 0.012]} />
      </group>
    </group>
  );
}
