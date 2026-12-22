import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import type { GradeResult } from '../../../../platform/contracts.ts';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block, GlassDisplay, PunchPlate, type DisplayLine } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { useBenchDrag } from '../../../../platform/three/useBenchDrag.ts';
import { decodeFloat8, encodeFloat8, float8Groups, formatDyadic, isNormalized, listFloat8Values, splitFloat8 } from '../../engine/float8.ts';
import { decodeInt } from '../../engine/integers.ts';
import { focusRound } from '../../levels/common.ts';
import { D03_ROUNDS, d03RoundLabel, orderSum, type D03Action, type D03State } from '../../levels/D03.runtime.ts';
import { motionReduced } from '../stageKit.tsx';
import { nearestIndex } from '../stageMath.ts';
import { CardBoard } from '../../../../platform/three/kit/CardBoard.tsx';

const VALUES = listFloat8Values();
const SORTED = VALUES.map((v) => v.value);
const NEAR = VALUES.filter((v) => v.value >= 0 && v.value <= 1);
const NEAR_SORTED = NEAR.map((v) => v.value);

interface Rail {
  readonly at: V3;
  readonly tilt: number;
  readonly half: number;
  readonly x: (v: number) => number;
  readonly v: (x: number) => number;
  readonly list: typeof VALUES;
  readonly sorted: readonly number[];
}
/** The whole range, and 0 … 1 again eleven times wider. */
const MAIN: Rail = { at: [0, 0.98, -0.9], tilt: -0.72, half: 6.05, x: (v) => v * 0.775, v: (x) => x / 0.775, list: VALUES, sorted: SORTED };
const ZOOM: Rail = { at: [0, 2.35, -3.5], tilt: -0.5, half: 5.7, x: (v) => -5.2 + v * 10.4, v: (x) => (x + 5.2) / 10.4, list: NEAR, sorted: NEAR_SORTED };

/** Tick height from the local spacing: fine graduations near 0 are short, coarse ones far out are tall. */
function tickHeight(value: number): number {
  const i = SORTED.indexOf(value);
  const lo = SORTED[Math.max(0, i - 1)];
  const hi = SORTED[Math.min(SORTED.length - 1, i + 1)];
  const gap = (hi - lo) / (i === 0 || i === SORTED.length - 1 ? 1 : 2);
  return 0.14 + 0.36 * THREE.MathUtils.clamp((Math.log2(gap) + 7) / 6, 0, 1);
}

const tickMaterial = new THREE.MeshStandardMaterial({ metalness: 0.4, roughness: 0.4 });
const EVEN = new THREE.Color('#2a1a08');
const ODD = new THREE.Color('#1d5a68');
const HIT = new THREE.Color('#ff9f1c');

function Ticks({ rail, value }: { rail: Rail; value: number | null }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const mesh = ref.current!;
    rail.list.forEach((t, i) => {
      const h = tickHeight(t.value) * (t.value === value ? 1.25 : 1);
      const w = rail === ZOOM ? 0.035 : 0.022;
      mesh.setMatrixAt(i, m.makeScale(t.value === value ? w * 2.4 : w, h, 0.02).setPosition(rail.x(t.value), -0.12 + h / 2, 0.125));
      // a new tint for every exponent: the spacing doubles exactly where the colour changes
      mesh.setColorAt(i, t.value === value ? HIT : splitFloat8(t.pattern).exponentField % 2 === 0 ? EVEN : ODD);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [rail, value]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, rail.list.length]} material={tickMaterial}>
      <boxGeometry />
    </instancedMesh>
  );
}

function Bar({ rail, value, children }: { rail: Rail; value: number | null; children?: React.ReactNode }) {
  const marks = rail === MAIN ? [-7.5, -6, -4, -2, -1, 0, 1, 2, 4, 6, 7.5] : [0, 1 / 8, 1 / 4, 1 / 2, 3 / 4, 1];
  return (
    <group position={[...rail.at]} rotation={[rail.tilt, 0, 0]}>
      <Block mat="paper" tint="#cfc4a8" size={[rail.half * 2, 1.02, 0.22]} bevel={0.04} />
      <Block mat="brass" size={[rail.half * 2 + 0.02, 0.05, 0.25]} position={[0, 0.5, 0]} bevel={0.02} />
      <Block mat="brass" size={[rail.half * 2 + 0.02, 0.05, 0.25]} position={[0, -0.5, 0]} bevel={0.02} />
      {[-1, 1].map((s) => (
        <Block key={s} mat="blackSteel" size={[0.3, 1.24, 0.4]} position={[s * (rail.half + 0.08), 0, 0]} bevel={0.05} />
      ))}
      <Ticks rail={rail} value={value} />
      {marks.map((v) => (
        <Engraving key={v} text={rail === MAIN ? String(v).replace('-', '−') : formatDyadic(v)} height={0.28} color="#20150a" position={[rail.x(v), -0.29, 0.118]} />
      ))}
      {children}
    </group>
  );
}

/** Brass slider with a hairline: it stands on the value the byte holds. */
function Slider({ rail, value, held }: { rail: Rail; value: number | null; held: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const inside = value !== null && (rail === MAIN || (value >= 0 && value <= 1));
  const x = useSpring(rail.x(inside ? value! : 0), held ? 700 : 170, held ? 46 : 21);
  const show = useSpring(inside ? 1 : 0, 120, 18);
  useFrame(() => {
    ref.current!.position.x = x.current;
    ref.current!.position.z = 0.02 + (1 - show.current) * 0.6;
    ref.current!.scale.setScalar(Math.max(0.001, show.current));
  });
  return (
    <group ref={ref}>
      {[-1, 1].map((s) => (
        <Block key={s} mat="brass" size={[0.07, 1.24, 0.36]} position={[s * 0.3, 0, 0.04]} bevel={0.02} />
      ))}
      <Block mat="brass" size={[0.67, 0.12, 0.38]} position={[0, 0.62, 0.04]} bevel={0.03} />
      <Block mat="brass" size={[0.67, 0.12, 0.38]} position={[0, -0.62, 0.04]} bevel={0.03} />
      <mesh material={material('blackSteel')} position={[0, 0.78, 0.06]} castShadow>
        <cylinderGeometry args={[0.13, 0.17, 0.24, 24]} />
      </mesh>
      <mesh material={material('glass')} position={[0, 0, 0.2]}>
        <boxGeometry args={[0.54, 1.12, 0.05]} />
      </mesh>
      <mesh position={[0, 0, 0.235]}>
        <planeGeometry args={[0.022, 1.12]} />
        <meshBasicMaterial color="#ff5a3c" toneMapped={false} />
      </mesh>
    </group>
  );
}

/** Red enamel pointer for the number that has to be stored. It may well stand between two ticks. */
function Target({ rail, value }: { rail: Rail; value: number }) {
  return (
    <group position={[rail.x(value), 0.56, 0.17]}>
      <mesh rotation={[Math.PI, 0, 0]} position={[0, 0.02, 0.02]} castShadow>
        <coneGeometry args={[0.12, 0.3, 4]} />
        <meshPhysicalMaterial color="#d63a2a" emissive="#d63a2a" emissiveIntensity={0.35} roughness={0.35} clearcoat={1} />
      </mesh>
      <group position={[0, 0.42, 0.04]} rotation={[0.3, 0, 0]}>
        <Block mat="enamel" tint="#a92e20" size={[1.02, 0.42, 0.06]} bevel={0.03} />
        <Engraving text={formatDyadic(value)} height={0.32} color="#fff1dd" position={[0, 0, 0.035]} />
      </group>
    </group>
  );
}

/** What did not fit falls off the ruler and stays on the bench, with its size written on it. */
function Crumb({ x, lost, tick }: { x: number; lost: number; tick: string }) {
  const ref = useRef<THREE.Group>(null);
  const t = useRef(9);
  useEffect(() => {
    t.current = motionReduced() || lost === 0 ? 9 : 0;
    if (lost !== 0) sfx('wall', { pitch: 1.5, gain: 0.7 });
  }, [tick, lost]);
  useFrame((_, dt) => {
    const g = ref.current!;
    t.current += Math.min(dt, 0.05);
    const T = 0.62;
    const s = Math.min(t.current, T);
    const bounce = t.current > T ? Math.abs(Math.sin((t.current - T) * 13)) * 0.16 * Math.exp(-(t.current - T) * 6) : 0;
    const u = s / T;
    g.position.set(x + 0.35 * u, 1.55 * (1 - u * u) + 0.15 + bounce, -0.35 + 1.35 * u);
    g.rotation.set(-u * Math.PI * 2, 0.25 * u, 0);
    g.visible = lost !== 0;
  });
  return (
    <group ref={ref}>
      <Block mat="enamel" tint="#c93b2b" size={[1.5, 0.42, 0.56]} bevel={0.05} />
      <Engraving text={`丢了 ${formatDyadic(Math.abs(lost))}`} height={0.38} weight={700} color="#fff1dd" position={[0, 0.212, 0]} rotation={[-Math.PI / 2, 0, 0]} />
      <Engraving text={`丢了 ${formatDyadic(Math.abs(lost))}`} height={0.33} weight={700} color="#fff1dd" position={[0, 0, 0.282]} />
    </group>
  );
}

const SLOT = (k: number) => (k - 1) * 2.35;

/** The three numbers to add stand on a rail; the leftmost goes first. Drag one past its neighbour. */
function OrderRail({ state, values, live, dispatch }: { state: D03State; values: readonly number[]; live: boolean; dispatch: (a: D03Action) => void }) {
  return (
    <group position={[0, 0.62, 1.0]}>
      <Block mat="blackSteel" size={[7.2, 0.62, 0.6]} position={[0, -0.31, 0]} bevel={0.05} />
      <Block mat="walnut" size={[7.6, 0.16, 0.95]} position={[0, 0.08, 0]} bevel={0.05} />
      <Block mat="brass" size={[7.4, 0.03, 0.12]} position={[0, 0.17, 0]} cast={false} />
      {[0, 1].map((k) => (
        <Engraving key={k} text="+" height={0.5} color="#d8bd86" position={[(SLOT(k) + SLOT(k + 1)) / 2, 0.19, 0.02]} rotation={[-Math.PI / 2, 0, 0]} />
      ))}
      {values.map((v, i) => (
        <OrderBlock key={i} value={v} place={state.order.indexOf(i)} live={live} onSwap={(index) => dispatch({ type: 'swapOrder', index })} />
      ))}
    </group>
  );
}

function OrderBlock({ value, place, live, onSwap }: { value: number; place: number; live: boolean; onSwap: (index: number) => void }) {
  const ref = useRef<THREE.Group>(null);
  const [held, setHeld] = useState<number | null>(null);
  const x = useSpring(held ?? SLOT(place), held === null ? 170 : 900, held === null ? 19 : 55);
  const lift = useSpring(held === null ? 0 : 1, 220, 22);
  const { hot, handlers } = useHot(live, 'grab');
  const start = useBenchDrag(live);
  const at = useRef(place);
  at.current = place;
  useFrame(() => ref.current!.position.set(x.current, 0.18 + 0.32 * lift.current, 0));
  const h = value > 1 ? 0.92 : 0.5;
  const down = (e: ThreeEvent<PointerEvent>) => {
    const grab = e.point.x - ref.current!.getWorldPosition(new THREE.Vector3()).x;
    const origin = ref.current!.parent!;
    start(e, {
      plane: new THREE.Plane(new THREE.Vector3(0, 1, 0), -e.point.y),
      move(p) {
        const local = origin.worldToLocal(p.clone()).x - grab;
        setHeld(THREE.MathUtils.clamp(local, SLOT(0) - 0.5, SLOT(2) + 0.5));
        const want = THREE.MathUtils.clamp(Math.round(local / 2.35) + 1, 0, 2);
        if (want === at.current) return;
        onSwap(want > at.current ? at.current : at.current - 1);
        at.current += want > at.current ? 1 : -1;
        sfx('relay');
      },
      finish: () => setHeld(null),
    });
  };
  return (
    <group ref={ref} {...handlers} onPointerDown={live ? down : undefined}>
      <Block mat={value > 1 ? 'brass' : 'copper'} tint={hot ? '#e2b562' : undefined} size={[value > 1 ? 1.55 : 1.05, h, 0.72]} position={[0, h / 2, 0]} bevel={0.06} />
      <Block mat="paper" tint="#c9bb98" size={[value > 1 ? 1.2 : 0.84, 0.4, 0.04]} position={[0, h / 2, 0.365]} bevel={0.015} />
      <Engraving text={formatDyadic(value)} height={0.38} weight={700} color="#0d0703" position={[0, h / 2, 0.39]} />
    </group>
  );
}

const SUPER = ['⁰', '¹', '²', '³', '⁴'];
const power = (e: number) => `2${e < 0 ? '⁻' : ''}${SUPER[Math.abs(e)]}`;

/** `+.1010 × 2² = 2 1/2`: the byte written out the way the course does it. */
export function floatEquation(pattern: number): string {
  const f = splitFloat8(pattern);
  return `${f.sign ? '−' : '+'}.${f.mantissa.toString(2).padStart(4, '0')} × ${power(f.exponent)} = ${formatDyadic(decodeFloat8(pattern))}`;
}

function readout(state: D03State): readonly DisplayLine[] {
  const round = D03_ROUNDS[state.round];
  if (round.kind === 'encode') {
    const p = state.patterns[state.round];
    const err = round.target - decodeFloat8(p);
    const best = encodeFloat8(round.target);
    const note = !isNormalized(p)
      ? '尾数要从最左边的 1 开始抄'
      : p === best.pattern
        ? err === 0
          ? '一点不差'
          : `最近的刻度，还是差 ${formatDyadic(err)}`
        : `离 ${formatDyadic(round.target)} 还差 ${formatDyadic(err)}`;
    return [
      { text: floatEquation(p), size: 0.52, color: p === best.pattern ? '#7fe0a2' : '#ffb347' },
      { text: note, size: 0.32, color: isNormalized(p) ? '#c99a5c' : '#ff8d7e' },
    ];
  }
  if (round.kind === 'decode') {
    const pick = state.picks[state.round];
    return [
      { text: float8Groups(round.pattern), size: 0.56, color: '#ffb347' },
      { text: pick === null ? '它是多少？拖动滑块去指' : `你指的是 ${formatDyadic(decodeFloat8(pick))}`, size: 0.34, color: '#c99a5c' },
    ];
  }
  const sum = orderSum(state);
  const [a, b] = sum.steps;
  const ok = sum.stored === sum.exact;
  const step = (n: string, s: typeof a) => `${n} ${formatDyadic(s.exact)}${s.result.stored === s.exact ? ' 存得下' : ` 只存下 ${formatDyadic(s.result.stored)}`}`;
  return [
    { text: `得到 ${formatDyadic(sum.stored)}${ok ? '，一点没丢' : `，本该是 ${formatDyadic(sum.exact)}`}`, size: 0.48, color: ok ? '#7fe0a2' : '#ff8d7e' },
    { text: `${step('先', a)}，${step('再', b)}`, size: 0.31, color: '#c99a5c' },
  ];
}

export function RulerMachine({ state, dispatch, live, grade, closing }: { state: D03State; dispatch: (a: D03Action) => void; live: boolean; grade: GradeResult | null; closing: boolean }) {
  const round = D03_ROUNDS[state.round];
  const pick = state.picks[state.round];
  const sum = round.kind === 'order' ? orderSum(state) : null;
  const shown = closing ? decodeFloat8(state.free) : round.kind === 'encode' ? decodeFloat8(state.patterns[state.round]) : round.kind === 'decode' ? (pick === null ? null : decodeFloat8(pick)) : sum!.stored;
  const [held, setHeld] = useState(false);
  const canDrag = live && round.kind === 'decode' && !closing;
  const start = useBenchDrag(canDrag);
  const root = useRef<THREE.Group>(null);
  const last = useRef<number | null>(null);
  last.current = pick;

  const drag = (rail: Rail) => (e: ThreeEvent<PointerEvent>) => {
    setHeld(true);
    const p0 = e.point.clone();
    start(e, {
      plane: new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, Math.sin(-rail.tilt), Math.cos(rail.tilt)), p0),
      move(p) {
        const v = rail.v(root.current!.worldToLocal(p.clone()).x);
        const { pattern } = rail.list[nearestIndex(rail.sorted, v)];
        if (pattern === last.current) return;
        last.current = pattern;
        sfx('tick', { pitch: 0.9 + THREE.MathUtils.clamp(v, -8, 8) / 40, gain: 0.5 });
        dispatch({ type: 'pickValue', pattern });
      },
      finish: () => setHeld(false),
    });
  };
  const grabber = (rail: Rail) =>
    canDrag ? (
      <mesh position={[0, 0.1, 0.2]} visible={false} onPointerDown={drag(rail)} onPointerOver={() => (document.body.style.cursor = 'grab')} onPointerOut={() => (document.body.style.cursor = '')}>
        <boxGeometry args={[rail.half * 2, 1.7, 0.3]} />
      </mesh>
    ) : null;

  const failed = grade && !grade.passed ? focusRound(grade.focus) : null;
  const cards = D03_ROUNDS.map((r, i) => {
    const touched = r.kind === 'encode' ? state.patterns[i] !== 0 : r.kind === 'decode' ? state.picks[i] !== null : state.order.some((v, k) => v !== k);
    return { label: r.kind === 'order' ? '排一排加法' : d03RoundLabel(r), state: failed === i ? ('fail' as const) : touched ? ('done' as const) : ('todo' as const) };
  });
  const lines = useMemo(() => readout(state), [state]);
  const target = round.kind === 'encode' && !closing ? round.target : null;
  const best = target === null ? null : encodeFloat8(target);
  const lost = best && state.patterns[state.round] === best.pattern ? best.error : sum && !closing ? sum.exact - sum.stored : 0;

  const away = useSpring(closing ? 1 : 0, 16, 7.4);
  const upper = useRef<THREE.Group>(null);
  useFrame(() => {
    upper.current!.position.y = -7 * away.current;
    upper.current!.visible = away.current < 0.98;
  });
  return (
    <group ref={root}>
      <Bar rail={MAIN} value={shown}>
        <Slider rail={MAIN} value={shown} held={held} />
        {target !== null ? <Target rail={MAIN} value={target} /> : null}
        {grabber(MAIN)}
      </Bar>
      {[-4.6, 4.6].map((x) => (
        <Block key={x} mat="iron" size={[0.7, 0.9, 1]} position={[x, 0.42, -1.15]} bevel={0.06} />
      ))}
      <group ref={upper}>
        <Bar rail={ZOOM} value={shown}>
          <Slider rail={ZOOM} value={shown} held={held} />
          {grabber(ZOOM)}
          <group position={[-4.35, 0.76, 0.02]}>
            <Block mat="enamel" tint="#14201f" size={[2.5, 0.38, 0.06]} bevel={0.02} />
            <Engraving text="0 到 1 放大来看" height={0.3} color="#f3e6c8" position={[0, 0, 0.034]} />
          </group>
        </Bar>
        {[-4.4, 4.4].map((x) => (
          <Block key={x} mat="iron" size={[0.34, 2.5, 0.5]} position={[x, 1.15, -3.85]} bevel={0.05} />
        ))}
        {/* two wires tie the ends of the magnified stretch to their real places */}
        {[0, 1].map((v) => (
          <Wire key={v} from={[MAIN.x(v), 1.42, -1.25]} to={[ZOOM.x(v), 1.92, -3.35]} />
        ))}
        <GlassDisplay position={[1.35, 4.15, -4.5]} rotation={[-0.18, 0, 0]} width={7.2} height={1.1} lines={lines} />
        <Block mat="blackSteel" size={[0.2, 3.4, 0.2]} position={[-1.0, 1.9, -4.85]} />
        <Block mat="blackSteel" size={[0.2, 3.4, 0.2]} position={[3.7, 1.9, -4.85]} />
      </group>
      {round.kind === 'order' && !closing ? <OrderRail state={state} values={round.values} live={live} dispatch={dispatch} /> : null}
      <Crumb x={round.kind === 'order' ? 4.6 : MAIN.x(target ?? 0)} lost={lost} tick={`${state.round}:${state.tick}`} />
      <CardBoard position={[-7.35, 0.02, 1.75]} rotation={[-0.98, 0.2, 0]} cards={cards} value={closing ? -1 : state.round} live={live && !closing} onPick={(index) => dispatch({ type: 'selectRound', index })} />
      <Dials pattern={state.free} open={closing} />
    </group>
  );
}

function Wire({ from, to }: { from: V3; to: V3 }) {
  const { mid, q, len } = useMemo(() => {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const d = b.clone().sub(a);
    return { mid: a.clone().addScaledVector(d, 0.5), len: d.length(), q: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()) };
  }, [from, to]);
  return (
    <mesh position={mid} quaternion={q} material={material('brass')}>
      <cylinderGeometry args={[0.012, 0.012, len, 6]} />
    </mesh>
  );
}

/* ---------------- the last look: one byte on three dials ---------------- */

const S8 = { encoding: 'twosComplement', bits: 8 } as const;
export const byteReadings = (p: number) => ({ unsigned: p, signed: decodeInt(S8, p), float: decodeFloat8(p) });

function Gauge({ x, name, range, value, text }: { x: number; name: string; range: readonly [number, number]; value: number; text: string }) {
  const needle = useRef<THREE.Group>(null);
  const [lo, hi] = range;
  const a = useSpring(-2.2 + (4.4 * (value - lo)) / (hi - lo), 60, 7.5);
  useFrame(() => {
    needle.current!.rotation.z = -a.current;
  });
  const r = 1.72;
  const label = (v: number) => String(v).replace('-', '−');
  return (
    <group position={[x, 0, 0]}>
      <mesh material={material('brass')} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[r + 0.2, r + 0.28, 0.4, 72]} />
      </mesh>
      <mesh material={material('ceramic', '#efe5cf')} position={[0, 0, 0.205]}>
        <circleGeometry args={[r, 72]} />
      </mesh>
      {Array.from({ length: 33 }, (_, i) => {
        const t = -2.2 + (4.4 * i) / 32;
        const major = i % 8 === 0;
        return (
          <mesh key={i} position={[Math.sin(t) * (r - 0.17), Math.cos(t) * (r - 0.17), 0.215]} rotation={[0, 0, -t]}>
            <planeGeometry args={[major ? 0.045 : 0.018, major ? 0.24 : 0.13]} />
            <meshBasicMaterial color="#2a1c10" />
          </mesh>
        );
      })}
      <Engraving text={label(lo)} height={0.27} color="#2a1c10" position={[-0.98, -0.78, 0.216]} />
      <Engraving text={label(hi)} height={0.27} color="#2a1c10" position={[0.98, -0.78, 0.216]} />
      <group position={[0, -1.92, 0.24]}>
        <Block mat="enamel" tint="#14201f" size={[1.3, 0.44, 0.08]} bevel={0.03} />
        <Engraving text={name} height={0.33} color="#f3e6c8" position={[0, 0, 0.045]} />
      </group>
      <group ref={needle} position={[0, 0, 0.26]}>
        <mesh position={[0, 0.62, 0]}>
          <boxGeometry args={[0.055, 1.5, 0.02]} />
          <meshStandardMaterial color="#c7301f" emissive="#c7301f" emissiveIntensity={0.3} />
        </mesh>
      </group>
      <mesh material={material('brass')} position={[0, 0, 0.27]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.14, 0.17, 0.12, 28]} />
      </mesh>
      <GlassDisplay position={[0, -0.86, 0.3]} width={1.12} height={0.44} lines={[{ text, size: 0.4 }]} />
    </group>
  );
}

function Dials({ pattern, open }: { pattern: number; open: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const up = useSpring(open ? 1 : 0, 22, 7.2);
  useFrame(() => {
    ref.current!.position.y = -4.6 + 9 * up.current;
    ref.current!.visible = up.current > 0.01;
  });
  const v = byteReadings(pattern);
  return (
    <group>
      <group ref={ref} position={[0, -4.6, -4.6]} visible={false}>
        <Gauge x={-4.35} name="无符号" range={[0, 255]} value={v.unsigned} text={String(v.unsigned)} />
        <Gauge x={0} name="补码" range={[-128, 127]} value={v.signed} text={String(v.signed).replace('-', '−')} />
        <Gauge x={4.35} name="浮点" range={[-7.5, 7.5]} value={v.float} text={formatDyadic(v.float)} />
      </group>
      {open ? (
        <group position={[0, 2.02, -2.6]} rotation={[-0.16, 0, 0]} scale={1.75}>
          <PunchPlate pattern={pattern} width={1.9} caption={pattern.toString(2).padStart(8, '0')} />
        </group>
      ) : null}
    </group>
  );
}
