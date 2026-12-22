import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { Painting, codeFont, uiFont } from '../../../../platform/three/kit/Painting.tsx';
import { PushButton, useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block, blockGeometry } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { rng } from '../../../../platform/three/textures.ts';
import { useBenchDrag } from '../../../../platform/three/useBenchDrag.ts';
import { hallName } from '../../engine/students.ts';
import { isRevealed } from '../../levels/quiz.ts';
import { SHELF, SHELF_SIZE, TARGET, TARGET_INDEX, binaryProbes, searchFinished, sequentialCount, type Pick, type SearchAction, type SearchState } from '../../levels/searchRuntime.ts';
import { Counter, HitBox, Plate, useChime } from '../archive/parts.tsx';
import { cardX, cast, samples, type Span } from './drawerMath.ts';

export const TRAY_W = 11.6;
const MOST = 232;
const LEAVING = 90;
const CARD: V3 = [0.03, 1.06, 0.9];
/** Height of the tray's floor over the table. */
const FLOOR = 0.86;
const SECONDS = 0.75;
const RACE_SECONDS = 2.8;
const FULL: Span = { lo: 0, hi: SHELF_SIZE - 1 };

const shades = ['#f0e3c2', '#e6d6b0', '#eadcb9', '#dccb9f', '#f3e9d0'];

/** Every card in play, on edge in one long tray. Half of them can be swept off the end at once. */
function Pack({ span, push, race }: { span: Span; push: React.RefObject<{ side: -1 | 0 | 1; by: number }>; race: React.RefObject<number> }) {
  const stay = useRef<THREE.InstancedMesh>(null);
  const leave = useRef<THREE.InstancedMesh>(null);
  const sim = useRef({ from: span, to: span, t: 1, drawn: '' });
  const jitter = useMemo(() => {
    const r = rng(9);
    return Array.from({ length: MOST }, () => ({ lean: (r() - 0.5) * 0.1, up: r() < 0.06 ? 0.13 : r() * 0.03 }));
  }, []);
  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), e: new THREE.Euler(), p: new THREE.Vector3(), s: new THREE.Vector3(1, 1, 1) }), []);
  useEffect(() => {
    const c = new THREE.Color();
    for (const mesh of [stay.current!, leave.current!]) {
      const n = mesh === stay.current ? MOST : LEAVING * 2;
      for (let i = 0; i < n; i += 1) mesh.setColorAt(i, c.set(shades[(i * 7) % shades.length]));
      mesh.instanceColor!.needsUpdate = true;
    }
  }, []);
  useEffect(() => {
    const s = sim.current;
    if (s.to.lo === span.lo && s.to.hi === span.hi) return;
    const smaller = span.lo >= s.to.lo && span.hi <= s.to.hi;
    Object.assign(s, { from: s.to, to: span, t: smaller && !stageBridge.motionReduced() ? 0 : 1, drawn: '' });
  }, [span]);
  useFrame((_, dt) => {
    const s = sim.current;
    if (s.t < 1) s.t = Math.min(1, s.t + Math.min(dt, 0.05) / SECONDS);
    const p = push.current!;
    const sweep = race.current!;
    const key = `${s.t}:${p.side}:${p.by.toFixed(3)}:${sweep.toFixed(4)}:${s.to.lo}`;
    if (key === s.drawn) return;
    s.drawn = key;
    const { m, q, e, p: at, s: one } = tmp;
    const k = s.t * s.t * (3 - 2 * s.t);
    const cards = samples(s.to.lo, s.to.hi, MOST);
    const few = cards.length < 40;
    cards.forEach((c, i) => {
      let x = THREE.MathUtils.lerp(cardX(c, s.from.lo, s.from.hi, TRAY_W), cardX(c, s.to.lo, s.to.hi, TRAY_W), k);
      // the paddle packs the cards in front of it
      if (p.side < 0 && x < 0) x = -TRAY_W / 2 + (x + TRAY_W / 2) * (1 - p.by * 0.72);
      if (p.side > 0 && x > 0) x = TRAY_W / 2 - (TRAY_W / 2 - x) * (1 - p.by * 0.72);
      const j = jitter[i];
      const passing = sweep > 0 ? Math.exp(-(((x - cardX(sweep * TARGET_INDEX, 0, SHELF_SIZE - 1, TRAY_W)) / 0.13) ** 2)) : 0;
      m.compose(at.set(x, FLOOR + CARD[1] / 2 + 0.05 + j.up + passing * 0.34, 0), q.setFromEuler(e.set(0, few ? 0.18 : 0, j.lean)), one);
      stay.current!.setMatrixAt(i, m);
    });
    stay.current!.count = cards.length;
    stay.current!.instanceMatrix.needsUpdate = true;
    let n = 0;
    if (s.t < 1)
      cast(s.from, s.to).forEach((gone, side) => {
        if (!gone) return;
        const dir = side ? 1 : -1;
        samples(gone.lo, gone.hi, LEAVING).forEach((c, i) => {
          // the outermost go first; past the end of the tray they drop
          const edge = side ? 1 - i / LEAVING : i / LEAVING;
          const u = Math.max(0, Math.min(1, (s.t * 1.5 - edge * 0.5) / 1));
          const x = cardX(c, s.from.lo, s.from.hi, TRAY_W) + dir * u * u * TRAY_W * 0.75;
          const over = Math.max(0, Math.abs(x) - TRAY_W / 2 - 0.2);
          m.compose(at.set(x, FLOOR + CARD[1] / 2 + 0.05 - over * over * 1.1, 0), q.setFromEuler(e.set(0, 0, -dir * Math.min(1.4, over * 1.2))), one);
          leave.current!.setMatrixAt(n, m);
          n += 1;
        });
      });
    leave.current!.count = n;
    leave.current!.instanceMatrix.needsUpdate = true;
  });
  const geometry = blockGeometry(CARD[0], CARD[1], CARD[2], 0.008);
  return (
    <group>
      <instancedMesh ref={stay} args={[geometry, material('paper', '#ffffff'), MOST]} castShadow receiveShadow frustumCulled={false} />
      <instancedMesh ref={leave} args={[geometry, material('paper', '#ffffff'), LEAVING * 2]} castShadow frustumCulled={false} />
    </group>
  );
}

/** A card with a whole student number, held up to be read. */
export function NumberCard({ no, name, line, tone = '#f1e7cd', width = 2.5 }: { no: number; name: string; line: string; tone?: string; width?: number }) {
  return (
    <group>
      <Block mat="paper" tint="#e0d1a8" size={[width, 1.24, 0.06]} bevel={0.02} />
      <Painting
        width={width - 0.08}
        height={1.16}
        px={150}
        position={[0, 0, 0.033]}
        text={name + line}
        deps={[no, name, line, tone]}
        draw={(c, w, h) => {
          c.fillStyle = tone;
          c.fillRect(0, 0, w, h);
          c.fillStyle = '#b5493a';
          c.fillRect(0, h * 0.28, w, 3);
          c.textBaseline = 'middle';
          c.fillStyle = '#5a4a34';
          c.font = uiFont(34, 600);
          c.fillText(line, w * 0.04, h * 0.15);
          c.textAlign = 'center';
          c.fillStyle = '#1b1108';
          c.font = codeFont(60, 700);
          c.fillText(String(no), w / 2, h * 0.5);
          c.font = uiFont(44, 700);
          c.fillText(name, w / 2, h * 0.82);
        }}
      />
    </group>
  );
}

/** Sweeps one half off the tray: drag it outward, or give it a tap. */
function Paddle({ side, live, push, onSweep, text }: { side: -1 | 1; live: boolean; push: React.RefObject<{ side: -1 | 0 | 1; by: number }>; onSweep: () => void; text: string }) {
  const ref = useRef<THREE.Group>(null);
  const [held, setHeld] = useState(false);
  const { hot, handlers } = useHot(live, 'grab');
  const start = useBenchDrag(live);
  const home = side * 0.3;
  const reach = TRAY_W / 2 - 0.9;
  const lift = useSpring(hot || held ? 0.09 : 0, 300, 24);
  useFrame((_, dt) => {
    const p = push.current!;
    if (!held && p.side === side && p.by > 0) {
      p.by = stageBridge.motionReduced() ? 0 : Math.max(0, p.by - dt * 3.4);
      if (p.by === 0) p.side = 0;
    }
    ref.current!.position.x = home + side * (p.side === side ? p.by : 0) * reach;
    ref.current!.position.y = FLOOR + lift.current;
  });
  const down = (e: ThreeEvent<PointerEvent>) => {
    const root = ref.current!.parent!;
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -e.point.z);
    let from: number | null = null;
    setHeld(true);
    start(e, {
      plane,
      move(q) {
        const x = root.worldToLocal(q.clone()).x;
        from ??= x;
        push.current = { side, by: THREE.MathUtils.clamp((side * (x - from)) / reach, 0, 1) };
      },
      finish(commit) {
        setHeld(false);
        const { by } = push.current!;
        if (!commit || (by > 0.03 && by < 0.4)) return;
        // the cards go on from where the hand left them
        push.current = { side: 0, by: 0 };
        onSweep();
      },
    });
  };
  return (
    <group ref={ref} position={[home, FLOOR, 0]} {...handlers} onPointerDown={live ? down : undefined}>
      <Block mat="brass" tint={hot || held ? '#f0cb83' : undefined} size={[0.09, 1.34, 1.08]} position={[0, 0.7, 0]} bevel={0.03} />
      <mesh material={material('walnut', '#c29a70')} position={[0, 1.02, 0.86]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <capsuleGeometry args={[0.13, 0.5, 8, 24]} />
      </mesh>
      <group position={[side * 0.98, 0.3, 0.92]} rotation={[-0.28, 0, 0]}>
        <Plate text={text} width={1.62} height={0.38} tint={hot || held ? '#f2c65c' : '#d2ab69'} />
        <Engraving text={side < 0 ? '◀' : '▶'} height={0.34} color="#2a1a08" position={[side * 0.64, 0, 0.03]} />
      </group>
      <HitBox size={[2.0, 1.9, 1.5]} position={[side * 0.86, 0.72, 0.5]} />
    </group>
  );
}

export function Drawer({ state, dispatch, live, focus }: { state: SearchState; dispatch: (a: SearchAction) => void; live: boolean; focus: boolean }) {
  const probes = binaryProbes();
  const done = searchFinished(state);
  const step = Math.min(state.picks.length, probes.length - 1);
  const probe = probes[step];
  const push = useRef<{ side: -1 | 0 | 1; by: number }>({ side: 0, by: 0 });

  /* the one-by-one search over the whole tray: same cards, same target */
  const sweep = useRef(0);
  const [racing, setRacing] = useState(false);
  const [seen, setSeen] = useState(0);
  const raced = isRevealed(state.quiz, 'seq');
  useEffect(() => {
    if (!state.raceTick || !focus) return;
    if (stageBridge.motionReduced()) return setSeen(sequentialCount());
    setRacing(true);
    setSeen(0);
    sweep.current = 0.0001;
    sfx('swell', { gain: 0.6 });
  }, [state.raceTick, focus]);
  const last = useRef(0);
  useFrame((_, dt) => {
    if (!racing) return;
    sweep.current = Math.min(1, sweep.current + Math.min(dt, 0.05) / RACE_SECONDS);
    last.current += dt;
    if (last.current > 0.05 || sweep.current >= 1) {
      last.current = 0;
      setSeen(Math.round(sweep.current * (sequentialCount() - 1)) + 1);
      sfx('tick', { gain: 0.25, pitch: 1.4 });
    }
    if (sweep.current >= 1) {
      setRacing(false);
      sweep.current = 0;
      sfx('success', { gain: 0.7 });
    }
  });
  const whole = racing || (raced && done);
  const span = whole ? FULL : { lo: probe.lo, hi: probe.hi };
  const spanKey = `${span.lo}-${span.hi}`;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const shownSpan = useMemo(() => span, [spanKey]);

  const card = useRef<THREE.Group>(null);
  const rise = useSpring(racing ? 0 : 1, 150, 15);
  const shake = useSpring(state.wrong ? 1 : 0, 300, 9);
  const cardAt = useSpring(whole ? cardX(TARGET_INDEX, 0, SHELF_SIZE - 1, TRAY_W) : 0, 90, 16);
  useFrame(() => {
    card.current!.position.set(cardAt.current + Math.sin(shake.current * 18) * 0.06 * (state.wrong ? 1 : 0), FLOOR + 0.7 + 1.22 * rise.current, 0.1);
  });
  useChime(state.picks.length, () => {
    if (!focus) return;
    sfx(done ? 'success' : 'whoosh', { pitch: done ? 1 : 0.9 + step * 0.03, gain: 0.8 });
  });
  useChime(state.mistakes, () => focus && sfx('error', { gain: 0.6 }));
  const { hot, handlers } = useHot(live && !done, 'pointer');
  const pick = (p: Pick) => dispatch({ type: 'pick', pick: p });
  const ready = live && !done && !racing;
  const hint = state.wrong ? (probe.outcome === 'gt' ? `目标 ${TARGET} 比 ${SHELF[probe.index]} 大，该推走前半。` : probe.outcome === 'lt' ? `目标 ${TARGET} 比 ${SHELF[probe.index]} 小，该推走后半。` : '两个学号一样，就是这张。') : null;
  const count = span.hi - span.lo + 1;
  return (
    <group position={[0.6, 0, -2.5]}>
      {/* the tray and its stand */}
      <Block mat="walnut" tint="#a08468" size={[TRAY_W + 0.9, FLOOR - 0.06, 1.5]} position={[0, (FLOOR - 0.06) / 2, 0]} bevel={0.07} />
      <Block mat="walnut" tint="#c2a688" size={[TRAY_W + 0.5, 0.1, 1.24]} position={[0, FLOOR - 0.02, 0]} bevel={0.03} />
      <Block mat="beech" tint="#a88a6a" size={[TRAY_W + 0.5, 0.42, 0.09]} position={[0, FLOOR + 0.2, 0.6]} bevel={0.03} />
      <Block mat="beech" tint="#a88a6a" size={[TRAY_W + 0.5, 0.9, 0.09]} position={[0, FLOOR + 0.44, -0.6]} bevel={0.03} />
      <mesh material={material('steel')} position={[0, FLOOR + 0.34, 0.42]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.03, 0.03, TRAY_W + 0.4, 12]} />
      </mesh>
      <Plate text={`第 ${span.lo + 1} 张`} height={0.4} position={[-TRAY_W / 2 + 0.8, 0.42, 0.78]} rotation={[-0.2, 0, 0]} />
      <Plate text={`还有 ${count.toLocaleString('en-US')} 张`} height={0.46} width={2.9} position={[0, 0.42, 0.78]} rotation={[-0.2, 0, 0]} tint="#e3c078" />
      <Plate text={`第 ${span.hi + 1} 张`} height={0.4} position={[TRAY_W / 2 - 0.8, 0.42, 0.78]} rotation={[-0.2, 0, 0]} />
      <Pack span={shownSpan} push={push} race={sweep} />
      <group ref={card} {...(ready ? handlers : {})} onClick={ready ? (e: ThreeEvent<MouseEvent>) => (e.stopPropagation(), e.delta < 7 && pick('hit')) : undefined}>
        <group scale={hot && ready ? 1.05 : 1} rotation={[-0.16, 0, 0]}>
          <NumberCard no={SHELF[done ? TARGET_INDEX : probe.index]} name={hallName(done ? TARGET_INDEX : probe.index)} line={done ? `第 ${TARGET_INDEX + 1} 张，就是他` : `中间：第 ${probe.index + 1} 张`} tone={done ? '#d5e3b4' : state.wrong ? '#efc7ae' : '#f6edd6'} />
        </group>
      </group>
      {done ? null : (
        <group visible={!racing}>
          <Paddle side={-1} live={ready} push={push} onSweep={() => pick('right')} text="推走前半" />
          <Paddle side={1} live={ready} push={push} onSweep={() => pick('left')} text="推走后半" />
        </group>
      )}
      {/* the request slip: the number to look for, always beside the card to compare it with */}
      <group position={[-4.15, FLOOR + 2.02, 0.2]} rotation={[-0.16, 0.12, 0]}>
        <NumberCard no={TARGET} name={hallName(TARGET_INDEX)} line="要找的人" tone="#f3d48c" />
        <mesh material={material('brass')} position={[0, -0.98, -0.16]} castShadow>
          <cylinderGeometry args={[0.05, 0.05, 0.9, 16]} />
        </mesh>
      </group>
      {hint ? <Plate text={hint} height={0.42} width={5.6} position={[-0.2, FLOOR + 2.94, 0.1]} rotation={[-0.16, 0, 0]} tint="#e8a08a" /> : null}
      <group position={[3.75, FLOOR + 1.62, 0]} rotation={[-0.1, -0.1, 0]}>
        {/* one above the other: side by side, the card that is found hides the first */}
        <Counter value={Math.min(probes.length, state.picks.length)} digits={2} position={[0.5, 1.2, 0]} label="二分比较" />
        <Counter value={racing ? seen : raced ? sequentialCount() : 0} digits={5} position={[0.95, 0, 0]} label="一张张比" tint={raced ? '#f7dc9a' : undefined} />
      </group>
      {raced ? (
        <PushButton position={[-8.4, 0, 0.7]} radius={0.34} disabled={!live || racing} onPress={() => dispatch({ type: 'race' })}>
          <Plate text="再看一遍" height={0.36} position={[0, 0.04, 0.82]} rotation={[-0.95, 0, 0]} />
        </PushButton>
      ) : null}
    </group>
  );
}
