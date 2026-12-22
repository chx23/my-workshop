import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { sfx } from '../../../../platform/audio/sfx.ts';
import type { GradeResult } from '../../../../platform/contracts.ts';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { Knob, PushButton, ThrowLever, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block, GlassDisplay } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { useBenchDrag } from '../../../../platform/three/useBenchDrag.ts';
import { ENCODING_NAMES, INT_ENCODINGS, decodeInt, rangeOf, toBits, type IntEncoding } from '../../engine/integers.ts';
import { breaksOf, D02_BITS, D02_ROUNDS, fmt4, fmtSigned, patternOf, pickedValue, readable, roundLabel, roundState, solvedFind, sumOf, type D02Action, type D02State } from '../../levels/D02.runtime.ts';
import { motionReduced } from '../stageKit.tsx';
import { ringSlotAt, seamStep } from '../stageMath.ts';
import { CardBoard } from '../../../../platform/three/kit/CardBoard.tsx';

const SIZE = 2 ** D02_BITS;
const R = 3.55;
const CENTRE_Z = -2.35;
const STEP_S = 0.26;
const BASE_Y = 0.42;
/** Two's complement seam: the edge 0111 → 1000. */
const SEAM = SIZE / 2 - 1;

const angleOf = (p: number) => (p / SIZE) * Math.PI * 2;
const point = (angle: number, r = R, y = 0): V3 => [r * Math.sin(angle), y, -r * Math.cos(angle)];

/** Turned to face the seat, so the far side of the ring reads as well as the near one. */
const FACE_UP: V3 = [-0.8, 0, 0];
/** Tags stand on the near side of what they name: inside the ring at the back, outside it in front. */
const atBack = (angle: number) => Math.cos(angle) > 0.2;
function tagPoint(angle: number): V3 {
  if (!atBack(angle)) return point(angle, R + 0.98, BASE_Y + 0.16);
  const [x, , z] = point(angle);
  return [x * 0.8, BASE_Y + 0.26, z + 0.62];
}

function heightOf(view: IntEncoding, p: number): number {
  const { min, max } = rangeOf(fmt4(view));
  return 0.34 + ((decodeInt(fmt4(view), p) - min) / (max - min)) * 1.9;
}

/** All pillars stand this high while their values are covered. */
const COVERED_H = 0.95;

const pillar = new RoundedBoxGeometry(0.8, 1, 0.62, 2, 0.05).translate(0, 0.5, 0);
const pillarMaterial = new THREE.MeshPhysicalMaterial({ metalness: 0, roughness: 0.36, clearcoat: 0.75, clearcoatRoughness: 0.18, envMapIntensity: 0.9 });
const IVORY = new THREE.Color('#e9dfc9');
const BLUE = new THREE.Color('#2f5f86');
const PICKED = new THREE.Color('#ffb52e');
const START = new THREE.Color('#54b9c9');

const COVER = new THREE.Color('#8c8577');

/**
 * Sixteen enamel pillars. Height is value, ivory is positive, blue is negative. While `open` is false they all
 * look the same, except that a pick which has been turned over shows what it is worth.
 */
function Pillars({ view, open, pick, turned, start, crack }: { view: IntEncoding; open: boolean; pick: number | null; turned: boolean; start: number | null; crack: { readonly current: number } }) {
  const known = (p: number) => open || (turned && p === pick);
  const ref = useRef<THREE.InstancedMesh>(null);
  const tags = useRef<(THREE.Group | null)[]>([]);
  const h = useRef(Array.from({ length: SIZE }, (_, p) => ({ y: known(p) ? heightOf(view, p) : COVERED_H, v: 0 })));
  const tools = useMemo(() => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), p: new THREE.Vector3(), s: new THREE.Vector3(), c: new THREE.Color(), up: new THREE.Vector3(0, 1, 0) }), []);
  useFrame((_, raw) => {
    const mesh = ref.current!;
    const dt = Math.min(raw, 1 / 30);
    for (let p = 0; p < SIZE; p += 1) {
      const k = h.current[p];
      const goal = known(p) ? heightOf(view, p) : COVERED_H;
      if (motionReduced()) k.y = goal;
      else {
        k.v += ((goal - k.y) * 90 - k.v * 13) * dt;
        k.y += k.v * dt;
      }
      const a = angleOf(p);
      // the two pillars beside the seam jolt apart while an overflow is on show
      const split = (p === SEAM ? -1 : p === SEAM + 1 ? 1 : 0) * crack.current * 0.16;
      const [x, , z] = point(a + split);
      tools.q.setFromAxisAngle(tools.up, -a);
      mesh.setMatrixAt(p, tools.m.compose(tools.p.set(x, BASE_Y, z), tools.q, tools.s.set(1, k.y, 1)));
      const v = decodeInt(fmt4(view), p);
      tools.c.copy(!known(p) ? COVER : v < 0 || Object.is(v, -0) ? BLUE : IVORY);
      if (p === start) tools.c.copy(START);
      if (p === pick) tools.c.copy(PICKED);
      mesh.setColorAt(p, tools.c);
      tags.current[p]?.position.set(x, BASE_Y + k.y + 0.025, z);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });
  return (
    <group>
      <instancedMesh ref={ref} args={[pillar, pillarMaterial, SIZE]} castShadow receiveShadow frustumCulled={false} />
      {Array.from({ length: SIZE }, (_, p) => {
        const v = decodeInt(fmt4(view), p);
        const dark = known(p) && p !== pick && p !== start && (v < 0 || Object.is(v, -0));
        return (
          <group key={p}>
            <group ref={(g) => void (tags.current[p] = g)}>
              <Engraving text={known(p) ? fmtSigned(v) : '?'} height={0.64} weight={700} rotation={[-Math.PI / 2, 0, 0]} color={dark ? '#e8f2f8' : '#24170b'} />
            </group>
            <group position={[...tagPoint(angleOf(p))]} rotation={[...FACE_UP]}>
              <Block mat="rubber" tint="#0d1218" size={[0.98, 0.4, 0.05]} position={[0, 0, -0.03]} bevel={0.02} />
              <Engraving text={toBits(p, D02_BITS)} mono height={0.46} color={p === pick ? '#ffc65a' : '#e6cd98'} />
            </group>
          </group>
        );
      })}
    </group>
  );
}

/** Two arcs of light run round the rim: how far a sum walks, and where the scale breaks. */
function Seams({ view, hot }: { view: IntEncoding; hot: { readonly current: number } }) {
  const edges = useMemo(() => breaksOf(view), [view]);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff5a4a').multiplyScalar(1.6), toneMapped: false, transparent: true, opacity: 0.6 }), []);
  useEffect(() => () => mat.dispose(), [mat]);
  useFrame(({ clock }) => {
    mat.opacity = Math.min(1, 0.55 + hot.current * (0.45 + 0.25 * Math.sin(clock.elapsedTime * 22)));
  });
  return (
    <>
      {edges.map((p) => {
        const a = angleOf(p + 0.5);
        const [x, , z] = point(a, R);
        return (
          <group key={p}>
            <mesh material={mat} position={[x, BASE_Y + 0.03, z]} rotation={[0, -a, 0]}>
              <boxGeometry args={[0.055, 0.04, 2.2]} />
            </mesh>
            {edges.length <= 2 ? (
              <Engraving text="接缝" glow height={0.5} color="#ff7a6b" position={[...point(a, atBack(a) ? R - 1.36 : R + 1.42, BASE_Y + 0.18)]} rotation={[...FACE_UP]} />
            ) : null}
          </group>
        );
      })}
    </>
  );
}

/** The steel ball walks the sum one pillar at a time, and falls off the cliff when it overflows. */
function Walker({ state, onCross }: { state: D02State; onCross: () => void }) {
  const ref = useRef<THREE.Group>(null);
  const round = D02_ROUNDS[state.round];
  const add = round.kind === 'add' ? round : null;
  const start = add ? patternOf('twosComplement', add.a) : 0;
  const end = add ? sumOf(add).pattern : 0;
  const walk = useRef<{ from: number; steps: number; t: number; at: number } | null>(null);
  const seen = useRef(state.walkTick);
  const cross = useRef(onCross);
  cross.current = onCross;
  useEffect(() => {
    if (seen.current === state.walkTick) return;
    seen.current = state.walkTick;
    if (!add) return;
    walk.current = motionReduced() ? null : { from: start, steps: add.b, t: 0, at: -1 };
    if (!walk.current && seamStep(start, add.b, SIZE, SEAM) >= 0) cross.current();
  }, [state.walkTick, add, start]);
  useFrame((_, dt) => {
    const g = ref.current;
    if (!g || !add) return;
    const w = walk.current;
    if (w) {
      w.t += Math.min(dt, 0.05);
      const k = w.t / STEP_S;
      const i = Math.floor(k);
      const dir = Math.sign(w.steps);
      if (i >= Math.abs(w.steps)) walk.current = null;
      else {
        const f = k - i;
        const p0 = (((w.from + dir * i) % SIZE) + SIZE) % SIZE;
        const p1 = (p0 + dir + SIZE) % SIZE;
        if (i !== w.at) {
          w.at = i;
          sfx('pluck', { pitch: 0.85 + heightOf('twosComplement', p1) * 0.2, gain: 0.7 });
        }
        if (f > 0.4 && w.at === i && seamStep(w.from, w.steps, SIZE, SEAM) === i && !g.userData.crossed) {
          g.userData.crossed = true;
          cross.current();
        }
        const h0 = heightOf('twosComplement', p0);
        const h1 = heightOf('twosComplement', p1);
        const s = f * f * (3 - 2 * f);
        const [x, , z] = point(angleOf(p0) + (dir * s * Math.PI * 2) / SIZE);
        g.position.set(x, BASE_Y + h0 + (h1 - h0) * (h1 < h0 ? f ** 3 : s) + 0.24 + Math.sin(Math.PI * f) * 0.42, z);
        g.rotation.x += dt * 9;
        return;
      }
    }
    g.userData.crossed = false;
    const rest = state.walked[state.round] ? end : start;
    const [x, , z] = point(angleOf(rest));
    g.position.set(x, BASE_Y + heightOf('twosComplement', rest) + 0.24, z);
  });
  if (!add) return null;
  return (
    <group ref={ref}>
      <mesh material={material('steel', '#e2e8ee')} castShadow>
        <sphereGeometry args={[0.24, 36, 24]} />
      </mesh>
    </group>
  );
}

function Hand({ slot }: { slot: number | null }) {
  const ref = useRef<THREE.Group>(null);
  const s = useRef({ a: -angleOf(slot ?? 0), v: 0 });
  useFrame((_, raw) => {
    const dt = Math.min(raw, 1 / 30);
    const k = s.current;
    if (slot !== null) {
      const goal = -angleOf(slot);
      const d = Math.atan2(Math.sin(goal - k.a), Math.cos(goal - k.a));
      if (motionReduced()) k.a = goal;
      else {
        k.v += (d * 150 - k.v * 15) * dt;
        k.a += k.v * dt;
      }
    }
    ref.current!.rotation.y = k.a;
  });
  return (
    <group ref={ref} visible={slot !== null}>
      <mesh material={material('brass', '#e3bb66')} position={[0, 0, -1.35]} castShadow>
        <boxGeometry args={[0.09, 0.05, 2.1]} />
      </mesh>
      <mesh position={[0, 0, -2.46]} rotation={[-Math.PI / 2, 0, 0]} castShadow>
        <coneGeometry args={[0.16, 0.44, 4]} />
        <meshBasicMaterial color="#ffc24a" toneMapped={false} />
      </mesh>
      <mesh material={material('blackSteel')} castShadow>
        <cylinderGeometry args={[0.3, 0.36, 0.2, 32]} />
      </mesh>
    </group>
  );
}

const ENC_TEXT = INT_ENCODINGS.map((e) => ENCODING_NAMES[e]);

export function RingMachine({ state, dispatch, live, grade, onPick }: { state: D02State; dispatch: (a: D02Action) => void; live: boolean; grade: GradeResult | null; onPick: (pattern: number) => void }) {
  const round = D02_ROUNDS[state.round];
  const add = round.kind === 'add' ? round : null;
  const pick = state.picks[state.round];
  const walked = add ? state.walked[state.round] : false;
  const sum = add ? sumOf(add) : null;
  const view = state.view;
  const overflow = state.overflow[state.round];
  const open = readable(state, view);
  const value = pickedValue(state);
  const checked = state.checked[state.round];
  const solved = round.kind === 'find' && round.encoding === view && solvedFind(state, state.round);

  /* overflow show: a jolt that decays while the crack stays lit */
  const [shake, setShake] = useState(0);
  const crackOn = Boolean(add && walked && sum?.overflow && shake > 0);
  const crack = useSpring(crackOn ? 1 : 0, 190, 7);
  useEffect(() => setShake(0), [state.round]);

  const root = useRef<THREE.Group>(null);
  const start = useBenchDrag(live);
  const last = useRef<number | null>(pick);
  last.current = pick;
  const grab = (e: ThreeEvent<PointerEvent>) => {
    const y = Math.max(BASE_Y, e.point.y);
    const local = new THREE.Vector3();
    start(e, {
      plane: new THREE.Plane(new THREE.Vector3(0, 1, 0), -y),
      move(p) {
        root.current!.worldToLocal(local.copy(p));
        if (Math.hypot(local.x, local.z) < 1.2) return;
        const slot = ringSlotAt(local.x, local.z, SIZE);
        if (slot === last.current) return;
        last.current = slot;
        sfx('tick', { pitch: 0.8 + slot / 40, gain: 0.6 });
        onPick(slot);
      },
      finish: () => undefined,
    });
  };

  const lines = useMemo(() => {
    if (add && sum && walked)
      return [
        { text: `${fmtSigned(add.a)} + ${fmtSigned(add.b)}`, size: 0.42, color: '#c99a5c' },
        { text: `${sum.bits} = ${fmtSigned(sum.value)}`, size: 0.52, color: sum.overflow ? '#ff7a6b' : '#7fe0a2' },
        { text: sum.overflow ? `真实的和是 ${fmtSigned(sum.trueSum)}，溢出` : '没有跨过接缝', size: 0.31, color: sum.overflow ? '#ff9d90' : '#9fcfae' },
      ];
    const read = pick === null ? '还没选位置' : `${toBits(pick, D02_BITS)} = ${value === null ? '?' : fmtSigned(value)}`;
    return [
      { text: round.kind === 'add' ? `${fmtSigned(round.a)} + ${fmtSigned(round.b)} = ?` : `${ENCODING_NAMES[round.encoding]}里找 ${fmtSigned(round.value)}`, size: round.kind === 'add' ? 0.54 : 0.46, color: '#ffb347' },
      { text: read, size: 0.36, color: pick === null ? '#7d6a52' : solved ? '#7fe0a2' : checked && !add ? '#ff9d90' : '#ffd79a' },
      { text: solved ? `${ENCODING_NAMES[view]}断开 ${breaksOf(view).length} 处` : `按${ENCODING_NAMES[view]}读`, size: 0.31, color: '#a98a5e' },
    ];
  }, [add, sum, walked, pick, view, round, value, checked, solved]);

  const cards = D02_ROUNDS.map((r, i) => ({ label: roundLabel(r), state: roundState(state, i, grade) }));
  const encIndex = INT_ENCODINGS.indexOf(view);

  return (
    <group>
      <group ref={root} position={[0, 0, CENTRE_Z]}>
        <mesh material={material('iron')} position={[0, 0.16, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[R + 1.42, R + 1.52, 0.32, 96]} />
        </mesh>
        <mesh material={material('brass')} position={[0, 0.33, 0]} receiveShadow>
          <cylinderGeometry args={[R + 1.36, R + 1.4, 0.05, 96]} />
        </mesh>
        <mesh material={material('walnut', '#8b6a50')} position={[0, 0.37, 0]} receiveShadow>
          <cylinderGeometry args={[R + 1.26, R + 1.26, 0.09, 96]} />
        </mesh>
        <mesh material={material('brass')} position={[0, BASE_Y, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[R - 0.66, R - 0.6, 96]} />
        </mesh>
        <mesh material={material('blackSteel')} position={[0, BASE_Y - 0.01, 0]} receiveShadow>
          <cylinderGeometry args={[R - 0.72, R - 0.72, 0.03, 80]} />
        </mesh>
        <group onPointerDown={live ? grab : undefined} onPointerOver={live ? () => (document.body.style.cursor = 'grab') : undefined} onPointerOut={live ? () => (document.body.style.cursor = '') : undefined}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, BASE_Y + 0.02, 0]} visible={false}>
            <ringGeometry args={[R - 0.7, R + 1.3, 64]} />
          </mesh>
          <Pillars view={view} open={open} pick={pick} turned={value !== null} start={add ? patternOf('twosComplement', add.a) : null} crack={crack} />
        </group>
        {open ? <Seams view={view} hot={crack} /> : null}
        <group position={[0, BASE_Y + 0.1, 0]}>
          <Hand slot={pick} />
        </group>
        <Walker
          state={state}
          onCross={() => {
            setShake((n) => n + 1);
            sfx('error', { gain: 0.8 });
          }}
        />
        <GlassDisplay position={[0, 1.0, 0.22]} rotation={[-0.72, 0, 0]} width={2.9} height={1.38} lines={lines} />
        <Block mat="blackSteel" size={[0.3, 0.7, 0.3]} position={[0, 0.62, 0.02]} />
      </group>

      <CardBoard position={[-6.75, 0.02, -1.5]} cards={cards} value={state.round} live={live} onPick={(index) => dispatch({ type: 'selectRound', index })} />

      <Knob position={[-6.4, 0.02, 1.65]} radius={0.52} reach={1.5} steps={INT_ENCODINGS.length} value={encIndex / (INT_ENCODINGS.length - 1)} disabled={!live || add !== null} onChange={(v) => dispatch({ type: 'setView', encoding: INT_ENCODINGS[Math.round(v * (INT_ENCODINGS.length - 1))] })}>
        {ENC_TEXT.map((t, i) => {
          const a = -Math.PI * 0.75 + (Math.PI * 1.5 * i) / (ENC_TEXT.length - 1);
          return <Engraving key={t} glow={i === encIndex} text={t} height={0.35} color={i === encIndex ? '#ffc65a' : '#b59d75'} position={[Math.sin(a) * 1.12, 0.03, -Math.cos(a) * 1.02]} rotation={[-Math.PI / 2, 0, 0]} />;
        })}
      </Knob>

      <group visible={add !== null}>
        <ThrowLever position={[5.85, 0.02, 0.1]} on={overflow} disabled={!live || add === null} length={0.95} onThrow={(v) => dispatch({ type: 'setOverflow', value: v })}>
          <Engraving text="没溢出" height={0.38} color={overflow === false ? '#ffc65a' : '#b59d75'} glow={overflow === false} position={[-0.6, 0.02, 0.55]} rotation={[-Math.PI / 2, 0, 0]} />
          <Engraving text="溢出" height={0.38} color={overflow === true ? '#ff7a6b' : '#b59d75'} glow={overflow === true} position={[0.42, 0.02, 0.55]} rotation={[-Math.PI / 2, 0, 0]} />
        </ThrowLever>
      </group>
      <PushButton position={[5.8, 0.02, 1.75]} radius={0.44} color="#6fd0e0" lit={pick !== null && !(add ? walked : checked)} disabled={!live || (!add && (pick === null || checked))} onPress={() => dispatch({ type: add ? 'walk' : 'check' })}>
        <group position={[0, 0.03, 0.9]} rotation={[-0.95, 0, 0]}>
          <Block mat="brass" size={[1.2, 0.36, 0.05]} bevel={0.02} />
          <Engraving text={add ? '走一遍' : '揭晓'} height={0.25} color="#2a1a06" position={[0, 0, 0.03]} />
        </group>
      </PushButton>
    </group>
  );
}
