import { useFrame } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import { useHot, useSpring } from '../../../platform/three/kit/controls.tsx';
import { Block, blockGeometry, type DisplayLine } from '../../../platform/three/kit/displays.tsx';
import { material } from '../../../platform/three/kit/materials.ts';
import { Painting, uiFont } from '../../../platform/three/kit/Painting.tsx';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { useBenchDrag } from '../../../platform/three/useBenchDrag.ts';
import { formulaDb, noiseAt } from '../engine/pcm.ts';
import { ASKED_BITS, LEFT_CHOICES, leftAfter, NOISE_BITS, type SoundAction, type SoundState } from '../model.ts';
import { Console, Key, Plate } from './desk.tsx';
import { RIG, RIG_AT, ROOM } from './layout.ts';
import { stairs, useRibbon } from './ribbon.ts';
import { Frame, Readout } from './Rig.tsx';
import { Scope } from './Scope.tsx';
import { Signs } from './Signs.tsx';
import { Spot } from './Studio.tsx';

type Go = (a: SoundAction) => void;
const W = RIG.width;
/** A cycle and a half of the test tone, straight from the engine's arrays. */
const VIEW = 184;
const UP_AT = 1.18, UP_AMP = 0.88;
const LOW_AT = -1.46;
/** The error is drawn sixteen times larger than the tone above it, at every setting. */
export const MAGNIFY = 16;
const LOW_AMP = 0.58;
/** Largest possible error with this many bits: half a step. */
const halfStep = (bits: number) => 0.5 / 2 ** (bits - 1);
export const jawAt = (left: number) => (left / 100) * halfStep(ASKED_BITS) * MAGNIFY * LOW_AMP;

function Screen({ state, live, dispatch }: { state: SoundState; live: boolean; dispatch: Go }) {
  const { noiseBits: bits, guess, shown } = state;
  const r = noiseAt(bits);
  const tone = useRibbon(VIEW, '#ffb65c', 0.2, 1.1, 0.13);
  const steps = useRibbon(VIEW * 2, '#5fe3f2', 0.15, 1.1, 0.2);
  const error = useRibbon(VIEW, '#ff7a5c', 0.16, 1.5, 0.2);
  const now = useMemo(() => ({ got: new Float32Array(VIEW), error: new Float32Array(VIEW), first: true }), []);
  const root = useRef<THREE.Group>(null), top = useRef<THREE.Group>(null), low = useRef<THREE.Group>(null);
  const jaw = useSpring(jawAt(guess.left), 240, 22);
  const open = !shown.noise;
  const { hot, handlers } = useHot(live && open, 'ns-resize');
  const begin = useBenchDrag(live && open);
  useLayoutEffect(() => {
    for (let i = 0; i < VIEW; i += 1) (tone.x[i] = -W / 2 + (W * i) / (VIEW - 1)), (tone.y[i] = UP_AT + r.clean[i] * UP_AMP);
    tone.draw(VIEW);
  }, [tone, r]);
  useFrame((_, dt) => {
    const k = now.first || stageBridge.motionReduced() ? 1 : 1 - Math.exp(-7 * Math.min(dt, 0.1));
    now.first = false;
    for (let i = 0; i < VIEW; i += 1) {
      now.got[i] += (r.got[i] - now.got[i]) * k;
      now.error[i] += (r.error[i] - now.error[i]) * k;
      error.x[i] = -W / 2 + (W * i) / (VIEW - 1);
      error.y[i] = LOW_AT + now.error[i] * MAGNIFY * LOW_AMP;
    }
    steps.draw(stairs(steps, VIEW, -W / 2, W / 2, (i) => UP_AT + now.got[i] * UP_AMP));
    error.draw(VIEW);
    top.current!.position.y = LOW_AT + jaw.current;
    low.current!.position.y = LOW_AT - jaw.current;
  });
  return (
    <group ref={root} position={[...RIG_AT]}>
      <Frame tape={false} rail={false} />
      <Block mat="walnut" tint="#c9b49c" size={[W + 0.4, 0.38, 0.14]} position={[0, -0.02, -0.1]} bevel={0.04} cast={false} />
      <Engraving glow text={`每次用 ${bits} 位，分 ${2 ** bits} 级`} height={0.32} weight={700} color="#8fe9f5" position={[-2.45, -0.02, -0.02]} />
      <Engraving glow text={`误差，放大 ${MAGNIFY} 倍`} height={0.32} weight={700} color="#ff9b80" position={[2.7, -0.02, -0.02]} />
      <mesh geometry={tone.geometry} material={tone.material} frustumCulled={false} renderOrder={3} />
      <mesh geometry={steps.geometry} material={steps.material} frustumCulled={false} renderOrder={4} position={[0, 0, 0.03]} />
      <mesh geometry={error.geometry} material={error.material} frustumCulled={false} renderOrder={4} position={[0, 0, 0.03]} />
      {/* a gauge with two jaws: how small will the error get? */}
      <group visible={open || bits === ASKED_BITS + 1}>
        {[top, low].map((ref, i) => (
          <group key={i} ref={ref}>
            <Block mat="brass" tint={hot ? '#ffe2a0' : undefined} size={[W + 0.1, 0.05, 0.12]} position={[0, i ? -0.03 : 0.03, 0.06]} bevel={0.02} cast={false} />
            {[-1, 1].map((s) => (
              <Block key={s} mat="brass" tint={hot ? '#ffe2a0' : undefined} size={[0.3, 0.2, 0.3]} position={[s * (W / 2 + 0.12), i ? -0.1 : 0.1, 0.1]} bevel={0.04} />
            ))}
          </group>
        ))}
      </group>
      <mesh
        visible={false}
        position={[0, LOW_AT, 0.1]}
        {...handlers}
        onPointerDown={live && open ? (e) => {
          const g = root.current!;
          const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1).transformDirection(g.matrixWorld), g.getWorldPosition(new THREE.Vector3()));
          let sent = guess.left;
          const send = (p: THREE.Vector3) => {
            const y = Math.abs(g.worldToLocal(p.clone()).y - LOW_AT);
            const near = LEFT_CHOICES.reduce((a, b) => (Math.abs(jawAt(b) - y) < Math.abs(jawAt(a) - y) ? b : a));
            if (near === sent) return;
            sent = near;
            sfx('tick', { gain: 0.6 });
            dispatch({ type: 'guessLeft', value: near });
          };
          send(e.point);
          begin(e, { plane, move: send, finish: () => undefined });
        } : undefined}
      >
        <planeGeometry args={[W + 0.6, 2.3]} />
      </mesh>
    </group>
  );
}

const PITCH = 0.62, FIRST = -2.32;
const SEGMENTS = 25, DB_EACH = 3, SEG = 0.079;
const colX = (i: number) => FIRST + i * PITCH;
const LINE_Z = 0.42;
const segZ = (db: number) => LINE_Z - (db / DB_EACH) * SEG;

/** One column of lamps for every number of bits, three decibels a lamp. The white bar is the formula. */
function Columns({ state, live, dispatch }: { state: SoundState; live: boolean; dispatch: Go }) {
  const { noiseBits, shown } = state;
  const lamps = useRef<THREE.InstancedMesh>(null), marks = useRef<THREE.InstancedMesh>(null);
  const flat = useMemo(() => new THREE.MeshBasicMaterial({ toneMapped: false }), []);
  const white = useMemo(() => new THREE.MeshBasicMaterial({ color: '#fff6e2', toneMapped: false }), []);
  useEffect(() => () => (flat.dispose(), white.dispose()), [flat, white]);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4(), c = new THREE.Color();
    NOISE_BITS.forEach((bits, i) => {
      const known = shown.noise || bits === ASKED_BITS, db = known ? noiseAt(bits).db : 0;
      for (let k = 0; k < SEGMENTS; k += 1) {
        const id = i * SEGMENTS + k;
        lamps.current!.setMatrixAt(id, m.makeTranslation(colX(i), 0.04, segZ((k + 0.5) * DB_EACH)));
        const lit = db >= (k + 0.5) * DB_EACH;
        lamps.current!.setColorAt(id, c.set(lit ? (bits === noiseBits ? '#7df0ff' : '#2f8ea1') : '#1b1712'));
      }
      marks.current!.setMatrixAt(i, known ? m.makeTranslation(colX(i), 0.08, segZ(formulaDb(bits))) : m.makeScale(0, 0, 0));
    });
    lamps.current!.instanceMatrix.needsUpdate = marks.current!.instanceMatrix.needsUpdate = true;
    lamps.current!.instanceColor!.needsUpdate = true;
    lamps.current!.computeBoundingSphere();
    marks.current!.computeBoundingSphere();
  }, [noiseBits, shown.noise]);
  return (
    <group>
      <Block mat="blackSteel" tint="#1a1715" size={[PITCH * NOISE_BITS.length + 0.14, 0.05, SEGMENTS * SEG + 0.12]} position={[colX(4.5), 0, LINE_Z - (SEGMENTS * SEG) / 2]} bevel={0.02} cast={false} />
      <instancedMesh ref={lamps} args={[blockGeometry(0.46, 0.05, SEG * 0.68, 0.012), flat, NOISE_BITS.length * SEGMENTS]} />
      <instancedMesh ref={marks} args={[blockGeometry(0.56, 0.05, 0.035, 0.01), white, NOISE_BITS.length]} />
      {NOISE_BITS.map((bits, i) => (
        <Key key={bits} position={[colX(i), 0, 0.78]} width={0.5} depth={0.5} text={String(bits)} on={bits === noiseBits} color="#5fe3f2" disabled={!live || !shown.noise} onPress={() => dispatch({ type: 'noiseBits', value: bits })} />
      ))}
    </group>
  );
}

const SWING = 1.0;
/** Needle angle for a reading: 0 dB far left, 80 dB far right. */
export const needleAt = (db: number) => SWING - (Math.min(80, Math.max(0, db)) / 80) * 2 * SWING;

/** The big meter by the lamp: one needle follows the measurement, the other the textbook formula. */
function Meter({ state }: { state: SoundState }) {
  const { noiseBits } = state;
  const red = useRef<THREE.Group>(null), black = useRef<THREE.Group>(null);
  const a = useSpring(needleAt(noiseAt(noiseBits).db), 46, 7.5), b = useSpring(needleAt(formulaDb(noiseBits)), 60, 12);
  useFrame(() => {
    red.current!.rotation.z = a.current;
    black.current!.rotation.z = b.current;
  });
  return (
    <group>
      <Block mat="walnut" tint="#a98a6c" size={[3.3, 2.9, 1.3]} position={[0, 1.45, -0.68]} bevel={0.12} />
      <Block mat="brass" size={[3.02, 2.2, 0.12]} position={[0, 1.62, 0]} bevel={0.05} />
      <Painting
        lit
        width={2.8}
        height={1.98}
        px={180}
        position={[0, 1.62, 0.07]}
        text="信噪比分贝实测公式0123456789"
        deps={[]}
        draw={(c, w, h) => {
          c.fillStyle = '#d2bb85';
          c.fillRect(0, 0, w, h);
          const shade = c.createLinearGradient(0, 0, 0, h);
          shade.addColorStop(0, 'rgba(90,50,10,.38)');
          shade.addColorStop(0.35, 'rgba(90,50,10,0)');
          c.fillStyle = shade;
          c.fillRect(0, 0, w, h);
          const x = w / 2, y = h * 0.93, R = h * 0.66;
          c.strokeStyle = '#2b1c10';
          c.lineWidth = 5;
          c.beginPath();
          c.arc(x, y, R, -Math.PI / 2 - SWING, -Math.PI / 2 + SWING);
          c.stroke();
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillStyle = '#2b1c10';
          c.font = uiFont(40, 700);
          for (let db = 0; db <= 80; db += 5) {
            const t = -Math.PI / 2 - needleAt(db), big = db % 20 === 0;
            c.lineWidth = big ? 6 : 3;
            c.beginPath();
            c.moveTo(x + Math.cos(t) * R, y + Math.sin(t) * R);
            c.lineTo(x + Math.cos(t) * (R - (big ? 30 : 16)), y + Math.sin(t) * (R - (big ? 30 : 16)));
            c.stroke();
            if (big) c.fillText(String(db), x + Math.cos(t) * (R + 34), y + Math.sin(t) * (R + 34));
          }
          c.fillText('信噪比 分贝', x, h * 0.54);
        }}
      />
      {([[black, '#1c1109', 0.09, 0.07], [red, '#e0301a', 0.12, 0.03]] as const).map(([ref, color, z, w], i) => (
        <group key={i} ref={ref} position={[0, 0.72, z]}>
          <mesh position={[0, 0.66, 0]}>
            <planeGeometry args={[w, 1.32]} />
            <meshBasicMaterial color={color} toneMapped={false} />
          </mesh>
        </group>
      ))}
      <mesh material={material('blackSteel')} position={[0, 0.7, 0.12]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.2, 0.22, 0.1, 32]} />
      </mesh>
      <group position={[0, 0.26, 0.01]}>
        <Block mat="paper" tint="#e6d8b8" size={[2.7, 0.36, 0.05]} bevel={0.02} cast={false} />
        <Engraving text="红针实测" height={0.31} weight={700} color="#a82412" position={[-0.65, 0, 0.03]} />
        <Engraving text="黑针公式" height={0.31} weight={700} color="#23170d" position={[0.65, 0, 0.03]} />
      </group>
    </group>
  );
}

function lines(s: SoundState): DisplayLine[] {
  if (!s.shown.noise) return [{ text: `猜：误差还剩 ${s.guess.left}%`, size: 0.42 }, { text: `${ASKED_BITS} 位再加 1 位，拖铜尺来猜`, size: 0.3, color: '#e3cfae' }];
  const percent = Math.round(leftAfter(s.noiseBits - 1) * 100), gain = noiseAt(s.noiseBits).db - (s.noiseBits > NOISE_BITS[0] ? noiseAt(s.noiseBits - 1).db : 0);
  if (s.noiseBits === NOISE_BITS[0]) return [{ text: `信噪比 ${noiseAt(s.noiseBits).db.toFixed(1)} 分贝`, size: 0.42, color: '#7fe6f5' }, { text: '台阶粗，沙沙声很响', size: 0.3, color: '#e3cfae' }];
  return [
    { text: `误差只剩 ${percent}%`, size: 0.44, color: '#7fe6f5' },
    { text: `${s.noiseBits !== ASKED_BITS + 1 ? '' : Math.abs(s.guess.left - percent) < 5 ? '猜对了。' : `你猜 ${s.guess.left}%。`}比 ${s.noiseBits - 1} 位多了 ${gain.toFixed(1)} 分贝`, size: 0.3, color: '#e3cfae' },
  ];
}

export function NoiseStation({ state, dispatch, live, active }: { state: SoundState; dispatch: Go; live: boolean; active: boolean }) {
  const { noiseBits, shown, listen } = state;
  const text = useMemo(() => lines(state), [state]);
  // ten seconds of sound to measure: one at a time, before anyone asks
  useEffect(() => {
    const ids = NOISE_BITS.map((bits, i) => window.setTimeout(() => noiseAt(bits), 400 + i * 70));
    return () => ids.forEach((id) => window.clearTimeout(id));
  }, []);
  return (
    <group>
      <Spot position={[-5.75, 8.2, -1.9]} drop={9.6} spread={2.4} />
      <Block mat="walnut" tint="#c0a68c" size={[3.5, 3.1, 2.3]} position={[-6.0, ROOM.floor + 1.55, -2.4]} bevel={0.08} />
      <group position={[-6.0, ROOM.floor + 3.1, -1.5]} rotation={[-0.06, 0.3, 0]}>
        <Meter state={state} />
      </group>
      <Screen state={state} live={live} dispatch={dispatch} />
      <Readout lines={text} />
      <Signs state={state} live={live} dispatch={dispatch} />
      <Block mat="walnut" tint="#c0a68c" size={[3.4, 2.0, 2.4]} position={[7.35, ROOM.floor + 1.0, -1.2]} bevel={0.08} />
      <Scope position={[7.35, ROOM.floor + 2.0, -0.35]} rotation={[0, -0.22, 0]} active={active} />
      <Console width={12} x={3.15}>
        <Columns state={state} live={live} dispatch={dispatch} />
        <Key position={[6.65, 0, -1.15]} width={3.3} text="放声音，再放误差" on={listen?.what === 'noise'} color="#5fe3f2" disabled={!live} onPress={() => dispatch({ type: 'listen', what: 'noise' })} />
        {shown.noise ? null : <Key position={[6.65, 0, -0.25]} width={2.1} text="揭晓" color="#ff5b46" disabled={!live} onPress={() => dispatch({ type: 'reveal' })} />}
        <Plate lit text={`亮格实测 ${noiseAt(noiseBits).db.toFixed(1)} 分贝`} color="#8fe9f5" position={[6.65, 0.06, shown.noise ? -0.2 : 0.48]} width={3.5} />
        {shown.noise ? <Plate lit text={`白线公式 ${formulaDb(noiseBits).toFixed(1)} 分贝`} color="#fff0d0" position={[6.65, 0.06, 0.48]} width={3.5} /> : null}
      </Console>
    </group>
  );
}
