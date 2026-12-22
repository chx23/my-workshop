import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { useBenchDrag } from '../../../../platform/three/useBenchDrag.ts';
import { studentOf } from '../../engine/students.ts';
import { isRevealed } from '../../levels/quiz.ts';
import { SORT_DATA, comparesTo, passBlocked, perPass, sortFinished, sortPasses, trialInput, trialPasses, type SortAction, type SortState } from '../../levels/sortRuntime.ts';
import { Counter, Glide, HitBox, Key, Plate, press, useChime } from '../archive/parts.tsx';
import { CARD_H, RecordCard } from './RecordCard.tsx';

const N = SORT_DATA.length;
const GAP = 1.24;
const X0 = -4.9;
const slotX = (i: number) => X0 + i * GAP;
const ROW_Z = 1.9;
const BASE = 0.42;

/* ---------------- the counting frame ---------------- */

const beadGeometry = new THREE.TorusGeometry(0.17, 0.135, 16, 32);
const ROD = 0.86;
const FRAME_X = -4.2;

/** One rod for each insertion, one bead for each comparison. The dull beads are the worst case. */
function Beads({ counts, trying, worst }: { counts: readonly number[]; trying: number | null; worst: boolean }) {
  const now = counts.length;
  const total = counts.reduce((a, b) => a + b, 0);
  return (
    <group position={[FRAME_X, 0.75, -2.6]}>
      <Block mat="walnut" tint="#a08468" size={[7 * ROD + 0.6, 1.25, 0.8]} position={[3 * ROD, -0.13, 0]} bevel={0.06} />
      <Block mat="walnut" tint="#a08468" size={[7 * ROD + 0.6, 0.16, 0.4]} position={[3 * ROD, 3.0, 0]} bevel={0.05} />
      {[-0.62, 6 * ROD + 0.62].map((x) => (
        <Block key={x} mat="walnut" tint="#a08468" size={[0.16, 2.7, 0.4]} position={[x, 1.7, 0]} bevel={0.05} />
      ))}
      {Array.from({ length: 7 }, (_, k) => (
        <group key={k} position={[k * ROD, 0, 0]}>
          <mesh material={material('steel')} position={[0, 1.7, 0]}>
            <cylinderGeometry args={[0.035, 0.035, 2.6, 12]} />
          </mesh>
          <Plate text={`${k + 1}`} width={0.62} height={0.42} position={[0, 0.3, 0.43]} tint={k === now ? '#f2c65c' : '#c9a364'} />
          {Array.from({ length: 7 }, (_, j) => {
            const real = j < (counts[k] ?? 0);
            const maybe = !real && k === now && trying !== null && j < trying;
            const ghost = !real && !maybe && worst && j < k + 1;
            return <Bead key={j} rest={0.66 + j * 0.32} look={real ? 'real' : maybe ? 'maybe' : ghost ? 'ghost' : null} />;
          })}
        </group>
      ))}
      <Counter value={total + (trying ?? 0)} digits={2} position={[7 * ROD + 1.0, 0.62, 0.2]} scale={1.15} label="比较次数" />
    </group>
  );
}
const LOOKS = { real: material('enamel', '#c8502c'), maybe: material('enamel', '#f5c451'), ghost: material('enamel', '#6d5a50') } as const;
function Bead({ rest, look }: { rest: number; look: keyof typeof LOOKS | null }) {
  const ref = useRef<THREE.Mesh>(null);
  const y = useSpring(look ? rest : 2.86, 130, 17);
  useFrame(() => {
    ref.current!.position.y = y.current;
    ref.current!.visible = look !== null || y.current < 2.8;
  });
  return <mesh ref={ref} geometry={beadGeometry} material={LOOKS[look ?? 'real']} rotation={[Math.PI / 2, 0, 0]} castShadow />;
}

/* ---------------- the row ---------------- */

/** The card in the hand: it goes where the hand goes, and the row makes room under it. */
function Lifted({ id, at, live, onOver, onDrop }: { id: number; at: number; live: boolean; onOver: (at: number | null) => void; onDrop: (at: number) => void }) {
  const ref = useRef<THREE.Group>(null);
  const hand = useRef<THREE.Vector3 | null>(null);
  const { hot, handlers } = useHot(live, 'grab');
  const start = useBenchDrag(live);
  const goal = useMemo(() => new THREE.Vector3(), []);
  const first = useRef(true);
  useFrame((_, dt) => {
    goal.set(slotX(at), BASE + CARD_H / 2 + (hot ? 0.78 : 0.62), ROW_Z + 0.16);
    if (hand.current) goal.copy(hand.current);
    const k = first.current || stageBridge.motionReduced() ? 1 : 1 - Math.exp(-(hand.current ? 24 : 10) * Math.min(dt, 0.05));
    first.current = false;
    const g = ref.current!;
    const dx = goal.x - g.position.x;
    g.position.lerp(goal, k);
    g.rotation.z = THREE.MathUtils.clamp(-dx * 0.25, -0.22, 0.22);
  });
  const down = (e: ThreeEvent<PointerEvent>) => {
    const root = ref.current!.parent!;
    const from = ref.current!.position.clone();
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -e.point.z);
    let grip: THREE.Vector3 | null = null;
    let over = at;
    let moved = false;
    start(e, {
      plane,
      move(p) {
        const q = root.worldToLocal(p.clone());
        grip ??= q.clone().sub(from);
        q.sub(grip);
        if (!moved && Math.hypot(q.x - from.x, q.y - from.y) < 0.08) return;
        moved = true;
        hand.current = q.set(THREE.MathUtils.clamp(q.x, slotX(-0.6), slotX(N)), THREE.MathUtils.clamp(q.y, BASE + 0.9, BASE + 2.6), ROW_Z + 0.3);
        const next = THREE.MathUtils.clamp(Math.round((q.x - X0) / GAP), 0, at);
        if (next !== over) {
          over = next;
          sfx('tick', { gain: 0.7, pitch: 0.8 + (at - next) * 0.06 });
          onOver(next);
        }
      },
      finish(commit) {
        hand.current = null;
        onOver(null);
        if (commit && moved) onDrop(over);
      },
    });
  };
  return (
    <group ref={ref} {...handlers} onPointerDown={live ? down : undefined}>
      <RecordCard id={id} tone="#f2c65c" />
      <HitBox size={[1.15, 1.5, 0.3]} />
    </group>
  );
}

export function SortRow({ state, dispatch, live, focus }: { state: SortState; dispatch: (a: SortAction) => void; live: boolean; focus: boolean }) {
  const done = sortFinished(state);
  const blocked = passBlocked(state);
  const { trial } = state;
  const [over, setOver] = useState<number | null>(null);
  const lifted = done || blocked ? null : state.array[state.pass];
  const row = trial ? (trial.done ? trialPasses(trial.kind)[trial.done - 1].array : trialInput(trial.kind)) : state.array;
  const sorted = trial ? trial.done + 1 : state.pass;
  const counts = trial ? perPass(trialPasses(trial.kind)).slice(0, trial.done) : perPass(sortPasses()).slice(0, state.pass - 1);

  // the machine deals the trial by itself, one insertion after another
  useEffect(() => {
    if (!trial || !focus || trial.done >= N - 1) return;
    const t = window.setTimeout(() => dispatch({ type: 'trialStep' }), stageBridge.motionReduced() ? 120 : trial.done ? 520 : 900);
    return () => window.clearTimeout(t);
  }, [trial, focus, dispatch]);
  useChime(trial?.done, () => focus && trial?.done && sfx('press', { pitch: 0.8 + trial.done * 0.05, gain: 0.6 }));
  useChime(state.pass, () => focus && sfx(done ? 'success' : 'relay', { gain: 0.8 }));
  useChime(state.mistakes, () => focus && sfx('error', { gain: 0.6 }));

  const place = (i: number) => (lifted !== null && over !== null && i >= over && i < state.pass ? i + 1 : i);
  const picked = lifted ?? 0;
  const wrong = state.wrong !== null && lifted !== null ? wrongWhy(state) : null;
  const words = trial
    ? trial.done >= N - 1
      ? `${trial.kind === 'sorted' ? '本来就排好' : '完全倒过来'}：一共比较 ${counts.reduce((a, b) => a + b, 0)} 次。`
      : trial.kind === 'sorted'
        ? '卡片本来就排好了：每张只和左边那张比一次。'
        : '卡片完全倒过来：每张都要一路比到最左边。'
    : done
      ? '八张都排好了。数一数上面的珠子，答桌上的题。'
      : blocked
        ? '做第 3 趟之前，先在桌上猜这一排会变成什么样。'
        : wrong ?? (over === null ? `把 ${picked} 号${studentOf(picked).name}拖进左边排好的 ${state.pass} 张里，不用挪就原地放下。` : over === state.pass ? `${picked} 不动：左边那张不比它大。` : `往左越过了 ${state.pass - over} 张，一共比较 ${comparesTo(state.pass, over)} 次。`);
  const finished = trial ? trial.done >= N - 1 : done;
  return (
    <group>
      <Beads counts={counts} trying={lifted !== null && over !== null ? comparesTo(state.pass, over) : null} worst={isRevealed(state.quiz, 'worst')} />
      <Block mat="walnut" tint="#a08468" size={[N * GAP + 0.6, BASE - 0.04, 1.1]} position={[slotX(3.5), (BASE - 0.04) / 2, ROW_Z]} bevel={0.06} />
      <Block mat="brass" size={[N * GAP + 0.6, 0.06, 0.1]} position={[slotX(3.5), BASE, ROW_Z + 0.42]} bevel={0.02} cast={false} />
      <SortedMark to={sorted} />
      {row.map((v, i) =>
        v === lifted ? null : (
          <Glide key={v} at={[slotX(place(i)), BASE + CARD_H / 2, ROW_Z]} rate={trial ? 9 : 13} hop={0.35} rotation={[-0.13, 0, 0]}>
            <Ripple on={finished} delay={i}>
              <RecordCard id={v} tone={finished ? '#a9cf8f' : i < sorted ? '#cfe0b0' : undefined} />
            </Ripple>
          </Glide>
        )
      )}
      {lifted !== null ? (
        <>
          <Lifted key={state.pass} id={lifted} at={state.pass} live={live} onOver={setOver} onDrop={(at) => dispatch({ type: 'insert', at })} />
          {Array.from({ length: state.pass + 1 }, (_, k) => (
            <Gap key={k} at={k} bad={state.wrong === k} live={live} onPress={() => dispatch({ type: 'insert', at: k })} />
          ))}
        </>
      ) : null}
      <Plate text={words} height={0.42} width={8.6} position={[slotX(3.1), 0.14, ROW_Z + 1.32]} rotation={[-0.85, 0, 0]} tint={wrong ? '#e8a08a' : finished ? '#b9d08a' : '#dcbd80'} />
      {done && isRevealed(state.quiz, 'worst') ? (
        <group position={[6.2, 0.55, 1.3]} rotation={[-0.3, 0, 0]}>
          <Key position={[0, 0.96, 0]} width={2.2} text="重发：已排好" on={trial?.kind === 'sorted'} live={live} onPress={() => dispatch({ type: 'trial', kind: 'sorted' })} />
          <Key position={[0, 0.42, 0]} width={2.2} text="重发：倒过来" on={trial?.kind === 'reversed'} live={live} onPress={() => dispatch({ type: 'trial', kind: 'reversed' })} />
          <Key position={[0, -0.12, 0]} width={2.2} text="回到这一批" on={!trial} live={live} onPress={() => dispatch({ type: 'trial', kind: null })} />
        </group>
      ) : null}
    </group>
  );
}

/** What the row itself says against a wrong place. */
function wrongWhy(s: SortState): string {
  const v = s.array[s.pass];
  const want = sortPasses()[s.pass - 1].insertAt;
  return s.wrong! > want ? `左边的 ${s.array[s.wrong! - 1]} 比 ${v} 大，还要再往左。` : `${s.array[s.wrong!]} 比 ${v} 小，不能越过它。`;
}

/** The brass rule under the part that is already in order. */
function SortedMark({ to }: { to: number }) {
  const ref = useRef<THREE.Group>(null);
  const w = useSpring(to * GAP - 0.1, 120, 16);
  useFrame(() => {
    ref.current!.scale.x = Math.max(0.01, w.current);
    ref.current!.position.x = X0 - GAP / 2 + 0.05 + w.current / 2;
  });
  return (
    <group ref={ref} position={[0, BASE - 0.16, ROW_Z + 0.56]}>
      <mesh>
        <boxGeometry args={[1, 0.14, 0.04]} />
        <meshBasicMaterial color="#a6d38a" toneMapped={false} />
      </mesh>
    </group>
  );
}

function Gap({ at, bad, live, onPress }: { at: number; bad: boolean; live: boolean; onPress: () => void }) {
  const { hot, handlers } = useHot(live);
  return (
    <group position={[slotX(at) - GAP / 2, BASE + 0.02, ROW_Z + 0.66]} {...handlers} onClick={press(live, onPress)}>
      <mesh material={material('enamel', bad ? '#c9452f' : hot ? '#ffd873' : '#d9a640')} rotation={[-Math.PI / 2 + 0.5, 0, 0]} scale={hot ? 1.25 : 1}>
        <coneGeometry args={[0.13, 0.3, 4]} />
      </mesh>
      <HitBox size={[0.5, 0.7, 0.6]} />
    </group>
  );
}

/** A wave along the row once it is in order. */
function Ripple({ on, delay, children }: { on: boolean; delay: number; children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const t = useRef(on ? 9 : 0);
  useFrame((_, dt) => {
    t.current = on ? t.current + dt : 0;
    const u = t.current - delay * 0.07;
    ref.current!.position.y = on && u > 0 && u < 0.5 && !stageBridge.motionReduced() ? Math.sin((u / 0.5) * Math.PI) * 0.34 : 0;
  });
  return <group ref={ref}>{children}</group>;
}
