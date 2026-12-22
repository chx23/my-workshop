import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import { useHot, useSpring } from '../../../platform/three/kit/controls.tsx';
import { Block, type DisplayLine } from '../../../platform/three/kit/displays.tsx';
import { material } from '../../../platform/three/kit/materials.ts';
import { useParts } from '../../../platform/three/kit/useParts.ts';
import { measuredToneClip, OUT_RATE } from '../engine/render.ts';
import { ALIAS_RATES, ASKED_RATE, BAR_HZ, foldedHz, FORK_HZ } from '../engine/tone.ts';
import { comb } from '../engine/pcm.ts';
import { curveOf, CYCLE_HZ, KNOTS, type Shape } from '../engine/wave.ts';
import { thousands, type SoundAction, type SoundState } from '../model.ts';
import { Console, Fader, Key, Plate } from './desk.tsx';
import { RIG_AT, ROOM, SWEEP_SECONDS } from './layout.ts';
import { Readout, Rig } from './Rig.tsx';
import { Scope } from './Scope.tsx';
import { Signs } from './Signs.tsx';
import { Spot } from './Studio.tsx';

type Go = (a: SoundAction) => void;
const LEVEL = 0.88;
/** Fine enough to look exact, short enough that no number on the tape has to be left out. */
const FORK_BITS = 7;
/** The fork's tone over the width of the screen: twelve full swings. */
export const FORK_SHAPE: Shape = Array.from({ length: KNOTS }, (_, k) => LEVEL * Math.sin((2 * Math.PI * FORK_HZ * k) / (CYCLE_HZ * KNOTS)));

/** One screen's width out of the very samples that are played, brought back to the string's height. */
export function heardCurve(rate: number): Float32Array {
  const { data, gain } = measuredToneClip(FORK_HZ, rate);
  const from = OUT_RATE * 0.4, n = OUT_RATE / CYCLE_HZ + 1;
  return data[0].slice(from, from + n).map((v) => (v / gain) * LEVEL);
}

/** A tuning fork on its sounding box. Struck, its two arms swing against each other. */
function Fork({ position, ringing, live, onStrike }: { position: readonly [number, number, number]; ringing: boolean; live: boolean; onStrike: () => void }) {
  const { hot, handlers } = useHot(live);
  const arms = useRef<THREE.Group>(null);
  const swing = useSpring(ringing ? 1 : 0, 60, 14);
  const bend = useParts(() => new THREE.TorusGeometry(0.42, 0.13, 16, 28, Math.PI).rotateZ(Math.PI));
  useFrame(({ clock }) => {
    const a = Math.sin(clock.elapsedTime * 95) * 0.022 * swing.current;
    arms.current!.children[0].rotation.z = a;
    arms.current!.children[1].rotation.z = -a;
  });
  const steel = material('steel', hot ? '#e9eef2' : '#c3cad1');
  return (
    <group position={[...position]} {...handlers} onClick={live ? (e) => (e.stopPropagation(), e.delta < 6 && onStrike()) : undefined}>
      <Block mat="beech" tint="#c79a63" size={[2.5, 0.95, 1.5]} position={[0, 0.48, 0]} bevel={0.06} />
      <mesh position={[0, 0.5, 0.755]}>
        <circleGeometry args={[0.3, 32]} />
        <meshBasicMaterial color="#0d0704" />
      </mesh>
      <mesh material={material('brass')} position={[0, 1.02, 0]} castShadow>
        <cylinderGeometry args={[0.22, 0.28, 0.16, 28]} />
      </mesh>
      <mesh material={steel} position={[0, 1.35, 0]} castShadow>
        <cylinderGeometry args={[0.11, 0.13, 0.6, 20]} />
      </mesh>
      <mesh geometry={bend} material={steel} position={[0, 2.16, 0]} castShadow />
      <group ref={arms} position={[0, 2.16, 0]}>
        {[-1, 1].map((s) => (
          <group key={s} position={[s * 0.42, 0, 0]}>
            <Block mat="steel" tint={hot ? '#e9eef2' : '#c3cad1'} size={[0.25, 2.5, 0.25]} position={[0, 1.25, 0]} bevel={0.05} />
          </group>
        ))}
      </group>
      <mesh visible={false} position={[0, 2.6, 0]}>
        <boxGeometry args={[1.6, 4.4, 1]} />
      </mesh>
      <group position={[0, 0.2, 0.78]}>
        <Block mat="paper" tint="#d9ccb0" size={[1.7, 0.36, 0.05]} position={[0, -0.02, 0]} bevel={0.03} />
        <Engraving text={`${thousands(FORK_HZ)} 赫兹`} height={0.32} weight={700} color="#23170d" position={[0, -0.02, 0.03]} />
      </group>
    </group>
  );
}

const PITCH = 0.94;
const barX = (i: number) => -1.72 + i * PITCH;
/** Before the guess the mallet waits beside the last bar. */
const malletX = (hz: number) => (hz ? barX(BAR_HZ.indexOf(hz as 250)) : barX(BAR_HZ.length) - 0.24);
const barLength = (hz: number) => 0.95 + 1.0 / Math.sqrt(hz / 250);

/** Metal bars, one for each pitch that can come out. A red mallet rests on the guess. */
function Bars({ state, live, dispatch }: { state: SoundState; live: boolean; dispatch: Go }) {
  const { guess, shown, listen, aliasRate } = state;
  const now = foldedHz(FORK_HZ, aliasRate);
  const mallet = useRef<THREE.Group>(null);
  const x = useSpring(malletX(guess.hz), 170, 17);
  useFrame(() => {
    mallet.current!.position.x = x.current;
  });
  return (
    <group position={[0, 0, 0.1]}>
      {[-0.52, 0.52].map((z) => (
        <Block key={z} mat="walnut" size={[PITCH * 7 + 0.2, 0.14, 0.18]} position={[barX(3), 0.08, z]} rotation={[0, z > 0 ? 0.045 : -0.045, 0]} bevel={0.04} />
      ))}
      {BAR_HZ.map((hz, i) => (
        <Bar key={hz} hz={hz} x={barX(i)} lit={shown.alias && !state.sweeping && now === hz} sounding={listen?.what === 'bar' && listen.hz === hz} live={live} onHit={() => dispatch({ type: 'bar', hz })} />
      ))}
      <group ref={mallet}>
        <mesh position={[0, 0.42, -0.36]} castShadow>
          <sphereGeometry args={[0.17, 24, 18]} />
          <meshPhysicalMaterial color="#c4321f" roughness={0.5} clearcoat={0.6} />
        </mesh>
        <mesh material={material('beech')} position={[0.0, 0.6, -0.92]} rotation={[-1.28, 0, 0]} castShadow>
          <cylinderGeometry args={[0.035, 0.05, 1.2, 12]} />
        </mesh>
      </group>
    </group>
  );
}
function Bar({ hz, x, lit, sounding, live, onHit }: { hz: number; x: number; lit: boolean; sounding: boolean; live: boolean; onHit: () => void }) {
  const { hot, handlers } = useHot(live);
  const ref = useRef<THREE.Group>(null);
  const hit = useSpring(sounding ? 1 : 0, 500, 14);
  useFrame(() => {
    ref.current!.position.y = 0.21 - 0.05 * hit.current;
  });
  return (
    <group ref={ref} position={[x, 0.21, 0]} {...handlers} onClick={live ? (e) => (e.stopPropagation(), e.delta < 6 && onHit()) : undefined}>
      <Block mat="enamel" tint={lit ? '#7fe6f5' : hot ? '#fff0cc' : '#cdbf9d'} size={[0.8, 0.11, barLength(hz)]} bevel={0.035} />
      <Engraving text={String(hz)} height={0.33} weight={700} color="#17110a" position={[0, 0.06, 0.1]} rotation={[-Math.PI / 2, 0, 0]} />
    </group>
  );
}

function lines(s: SoundState): DisplayLine[] {
  if (s.sweeping) return [{ text: '正在量', size: 0.44, color: '#ff8b6e' }, { text: `每秒 ${thousands(s.aliasRate)} 次`, size: 0.31, color: '#e3cfae' }];
  if (!s.shown.alias) return [{ text: s.guess.hz ? `你猜 ${thousands(s.guess.hz)} 赫兹` : '猜：敲一根琴条', size: 0.42 }, { text: `每秒只量 ${thousands(s.aliasRate)} 次，听到多高`, size: 0.29, color: '#e3cfae' }];
  const out = foldedHz(FORK_HZ, s.aliasRate);
  return out === FORK_HZ
    ? [{ text: `还是 ${thousands(out)} 赫兹`, size: 0.44, color: '#7ff0b2' }, { text: '每个来回量到了两次以上', size: 0.29, color: '#e3cfae' }]
    : [{ text: `听成 ${thousands(out)} 赫兹`, size: 0.44, color: '#7fe6f5' }, { text: `${s.aliasRate !== ASKED_RATE ? '' : s.guess.hz === out ? '猜对了。' : `你猜 ${thousands(s.guess.hz)}。`}两次之间，漏掉了来回`, size: 0.29, color: '#e3cfae' }];
}

export function AliasStation({ state, dispatch, live, active, sweep }: { state: SoundState; dispatch: Go; live: boolean; active: boolean; sweep: RefObject<number> }) {
  const { aliasRate, sweeping, shown, listen } = state;
  const measured = shown.alias || sweeping === 'fork';
  const teeth = aliasRate / CYCLE_HZ;
  const codes = useMemo(() => (measured ? comb(curveOf(FORK_SHAPE), teeth, FORK_BITS) : null), [measured, teeth]);
  const through = useMemo(() => (measured ? heardCurve(aliasRate) : null), [measured, aliasRate]);
  const text = useMemo(() => lines(state), [state]);
  const free = live && !sweeping;
  return (
    <group>
      <Spot position={[-5.75, 8.2, -1.9]} drop={9.6} spread={2.4} />
      <Block mat="walnut" tint="#c0a68c" size={[3.2, 1.5, 2.3]} position={[-5.9, ROOM.floor + 0.75, -2.4]} bevel={0.08} />
      <Fork position={[-5.9, ROOM.floor + 1.5, -2.4]} ringing={listen?.what === 'fork'} live={free} onStrike={() => dispatch({ type: 'listen', what: 'fork' })} />
      <Rig shape={FORK_SHAPE} teeth={teeth} bits={FORK_BITS} codes={codes} sweep={sweep} seconds={SWEEP_SECONDS.fork} through={through} live={false} running={listen?.what === 'fold'} />
      <Readout lines={text} />
      <Signs state={state} live={live} dispatch={dispatch} />
      <Block mat="walnut" tint="#c0a68c" size={[3.4, 2.0, 2.4]} position={[7.35, ROOM.floor + 1.0, -1.2]} bevel={0.08} />
      <Scope position={[7.35, ROOM.floor + 2.0, -0.35]} rotation={[0, -0.22, 0]} active={active} />
      <Console width={12} x={3.15}>
        <Bars state={state} live={free} dispatch={dispatch} />
        <Fader position={[5.35, 0, 0.05]} length={2.1} value={ALIAS_RATES.indexOf(aliasRate as 4000) / (ALIAS_RATES.length - 1)} steps={ALIAS_RATES.length} disabled={!free || !shown.alias} onChange={(v) => dispatch({ type: 'aliasRate', value: ALIAS_RATES[Math.round(v * (ALIAS_RATES.length - 1))] })} />
        <Plate lit text={`每秒量 ${thousands(aliasRate)} 次`} position={[7.35, 0.06, 0.82]} width={2.8} />
        <Key position={[7.35, 0, -1.15]} width={2.1} text="敲音叉" on={listen?.what === 'fork'} disabled={!free} onPress={() => dispatch({ type: 'listen', what: 'fork' })} />
        {shown.alias ? (
          <Key position={[7.35, 0, -0.2]} width={2.1} text="再听一次" on={listen?.what === 'fold'} color="#5fe3f2" disabled={!free} onPress={() => dispatch({ type: 'listen', what: 'fold' })} />
        ) : (
          <Key position={[7.35, 0, -0.2]} width={2.1} text="揭晓" color="#ff5b46" on={sweeping !== null} disabled={!free || !state.guess.hz} onPress={() => dispatch({ type: 'reveal' })} />
        )}
      </Console>
    </group>
  );
}
