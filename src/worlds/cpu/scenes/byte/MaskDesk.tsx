import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import type { GradeResult } from '../../../../platform/contracts.ts';
import { Knob, PushButton, useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block, GlassDisplay } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { useBenchDrag } from '../../../../platform/three/useBenchDrag.ts';
import { decodeV8, describeV8, hex2 } from '../../engine/v8.ts';
import { BIT_PUZZLES, bin8, checkPuzzle, choiceProgram, inputOf, isSwept, maskEffect, runChoice, sweepMap, type BitOp, type V03Action, type V03State } from '../../levels/v03Runtime.ts';
import { FACE_Z, OnDesk } from '../hall/Hall.tsx';
import { AMBER, DIM, FLAT, GREEN, Key, Lamps, RED } from '../hall/parts.tsx';

/** Place three: eight bits slide under eight mask blocks, or ride once round a ring. */

const OPS: readonly BitOp[] = ['AND', 'OR', 'XOR', 'ROT'];
const OP_LABEL: Record<BitOp, string> = { AND: '与', OR: '或', XOR: '异或', ROT: '循环右移' };
const PITCH = 0.9;
const colX = (col: number) => -4.05 + col * PITCH;
// everything stays above z = 1.2: the panel strip covers the foot of the desk
const IN_Z = -1.62;
const GATE_Z = -0.62;
const OUT_Z = 0.4;
const GOAL_Z = 0.98;
const EFFECT = {
  keep: { text: '留', tint: '#8fa79c' },
  clear: { text: '清', tint: '#3a2723' },
  set: { text: '置', tint: '#f0b040' },
  flip: { text: '翻', tint: '#58b9cf' },
} as const;

const coin = new THREE.CylinderGeometry(0.34, 0.36, 0.14, 36);
const small = new THREE.CylinderGeometry(0.2, 0.21, 0.08, 28);
const ONE = '#f3d692';
const ZERO = '#39433f';

function Coin({ bit, position, tint, rotation, size = 'big' }: { bit: number; position: V3; tint?: string; rotation?: V3; size?: 'big' | 'small' }) {
  return (
    <group position={[...position]} rotation={rotation ? [...rotation] : undefined}>
      <mesh geometry={size === 'big' ? coin : small} material={material('ceramic', tint ?? (bit ? ONE : ZERO))} castShadow receiveShadow />
      <Engraving text={String(bit)} mono height={size === 'big' ? 0.52 : 0.34} weight={700} color={bit ? '#1d1405' : '#dbe4dc'} position={[0, size === 'big' ? 0.075 : 0.045, 0]} rotation={FLAT} />
    </group>
  );
}

/** One mask block in its slot. Push it up for 0, pull it down for 1, or just press it. */
function MaskBlock({ col, on, op, live, onToggle }: { col: number; on: boolean; op: BitOp; live: boolean; onToggle: () => void }) {
  const ref = useRef<THREE.Group>(null);
  const root = useRef<THREE.Group>(null);
  const active = op !== 'ROT';
  const { hot, handlers } = useHot(live && active, 'ns-resize');
  const start = useBenchDrag(live && active);
  const [held, setHeld] = useState<number | null>(null);
  const slide = useSpring(held ?? (on ? 0.14 : -0.14), 520, 26);
  const lift = useSpring(active ? 0.2 : 0.02, 260, 22);
  useFrame(() => {
    ref.current!.position.z = slide.current;
    ref.current!.position.y = lift.current;
  });
  const effect = EFFECT[active ? maskEffect(op, on ? 1 : 0) : 'keep'];
  const down = (e: ThreeEvent<PointerEvent>) => {
    const g = root.current!;
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0).transformDirection(g.matrixWorld), e.point);
    const z0 = g.worldToLocal(e.point.clone()).z;
    let now = on ? 0.14 : -0.14;
    let moved = false;
    start(e, {
      plane,
      move(p) {
        const dz = g.worldToLocal(p.clone()).z - z0;
        if (Math.abs(dz) > 0.07) moved = true;
        if (moved) setHeld((now = THREE.MathUtils.clamp((on ? 0.14 : -0.14) + dz, -0.18, 0.18)));
      },
      finish(commit) {
        setHeld(null);
        if (!commit || (moved && now > 0 === on)) return;
        sfx('toggle', { pitch: on ? 0.85 : 1.1 });
        onToggle();
      },
    });
  };
  return (
    <group ref={root} position={[colX(col), 0, GATE_Z]}>
      <Block mat="blackSteel" size={[0.8, 0.06, 1.12]} position={[0, 0.03, 0]} bevel={0.02} cast={false} />
      <group ref={ref} {...handlers} onPointerDown={live && active ? down : undefined}>
        <Block mat="enamel" tint={active ? effect.tint : '#4c5752'} size={[0.74, 0.34, 0.8]} bevel={0.08} />
        <Engraving text={active ? (on ? '1' : '0') : ''} mono height={0.5} weight={700} color={effect.text === '清' ? '#f1d9c8' : '#17120a'} position={[0, 0.176, -0.16]} rotation={FLAT} />
        <Engraving text={active ? effect.text : ''} height={0.32} weight={700} color={effect.text === '清' ? '#f1a98e' : '#17120a'} position={[0, 0.176, 0.24]} rotation={FLAT} />
        {hot ? <Block mat="brass" size={[0.8, 0.05, 0.92]} position={[0, -0.13, 0]} bevel={0.02} cast={false} /> : null}
      </group>
    </group>
  );
}

/** Eight coins roll from the input row, under the blocks, to the result row. Purely a replay of finished values. */
function Runners({ x, out, op, mask, tick }: { x: number; out: number; op: BitOp; mask: number; tick: number }) {
  const refs = useRef<(THREE.Group | null)[]>([]);
  const t = useRef(9);
  const seen = useRef(tick);
  useEffect(() => {
    if (seen.current === tick) return;
    seen.current = tick;
    t.current = stageBridge.motionReduced() || op === 'ROT' ? 9 : 0;
  }, [tick, op]);
  useFrame((_, dt) => {
    if (t.current > 3) return;
    t.current += Math.min(dt, 0.05);
    refs.current.forEach((g, col) => {
      if (!g) return;
      const k = (t.current - col * 0.045) / 0.5;
      g.visible = k > 0 && k < 1;
      if (!g.visible) return;
      const z = IN_Z + (OUT_Z - IN_Z) * k;
      const gate = Math.max(0, 1 - Math.abs(z - GATE_Z) / 0.5);
      g.position.set(colX(col), 0.2 + 0.36 * gate, z);
      const effect = maskEffect(op, (mask >> (7 - col)) & 1);
      g.rotation.x = effect === 'flip' ? Math.PI * THREE.MathUtils.smoothstep(k, 0.35, 0.75) : 0;
      g.children[0].visible = k < 0.5 || effect === 'flip';
      g.children[1].visible = k >= 0.5 && effect !== 'flip';
    });
  });
  return (
    <group>
      {Array.from({ length: 8 }, (_, col) => {
        const [a, b] = [(x >> (7 - col)) & 1, (out >> (7 - col)) & 1];
        return (
          <group key={col} ref={(g) => void (refs.current[col] = g)} visible={false}>
            <Coin bit={a} position={[0, 0, 0]} />
            <Coin bit={b} position={[0, 0, 0]} />
          </group>
        );
      })}
    </group>
  );
}

const RING_R = 1.62;
const RING_AT: V3 = [-0.72, 6.32, FACE_Z + 0.12];
const angleOfCol = (col: number) => (col + 0.5) * (Math.PI / 4);

/** The rotor carries the eight input bits; the fixed rim says which place each stop is. Clockwise is right. */
function Ring({ x, rot, active, live, onTurn }: { x: number; rot: number; active: boolean; live: boolean; onTurn: (n: number) => void }) {
  const root = useRef<THREE.Group>(null);
  const rotor = useRef<THREE.Group>(null);
  const [held, setHeld] = useState<number | null>(null);
  const { hot, handlers } = useHot(live, 'grab');
  const start = useBenchDrag(live);
  const shown = active ? rot : 0;
  const turn = useSpring(held ?? shown, held === null ? 170 : 900, held === null ? 15 : 58);
  const coins = useRef<(THREE.Group | null)[]>([]);
  useFrame(() => {
    const a = (turn.current * Math.PI) / 4;
    rotor.current!.rotation.z = -a;
    for (const c of coins.current) if (c) c.rotation.z = a;
  });
  const down = (e: ThreeEvent<PointerEvent>) => {
    const g = root.current!;
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1).transformDirection(g.matrixWorld), e.point);
    let last: number | null = null;
    let raw = shown;
    let sent = shown;
    start(e, {
      plane,
      move(p) {
        const q = g.worldToLocal(p.clone());
        const a = Math.atan2(q.x, q.y);
        if (last !== null) {
          let d = a - last;
          if (d > Math.PI) d -= 2 * Math.PI;
          if (d < -Math.PI) d += 2 * Math.PI;
          raw = THREE.MathUtils.clamp(raw + d / (Math.PI / 4), 0, 7);
          setHeld(raw);
          const n = Math.round(raw);
          if (n !== sent) {
            sent = n;
            sfx('tick', { gain: 0.8, pitch: 0.85 + n * 0.05 });
            onTurn(n);
          }
        }
        last = a;
      },
      finish: () => setHeld(null),
    });
  };
  const spokes = active ? (held === null ? rot : Math.round(held)) : 0;
  return (
    <group ref={root} position={[...RING_AT]}>
      <mesh material={material('brass')} rotation={[Math.PI / 2, 0, 0]} position={[0, 0, -0.06]} castShadow receiveShadow>
        <cylinderGeometry args={[RING_R + 0.86, RING_R + 0.92, 0.12, 72]} />
      </mesh>
      <mesh material={material('enamel', '#122722')} rotation={[Math.PI / 2, 0, 0]} position={[0, 0, -0.03]}>
        <cylinderGeometry args={[RING_R + 0.78, RING_R + 0.78, 0.12, 72]} />
      </mesh>
      {Array.from({ length: 8 }, (_, col) => {
        const a = angleOfCol(col);
        return <Engraving key={col} text={`${7 - col} 位`} height={0.32} color="#d9c797" position={[Math.sin(a) * (RING_R + 0.56), Math.cos(a) * (RING_R + 0.56), 0.04]} />;
      })}
      {/* the seam: what passes it on the right comes back in on the left */}
      <Block mat="copper" size={[0.07, 0.86, 0.06]} position={[0, RING_R + 0.34, 0.05]} bevel={0.02} cast={false} />
      <group ref={rotor} {...handlers} onPointerDown={live ? down : undefined}>
        <mesh material={material('steel', hot ? '#d5dde4' : '#8c969c')} rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.05]} castShadow>
          <cylinderGeometry args={[RING_R + 0.26, RING_R + 0.3, 0.12, 72]} />
        </mesh>
        <mesh material={material('enamel', '#1d3a31')} rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.07]}>
          <cylinderGeometry args={[RING_R - 0.4, RING_R - 0.38, 0.12, 60]} />
        </mesh>
        {Array.from({ length: 8 }, (_, col) => {
          const a = angleOfCol(col);
          const wrapped = col + spokes > 7;
          return (
            <group key={col} position={[Math.sin(a) * (RING_R - 0.06), Math.cos(a) * (RING_R - 0.06), 0.16]}>
              <group ref={(g) => void (coins.current[col] = g)}>
                <Coin bit={(x >> (7 - col)) & 1} position={[0, 0, 0]} rotation={[Math.PI / 2, 0, 0]} tint={!active ? '#5b6661' : wrapped ? '#ef8a4a' : undefined} />
              </group>
            </group>
          );
        })}
      </group>
      <group position={[0, 0, 0.15]}>
        <Engraving glow={active} text={active ? `循环右移 ${rot} 位` : '没接上'} height={0.44} weight={700} color={active ? AMBER : '#6c7a72'} position={[0, 0.2, 0]} />
        <Engraving text={active ? (rot ? `${rot} 位绕过接缝` : '顺时针拨') : '旋到「循环右移」'} height={0.27} color="#c9d3c6" position={[0, -0.28, 0]} />
      </group>
    </group>
  );
}

const LAMP_PITCH = 0.262;
const LAMP_AT: readonly V3[] = Array.from({ length: 256 }, (_, i): V3 => [((i & 15) - 7.5) * LAMP_PITCH, (7.5 - (i >> 4)) * LAMP_PITCH, 0.05]);
const SWEEP_S = 1.1;

/** 256 lamps, one per input byte. They stay dark until the player says "try them all". */
function LampField({ map, x, live, puzzle, onPick }: { map: readonly boolean[] | null; x: number; live: boolean; puzzle: number; onPick: (x: number) => void }) {
  const [front, setFront] = useState(256);
  const clock = useRef(9);
  const last = useRef({ on: map !== null, puzzle });
  const on = map !== null;
  if (last.current.on !== on || last.current.puzzle !== puzzle) {
    // only a fresh trial sweeps; coming back to a finished question shows it at once
    if (on && last.current.puzzle === puzzle && !stageBridge.motionReduced()) clock.current = 0;
    last.current = { on, puzzle };
  }
  useFrame((_, dt) => {
    if (clock.current > SWEEP_S + 0.2) {
      if (front !== 256) setFront(256);
      return;
    }
    clock.current += Math.min(dt, 0.05);
    const row = Math.min(16, Math.floor((clock.current / SWEEP_S) * 16)) * 16;
    if (row !== front) {
      sfx('tick', { gain: 0.25, pitch: 0.7 + row / 400 });
      setFront(row);
    }
  });
  const upTo = clock.current <= SWEEP_S ? Math.min(front, Math.floor((clock.current / SWEEP_S) * 16) * 16) : 256;
  const colors = useMemo(() => LAMP_AT.map((_, i) => (map && i < upTo ? (map[i] ? '#4fc47a' : '#f0523c') : null)), [map, upTo]);
  return (
    <group>
      <Lamps at={LAMP_AT} size={0.17} colors={colors} dark="#2a2f2a" onPick={live ? onPick : undefined} />
      <mesh position={[LAMP_AT[x][0], LAMP_AT[x][1], 0.1]}>
        <ringGeometry args={[0.13, 0.17, 24]} />
        <meshBasicMaterial color="#fff2c8" toneMapped={false} />
      </mesh>
    </group>
  );
}

export function MaskDesk({ state, dispatch, live, grade }: { state: V03State; dispatch: (a: V03Action) => void; live: boolean; grade: GradeResult | null }) {
  const i = state.selected;
  const p = BIT_PUZZLES[i];
  const c = state.choices[i];
  const x = inputOf(state);
  const out = runChoice(c, x);
  const goal = p.target(x);
  const swept = isSwept(state, i);
  const map = useMemo(() => (swept ? sweepMap(i, c) : null), [swept, i, c]);
  const right = map ? map.filter(Boolean).length : 0;
  const status = useMemo(() => BIT_PUZZLES.map((_, k) => isSwept(state, k) && checkPuzzle(k, state.choices[k]).correct === 256), [state]);
  const words = useMemo(() => {
    const prog = choiceProgram(c);
    return [0, 2].map((a) => (prog.bytes[a] << 8) | prog.bytes[a + 1]);
  }, [c]);
  const lines = useMemo(
    () => [
      { text: `目标：${p.title}`, size: 0.42, color: AMBER },
      ...words.map((w) => ({ text: `${hex2(w >> 8)} ${hex2(w)}　${describeV8(decodeV8(w))}`, size: 0.36, color: '#d9e4d6' })),
    ],
    [p, words]
  );
  const turn = (n: number) => {
    if (c.op !== 'ROT') dispatch({ type: 'op', op: 'ROT' });
    dispatch({ type: 'rot', n });
  };
  const opIndex = OPS.indexOf(c.op);
  return (
    <group>
      <group position={[-5.75, 6.32, FACE_Z + 0.04]}>
        <Block mat="brass" size={[4.75, 5.42, 0.07]} bevel={0.05} />
        <Block mat="blackSteel" size={[4.6, 5.28, 0.09]} bevel={0.04} />
        <group position={[0, 0.42, 0]}>
          <LampField map={map} x={x} live={live} puzzle={i} onPick={(v) => (sfx('tick'), dispatch({ type: 'probe', x: v }))} />
        </group>
        <Engraving glow text={!map ? '256 种输入，都会对吗？' : right === 256 ? '256 种输入全对' : `对 ${right} 种，错 ${256 - right} 种`} height={0.42} color={!map ? AMBER : right === 256 ? GREEN : RED} position={[0, -2.02, 0.06]} />
        <Engraving glow text={map && right < 256 ? '点一盏红灯，看它错在哪' : '每盏灯是一个输入'} height={0.29} color={DIM} position={[0, -2.42, 0.06]} />
      </group>
      <Ring x={x} rot={c.rot} active={c.op === 'ROT'} live={live} onTurn={turn} />
      <GlassDisplay position={[4.55, 7.75, FACE_Z + 0.16]} width={5.1} height={1.62} lines={lines} />
      <group position={[4.55, 5.3, FACE_Z + 0.1]}>
        <GlassDisplay
          position={[0, 0, 0]}
          width={5.1}
          height={2.0}
          lines={[
            { text: `输入 ${bin8(x)}`, size: 0.42, color: '#d8c89c' },
            { text: `结果 ${bin8(out)}`, size: 0.5, color: out === goal ? GREEN : RED },
            { text: `目标 ${bin8(goal)}`, size: 0.42, color: '#d8c89c' },
          ]}
        />
      </group>

      <OnDesk x={0}>
        <Block mat="blackSteel" size={[7.6, 0.06, 3.3]} position={[-0.9, 0.0, -0.32]} bevel={0.04} cast={false} />
        {Array.from({ length: 8 }, (_, col) => {
          const b = 7 - col;
          const bad = ((out ^ goal) >> b) & 1;
          return (
            <group key={col}>
              <Block mat="steel" size={[0.09, 0.05, 2.7]} position={[colX(col) - PITCH / 2, 0.05, -0.5]} cast={false} bevel={0.02} />
              <InputCoin bit={(x >> b) & 1} col={col} live={live} onPress={() => dispatch({ type: 'probe', x: x ^ (1 << b) })} />
              <MaskBlock col={col} on={((c.mask >> b) & 1) === 1} op={c.op} live={live} onToggle={() => dispatch({ type: 'toggleBit', bit: b })} />
              <Coin bit={(out >> b) & 1} position={[colX(col), 0.12, OUT_Z]} tint={bad ? '#d9513c' : undefined} />
              <Coin size="small" bit={(goal >> b) & 1} position={[colX(col), 0.07, GOAL_Z]} />
            </group>
          );
        })}
        <Runners x={x} out={out} op={c.op} mask={c.mask} tick={state.tick} />
        {(
          [
            ['输入', IN_Z],
            [c.op === 'ROT' ? '不用' : '掩码', GATE_Z],
            ['结果', OUT_Z],
            ['目标', GOAL_Z],
          ] as const
        ).map(([text, at]) => (
          <Engraving key={at} text={text} height={0.36} color="#eadfb9" position={[-4.75, 0.05, at]} rotation={FLAT} align="right" />
        ))}
        {BIT_PUZZLES.map((q, k) => (
          <Key key={q.id} position={[-6.95, 0.02, -1.66 + k * 0.55]} width={1.95} depth={0.45} label={`${k + 1} ${q.short}`} size={0.3} active={k === i} state={grade && !grade.passed && !grade.checks[k]?.passed ? 'fail' : status[k] ? 'done' : 'todo'} disabled={!live} onPress={() => dispatch({ type: 'select', index: k })} />
        ))}
        <Knob position={[4.55, 0.02, -0.5]} radius={0.55} reach={1.5} steps={4} sweep={[-Math.PI * 0.42, Math.PI * 0.42]} value={opIndex / 3} disabled={!live} onChange={(v) => dispatch({ type: 'op', op: OPS[Math.round(v * 3)] })}>
          {OPS.map((op, k) => {
            const a = -Math.PI * 0.42 + (Math.PI * 0.84 * k) / 3;
            // four characters in one line would run under the button beside the knob
            const rows = op === 'ROT' ? ['循环', '右移'] : [OP_LABEL[op]];
            return rows.map((row, j) => (
              <Engraving key={op + row} glow={k === opIndex} text={row} height={0.4} color={k === opIndex ? '#ffc65a' : '#cdbf97'} position={[Math.sin(a) * 1.2, 0.03, (j - (rows.length - 1) / 2) * 0.38 - Math.cos(a) * 1.12]} rotation={FLAT} />
            ));
          })}
        </Knob>
        <Key position={[3.85, 0.02, 0.86]} width={1.2} depth={0.56} label="退一位" size={0.3} state="none" disabled={!live || c.op !== 'ROT' || c.rot === 0} onPress={() => turn(c.rot - 1)} />
        <Key position={[5.25, 0.02, 0.86]} width={1.2} depth={0.56} label="转一位" size={0.3} state="none" disabled={!live || c.op !== 'ROT' || c.rot === 7} onPress={() => turn(c.rot + 1)} />
        <PushButton position={[6.75, 0.02, -0.3]} radius={0.5} color="#7fd08a" lit={!swept} disabled={!live || swept} onPress={() => dispatch({ type: 'sweep' })}>
          <Engraving text="全部试一遍" height={0.36} color="#efe3c0" position={[-0.05, 0.03, 1.02]} rotation={FLAT} />
        </PushButton>
      </OnDesk>
    </group>
  );
}

function InputCoin({ bit, col, live, onPress }: { bit: number; col: number; live: boolean; onPress: () => void }) {
  const { hot, handlers } = useHot(live);
  return (
    <group {...handlers} onClick={(e) => (e.stopPropagation(), live && e.delta < 6 && (sfx('toggle', { gain: 0.6 }), onPress()))}>
      <Coin bit={bit} position={[colX(col), hot ? 0.17 : 0.12, IN_Z]} />
    </group>
  );
}
