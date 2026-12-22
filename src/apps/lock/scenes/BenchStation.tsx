import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import { Forged, type Forge } from '../../../platform/exhibits/forge.tsx';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import { useHot, useSpring } from '../../../platform/three/kit/controls.tsx';
import { Block, type DisplayLine } from '../../../platform/three/kit/displays.tsx';
import { material } from '../../../platform/three/kit/materials.ts';
import { codeFont, uiFont } from '../../../platform/three/kit/Painting.tsx';
import type { V3 } from '../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { useBenchDrag } from '../../../platform/three/useBenchDrag.ts';
import { faultOf, gcd, LECTURE_KEY, publicOf, show, sum, weigh, type LockKey } from '../engine/knapsack.ts';
import { deliver, HEAVIEST, ORDERS } from '../engine/shop.ts';
import { benchKey, type LockState } from '../model.ts';
import { Balance, MOST } from './Balance.tsx';
import { Counter, Keys, seat, Signpost, Slip } from './fittings.tsx';
import type { StationProps } from './HallStation.tsx';
import { BankKey, Mover, NumberLock, Readout, TOP, Weight } from './parts.tsx';
import { CopperLamp } from './Rooms.tsx';

const SOFT = '#e3cfae', GOOD = '#7ff0b2', BAD = '#ff8b6e', GOLD = '#ffcf74';
const WALL = -3.9;

type Pair = { readonly a: readonly number[]; readonly b: readonly number[] } | null;
function benchLines(s: LockState, making: boolean, pair: Pair): DisplayLine[] {
  const key = making ? s.choice : benchKey(s), fault = faultOf(key), { multiplier, modulus } = key;
  if (making) {
    if (!s.trial) return [{ text: `挂出去的是 ${publicOf(key).join('、')}`, size: 0.4 }, { text: '私有的只有你知道。试锁一遍', size: 0.32, color: SOFT }];
    const bad = s.trial.filter((c) => !c.passed);
    return bad.length ? [{ text: bad[0].brief, size: 0.4, color: BAD }, { text: bad[1]?.brief ?? '只差这一处', size: 0.32, color: SOFT }] : [{ text: '人人能锁，只有店主能开', size: 0.42, color: GOOD }, { text: `${ORDERS.join('、')} 都还原对了`, size: 0.32, color: SOFT }];
  }
  if (!fault) return [{ text: `${multiplier} 和 ${modulus} 没有公因数`, size: 0.42, color: s.broke ? GOOD : undefined }, { text: pair ? `${show(pair.a)} 重 ${weigh(publicOf(key), pair.a)}，${show(pair.b)} 重 ${weigh(publicOf(key), pair.b)}，分得开了` : s.broke ? '16 条消息，16 个不同的总重' : '拨一拨模数，看哪些数会让两条消息一样重', size: 0.32, color: SOFT }];
  const head = { text: `${multiplier} 和 ${modulus} 都能被 ${fault.factor} 整除`, size: 0.38, color: BAD };
  // a broken lock is half the task: it counts once it is mended
  const next = s.shown.factor ? [] : [{ text: '再拨到没有公因数的数，看它好了没有', size: 0.32, color: GOLD }];
  if (fault.kind === 'clash') return [head, { text: `${show(fault.a)} 和 ${show(fault.b)} 都重 ${fault.total}`, size: 0.32, color: SOFT }, ...next];
  if (fault.kind === 'unreachable') return [head, { text: `转盘到不了 ${key.weights[fault.index]}，${show(fault.bits)} 转不回来`, size: 0.32, color: SOFT }, ...next];
  return [head, { text: `${fault.marks[0]} 和 ${fault.marks[1]} 转到了同一格`, size: 0.32, color: SOFT }, ...next];
}

export function BenchStation({ state: s, dispatch, live, making }: StationProps & { making: boolean }) {
  const pans = useRef({ left: new THREE.Vector3(), right: new THREE.Vector3() });
  const key = making ? s.choice : benchKey(s);
  const outside = useMemo(() => publicOf(key), [key]);
  const fault = useMemo(() => faultOf(key), [key]);
  const clash = fault?.kind === 'clash' ? fault : null;
  // the two messages stay on the dishes after the repair: now they can be told apart
  const pair = useRef(clash);
  if (clash) pair.current = clash;
  const shown = clash ?? (making || fault ? null : pair.current);
  const apart = shown ? weigh(outside, shown.a) - weigh(outside, shown.b) : 0;
  const lines = benchLines(s, making, shown);
  const set = (which: 'multiplier' | 'modulus') => (value: number) => dispatch({ type: making ? 'wheel' : 'bench', which, value });
  return (
    <group>
      <CopperLamp position={[SCALE_AT[0], 9.4, 1.4]} drop={9} spread={3.4} />
      <Columns weights={key.weights} live={live && making} onSet={(index, value) => dispatch({ type: 'weight', index, value })} />
      <Balance position={SCALE_AT} pans={pans} lean={() => Math.sign(apart) * Math.min(MOST, 0.03 + Math.abs(apart) * 0.012)} steps />
      {(['left', 'right'] as const).map((side) =>
        outside.map((w, i) => {
          const on = Boolean(shown?.[side === 'left' ? 'a' : 'b'][i]);
          return (
            <Mover key={side + i} size={[0.4, 1]} goal={(out) => void (on ? seat(pans.current[side], i, out) : out.set(railAt(i), RAIL - TOP * slim(w), WALL + 0.62))}>
              <group visible={on}><Weight value={w} radius={slim(w)} /></group>
            </Mover>
          );
        }),
      )}
      <Reach keyed={key} />
      <Shelf outside={outside} taken={outside.map((_, i) => Boolean(shown?.a[i] || shown?.b[i]))} />
      <Readout position={[1.75, 1.6, 2.6]} lines={lines} width={7.2} height={1.2} />
      {making ? null : <Signpost state={s} live={live} onGo={(probe) => dispatch({ type: 'probe', probe })} />}
      <Counter warm>
        {making ? <Orders state={s} keyed={key} /> : <Recipe keyed={key} />}
        <Wheel at={[-0.9, 0.5, -0.12]} name="乘数" value={key.multiplier} live={live} onChange={set('multiplier')} />
        <Wheel at={[1.95, 0.5, -0.12]} name="模数" value={key.modulus} live={live} onChange={set('modulus')} />
        <Keys>
          {making ? (
            <BankKey position={[0, 0, -0.3]} width={3.4} depth={1.1} main text="试锁一遍" disabled={!live} onPress={() => dispatch({ type: 'trial' })} />
          ) : (
            <BankKey position={[0, 0, -0.3]} width={3.4} depth={1.1} text="拨回 25 和 37" disabled={!live || (key.multiplier === LECTURE_KEY.multiplier && key.modulus === LECTURE_KEY.modulus)} onPress={() => (dispatch({ type: 'bench', which: 'multiplier', value: LECTURE_KEY.multiplier }), dispatch({ type: 'bench', which: 'modulus', value: LECTURE_KEY.modulus }))} />
          )}
        </Keys>
      </Counter>
    </group>
  );
}
const SCALE_AT = [-0.55, 0, 0.3] as const;
/** Public weights reach 98: here they grow in thickness only a little. */
const slim = (w: number) => 0.34 + 0.0022 * w;

/* ---------------- private weights as columns ---------------- */

const UNIT = 0.07, SHELF = 3.8, PITCH = 1.34, X0 = -9.15, TALL = 2.6;
const SHADES = ['#8a6430', '#c79a58', '#6f4f27', '#b0834a'] as const;
/** Every weight as a column, and beside it everything lighter in one pile. The rule is there to see: the column must win. */
function Columns({ weights, live, onSet }: { weights: LockKey['weights']; live: boolean; onSet: (i: number, v: number) => void }) {
  const wide = PITCH * 4 + 0.2;
  return (
    <group>
      <Block mat="walnut" tint="#a98a6c" size={[wide, 0.16, 1.1]} position={[X0 + PITCH * 1.5 + 0.18, SHELF - 0.08, WALL + 0.6]} bevel={0.05} />
      <Block mat="walnut" tint="#7a5f49" size={[wide - 0.2, 1.3, 0.2]} position={[X0 + PITCH * 1.5 + 0.18, SHELF - 0.75, WALL + 0.9]} bevel={0.05} />
      {weights.map((w, i) => <Column key={i} index={i} at={X0 + i * PITCH} value={w} before={weights.slice(0, i)} live={live} onSet={(v) => onSet(i, v)} />)}
      <Engraving text="私有砝码" height={0.36} weight={600} color="#ffdf9f" glow position={[X0 + PITCH * 1.5 + 0.18, SHELF - 1.62, WALL + 0.9]} />
    </group>
  );
}
function forgeCap(f: Forge) {
  f.turned('brass', [[0, 0.2], [0.24, 0.2], [0.42, 0.13], [0.45, 0.05], [0.45, -0.02], [0, -0.02]], [0, 0, 0], { sides: 56, tint: '#e0b878' });
  f.rod('brass', 0.12, 0.2, [0, 0.28, 0]);
  f.ball('brass', 0.16, [0, 0.44, 0]);
}
function Column({ index, at, value, before, live, onSet }: { index: number; at: number; value: number; before: readonly number[]; live: boolean; onSet: (v: number) => void }) {
  const root = useRef<THREE.Group>(null), body = useRef<THREE.Mesh>(null), cap = useRef<THREE.Group>(null);
  const { hot, handlers } = useHot(live, 'ns-resize');
  const start = useBenchDrag(live);
  const tall = useSpring(value * UNIT, 260, 26);
  const pile = sum(before), wins = value > pile;
  useFrame(() => {
    const h = Math.max(0.02, tall.current);
    body.current!.scale.y = h;
    body.current!.position.y = h / 2;
    cap.current!.position.y = h;
  });
  const set = useRef(onSet);
  set.current = onSet;
  const down = (e: ThreeEvent<PointerEvent>) => {
    const g = root.current!, p0 = g.getWorldPosition(new THREE.Vector3());
    const from = value;
    let first: number | null = null, sent = from, moved = false;
    const tapped = g.worldToLocal(e.point.clone()).y;
    start(e, {
      plane: new THREE.Plane(new THREE.Vector3(0, 0, 1), -p0.z - 0.4),
      move(p) {
        first ??= p.y;
        if (Math.abs(p.y - first) > 0.05) moved = true;
        const next = Math.min(HEAVIEST, Math.max(1, from + Math.round((p.y - first) / UNIT)));
        if (next === sent) return;
        sent = next;
        sfx('tick', { gain: 0.5, pitch: 1.3 - next / 80 });
        set.current(next);
      },
      // a tap over the column adds one, a tap on it takes one off
      finish(commit) {
        if (!commit || moved || sent !== from) return;
        sfx('tick', { gain: 0.5 });
        set.current(Math.min(HEAVIEST, Math.max(1, from + (tapped > from * UNIT ? 1 : -1))));
      },
    });
  };
  let y = 0;
  return (
    <group ref={root} position={[at, SHELF, WALL + 0.6]}>
      <mesh ref={body} material={material('brass', hot ? '#f0c983' : '#d2a35c')} castShadow>
        <cylinderGeometry args={[0.38, 0.38, 1, 48]} />
      </mesh>
      <group ref={cap}><Forged name="lock:cap" make={forgeCap} /></group>
      {before.map((w, i) => {
        const h = Math.max(0, Math.min(w * UNIT, TALL - y)), mid = y + h / 2;
        y += h;
        return h > 0.01 ? (
          <mesh key={i} position={[0.66, mid, 0]} scale={[1, h - 0.012, 1]} material={material('copper', SHADES[i])} castShadow>
            <cylinderGeometry args={[0.2, 0.2, 1, 32]} />
          </mesh>
        ) : null;
      })}
      <Block mat="enamel" tint={wins ? '#2a1d12' : '#8c2413'} size={[1.22, 0.98, 0.07]} position={[0.2, -0.66, 0.44]} bevel={0.03} cast={false} />
      <Engraving text={String(value)} height={0.5} weight={700} color="#fff1d2" position={[0.2, -0.44, 0.485]} />
      <Engraving text={index ? `前面 ${pile}` : '最轻的'} height={0.3} weight={600} color={wins ? '#d9c08f' : '#ffd9cb'} position={[0.2, -0.92, 0.485]} />
      <mesh visible={false} position={[0.1, 1.2, 0.1]} {...handlers} onPointerDown={live ? down : undefined}>
        <boxGeometry args={[1.2, 3.1, 0.9]} />
      </mesh>
    </group>
  );
}

/* ---------------- where the multiplier can get to ---------------- */

const REACH = { at: [5.6, 5.0, WALL + 0.25] as V3, r: 1.72 };
const PEG = new THREE.CylinderGeometry(1, 1, 0.16, 14).rotateX(Math.PI / 2);
const pegs = new THREE.MeshBasicMaterial({ toneMapped: false });
const LIT = new THREE.Color('#ffc35a').multiplyScalar(1.25), OUT = new THREE.Color('#2a1c10');
function forgeReach(f: Forge) {
  f.rod('blackSteel', REACH.r + 0.36, 0.3, [0, 0, -0.16], { rot: [Math.PI / 2, 0, 0], sides: 90, tint: '#3a2f26' });
  f.ring('brass', REACH.r + 0.3, 0.1, [0, 0, 0], { rot: [Math.PI / 2, 0, 0], sides: 100 });
  f.ring('brass', REACH.r - 0.32, 0.03, [0, 0, 0], { rot: [Math.PI / 2, 0, 0], sides: 80 });
  f.rod('brass', 0.16, 0.2, [0, 0, 0.06], { rot: [Math.PI / 2, 0, 0] });
}
/**
 * A dial with one lamp for each number below the modulus. The hand starts at nought and takes steps
 * as long as the multiplier; every number it lands on lights up. With a common factor it comes home
 * early and most of the lamps stay dark for ever.
 */
function Reach({ keyed: { modulus, multiplier } }: { keyed: LockKey }) {
  const ref = useRef<THREE.InstancedMesh>(null), hand = useRef<THREE.Group>(null);
  const factor = gcd(multiplier, modulus), stops = modulus / factor;
  const run = useRef({ t: 0, lit: 0, a: 0 });
  useLayoutEffect(() => {
    const m = new THREE.Matrix4(), size = Math.min(0.11, (Math.PI * REACH.r) / modulus - 0.012);
    for (let v = 0; v < 99; v += 1) {
      const a = (v / modulus) * Math.PI * 2, on = v < modulus;
      m.makeScale(on ? size : 0.0001, on ? size : 0.0001, 1).setPosition(REACH.r * Math.sin(a), REACH.r * Math.cos(a), 0.02);
      ref.current!.setMatrixAt(v, m);
      ref.current!.setColorAt(v, OUT);
    }
    ref.current!.instanceMatrix.needsUpdate = true;
    ref.current!.instanceColor!.needsUpdate = true;
    run.current = { t: 0, lit: 0, a: 0 };
  }, [modulus, multiplier]);
  useFrame((_, raw) => {
    const r = run.current;
    r.t += Math.min(raw, 0.05);
    const want = stageBridge.motionReduced() ? stops : Math.min(stops, Math.ceil((r.t / Math.min(2.6, stops * 0.12)) * stops));
    if (want !== r.lit) {
      for (; r.lit < want; r.lit += 1) ref.current!.setColorAt((r.lit * multiplier) % modulus, LIT);
      ref.current!.instanceColor!.needsUpdate = true;
    }
    const home = r.lit >= stops ? 0 : ((r.lit - 1) * multiplier) % modulus;
    let d = (home / modulus) * Math.PI * 2 - r.a;
    d = THREE.MathUtils.euclideanModulo(d + Math.PI, Math.PI * 2) - Math.PI;
    r.a += d * (1 - Math.exp(-16 * Math.min(raw, 0.05)));
    hand.current!.rotation.z = -r.a;
  });
  return (
    <group position={[...REACH.at]}>
      <Forged name="lock:reach" make={forgeReach} />
      <instancedMesh ref={ref} args={[PEG, pegs, 99]} frustumCulled={false} />
      <group ref={hand} position={[0, 0, 0.12]}>
        <mesh position={[0, 0.72, 0]}>
          <boxGeometry args={[0.06, 1.24, 0.03]} />
          <meshStandardMaterial color="#c9331f" roughness={0.4} />
        </mesh>
      </group>
      <Engraving glow text={factor === 1 ? '每格都到' : `${modulus} 格只到 ${stops}`} height={0.34} weight={600} color={factor === 1 ? '#9ff0c0' : '#ff9a7c'} position={[0, -0.62, 0.05]} />
    </group>
  );
}

/* ---------------- what is hung outside ---------------- */

const RAIL = 2.62;
const railAt = (i: number) => 4.15 + i * 1.1;
function Shelf({ outside, taken }: { outside: readonly number[]; taken: readonly boolean[] }) {
  return (
    <group>
      <mesh rotation={[0, 0, Math.PI / 2]} position={[railAt(1.5), RAIL, WALL + 0.62]} material={material('steel')} castShadow>
        <cylinderGeometry args={[0.05, 0.05, 4.7, 16]} />
      </mesh>
      {[-1, 1].map((k) => <Block key={k} mat="steel" size={[0.12, 0.18, 0.6]} position={[railAt(1.5) + k * 2.32, RAIL, WALL + 0.35]} bevel={0.03} />)}
      {outside.map((w, i) => (
        <group key={i} position={[railAt(i), RAIL - 0.05 - TOP * slim(w), WALL + 0.62]} visible={!taken[i]}>
          <Weight value={w} radius={slim(w)} />
        </group>
      ))}
      <group position={[railAt(1.5), 0.86, WALL + 0.7]}>
        <Block mat="enamel" tint="#1c3b52" size={[4.3, 0.56, 0.08]} bevel={0.03} />
        <Engraving text="挂到门外的公开砝码" height={0.36} weight={600} color="#e6f0f6" position={[0, 0, 0.05]} />
      </group>
    </group>
  );
}

/* ---------------- on the counter ---------------- */

function Wheel({ at, name, value, live, onChange }: { at: V3; name: string; value: number; live: boolean; onChange: (v: number) => void }) {
  return (
    <group position={[...at]}>
      <NumberLock position={[0.42, 0.12, 0]} rotation={[-0.84, 0, 0]} value={value} radius={0.58} disabled={!live} onChange={onChange} />
      <Engraving text={name} height={0.42} weight={700} color="#f2dcae" position={[-0.86, 0.12, 0.05]} rotation={[-0.85, 0, 0]} />
    </group>
  );
}
/** How a private weight becomes a public one, with the numbers of the first. */
function Recipe({ keyed: { weights, multiplier, modulus } }: { keyed: LockKey }) {
  return (
    <Slip deps={[weights, multiplier, modulus]} text="公开砝码是这样算的除以余0123456789" draw={(c, w, h) => {
      c.font = uiFont(h * 0.135, 600);
      c.fillStyle = '#6b532f';
      c.fillText('私有砝码 × 乘数，除以模数取余', w * 0.04, h * 0.13);
      c.font = codeFont(h * 0.155, 700);
      weights.forEach((v, i) => {
        c.fillStyle = '#23180c';
        c.fillText(`${String(v).padStart(2)} × ${multiplier} = ${String(v * multiplier).padStart(3)}`, w * 0.04, h * (0.34 + i * 0.185));
        c.fillStyle = '#a52a18';
        c.fillText(`余 ${String((v * multiplier) % modulus).padStart(2)}`, w * 0.72, h * (0.34 + i * 0.185));
      });
    }} />
  );
}
/** The florist's three orders: what they are, and what comes out again. */
function Orders({ state: s, keyed }: { state: LockState; keyed: LockKey }) {
  const back = s.trial ? ORDERS.map((o) => deliver(keyed, o)) : null;
  return (
    <Slip deps={[s.trial]} text={`花店今天的订单打开以后不${back?.map((b) => b.read).join('') ?? ''}`} draw={(c, w, h) => {
      c.font = uiFont(h * 0.145, 600);
      c.fillStyle = '#6b532f';
      c.fillText('花店今天的订单', w * 0.04, h * 0.14);
      c.fillText(back ? '打开以后' : '', w * 0.62, h * 0.14);
      ORDERS.forEach((o, i) => {
        const y = h * (0.39 + i * 0.235), ok = back?.[i].read === o;
        c.font = codeFont(h * 0.21, 700);
        c.fillStyle = '#23180c';
        c.fillText(o, w * 0.04, y);
        if (!back) return;
        c.fillStyle = ok ? '#1d6b3c' : '#b02d18';
        c.fillText(/^□+$/.test(back[i].read) ? '打不开' : back[i].read, w * 0.62, y);
      });
    }} />
  );
}
