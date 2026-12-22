import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import { Block, blockGeometry, type DisplayLine } from '../../../platform/three/kit/displays.tsx';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import type { V3 } from '../../../platform/three/primitives.tsx';
import { LEVELS, LOOK, lookAt, mix, MODE_NAME, MODES } from '../engine/mix.ts';
import { sampleOf, thousands, type SoundAction, type SoundState } from '../model.ts';
import { Console, Fader, Key, Plate, UP } from './desk.tsx';
import { RIG, RIG_AT, ROOM } from './layout.ts';
import { stairs, useRibbon } from './ribbon.ts';
import { Frame, Readout } from './Rig.tsx';
import { Scope } from './Scope.tsx';
import { Speaker } from './Speaker.tsx';
import { Signs } from './Signs.tsx';
import { Spot } from './Studio.tsx';

type Go = (a: SoundAction) => void;
const W = RIG.width;
const MID = -0.24;
/** Height of a full byte on the screen; a sum of two tracks can stand twice as high. */
const BYTE_H = 1.16;
const yOf = (v: number) => MID + (v / 128) * BYTE_H;
const COL = W / LOOK;
const ball = new THREE.SphereGeometry(1, 16, 12);

/** Thirty-two samples of the mix between the two ends of a byte. */
function Screen({ state }: { state: SoundState }) {
  const { levels, mode } = state;
  const m = mix(levels.a, levels.b, mode), from = lookAt(), picked = sampleOf(state) - from;
  const out = useRibbon(LOOK * 2, '#5fe3f2', 0.18, 1.25, 0.2);
  const right = useRibbon(LOOK * 2, '#ffb65c', 0.13, 0.62, 0.16);
  const falls = useRef<THREE.InstancedMesh>(null), beads = useRef<THREE.InstancedMesh>(null), mark = useRef<THREE.Group>(null);
  const now = useMemo(() => ({ out: new Float32Array(LOOK), sum: new Float32Array(LOOK), first: true }), []);
  const { red, bead, m4, cool, hot } = useMemo(
    () => ({
      red: new THREE.MeshBasicMaterial({ color: '#ff3b22', transparent: true, opacity: 0.42, depthWrite: false, toneMapped: false }),
      bead: new THREE.MeshBasicMaterial({ toneMapped: false }),
      m4: new THREE.Matrix4(),
      cool: new THREE.Color('#d3f8ff'),
      hot: new THREE.Color('#ff6a4d'),
    }),
    []
  );
  useEffect(() => () => (red.dispose(), bead.dispose()), [red, bead]);
  useFrame((_, dt) => {
    const k = now.first || stageBridge.motionReduced() ? 1 : 1 - Math.exp(-9 * Math.min(dt, 0.1));
    now.first = false;
    for (let i = 0; i < LOOK; i += 1) {
      const sum = m.a[from + i] + m.b[from + i], over = sum > 127 || sum < -128;
      now.out[i] += (m.out[from + i] - now.out[i]) * k;
      now.sum[i] += (sum - now.sum[i]) * k;
      const x = -W / 2 + (i + 0.5) * COL, top = yOf(now.sum[i]), end = yOf(now.out[i]);
      // the drop from where the sum belongs to where eight bits put it
      falls.current!.setMatrixAt(i, over && mode !== 'half' ? m4.makeScale(COL * 0.62, Math.max(0.001, Math.abs(top - end)), 1).setPosition(x, (top + end) / 2, 0.01) : m4.makeScale(0, 0, 0));
      beads.current!.setMatrixAt(i, m4.makeScale(0.075, 0.075, 0.075).setPosition(x, end, 0.08));
      beads.current!.setColorAt(i, over && mode !== 'half' ? hot : cool);
    }
    falls.current!.instanceMatrix.needsUpdate = beads.current!.instanceMatrix.needsUpdate = true;
    beads.current!.instanceColor!.needsUpdate = true;
    out.draw(stairs(out, LOOK, -W / 2, W / 2, (i) => yOf(now.out[i])));
    right.draw(stairs(right, LOOK, -W / 2, W / 2, (i) => yOf(now.sum[i])));
    mark.current!.position.x += (-W / 2 + (picked + 0.5) * COL - mark.current!.position.x) * k;
  });
  return (
    <group position={[...RIG_AT]}>
      <Frame tape={false} rail={false} />
      <Block mat="walnut" tint="#6b5947" size={[W, 0.02, 0.02]} position={[0, MID, -0.12]} cast={false} />
      {([[127, '+127'], [-128, '−128']] as const).map(([v, text]) => (
        <group key={v} position={[0, yOf(v), 0]}>
          <Block mat="brass" size={[W + 0.7, 0.07, 0.12]} position={[0, v > 0 ? 0.05 : -0.05, 0]} bevel={0.025} />
          {[-1, 1].map((s) => (
            <group key={s} position={[s * (W / 2 + 0.4), v > 0 ? 0.05 : -0.05, 0.1]}>
              <Block mat="enamel" tint="#7d1f14" size={[1.02, 0.46, 0.12]} bevel={0.05} />
              <Engraving glow text={text} height={0.4} weight={700} color="#ffe9cf" position={[0, 0, 0.066]} />
            </group>
          ))}
        </group>
      ))}
      <group ref={mark} position={[0, MID, -0.05]}>
        <mesh>
          <planeGeometry args={[COL, 4.9]} />
          <meshBasicMaterial color="#ffd48a" transparent opacity={0.13} depthWrite={false} />
        </mesh>
      </group>
      <instancedMesh ref={falls} args={[blockGeometry(1, 1, 0.01, 0.001), red, LOOK]} frustumCulled={false} renderOrder={2} />
      <mesh geometry={right.geometry} material={right.material} frustumCulled={false} renderOrder={3} position={[0, 0, 0.03]} />
      <mesh geometry={out.geometry} material={out.material} frustumCulled={false} renderOrder={4} position={[0, 0, 0.05]} />
      <instancedMesh ref={beads} args={[ball, bead, LOOK]} frustumCulled={false} />
    </group>
  );
}

/** What one track sends to the sum: the same thirty-two samples, after its fader. */
function TrackWindow({ position, samples, color }: { position: V3; samples: Int8Array; color: string }) {
  const line = useRibbon(LOOK * 2, color, 0.09, 1.4, 0.24);
  const now = useMemo(() => new Float32Array(LOOK), []);
  const from = lookAt(), w = 2.3;
  useFrame((_, dt) => {
    const k = stageBridge.motionReduced() ? 1 : 1 - Math.exp(-9 * Math.min(dt, 0.1));
    for (let i = 0; i < LOOK; i += 1) now[i] += (samples[from + i] - now[i]) * k;
    line.draw(stairs(line, LOOK, -w / 2 + 0.08, w / 2 - 0.08, (i) => (now[i] / 128) * 0.56));
  });
  return (
    <group position={[...position]} rotation={[UP, 0, 0]}>
      <Block mat="brass" size={[w + 0.16, 1.36, 0.08]} bevel={0.04} />
      <Block mat="rubber" tint="#0b0907" size={[w, 1.2, 0.08]} position={[0, 0, 0.02]} bevel={0.02} cast={false} />
      <mesh geometry={line.geometry} material={line.material} frustumCulled={false} renderOrder={3} position={[0, 0, 0.08]} />
    </group>
  );
}

function lines(s: SoundState): DisplayLine[] {
  const m = mix(s.levels.a, s.levels.b, s.mode), i = sampleOf(s);
  const a = m.a[i], b = m.b[i], sum = a + b;
  const signed = (v: number) => (v < 0 ? `(−${-v})` : String(v)), plain = (v: number) => String(v).replace('-', '−');
  const first = { text: `${plain(a)} + ${signed(b)} = ${plain(sum)}`, size: 0.44 };
  if (!m.over) return [first, { text: '放得进 8 位', size: 0.31, color: '#7ff0b2' }];
  if (s.mode === 'wrap') return [first, { text: `放不下，变成 ${plain(m.out[i])}`, size: 0.36, color: '#ff8b6e' }];
  if (s.mode === 'clip') return [first, { text: `放不下，停在 ${plain(m.out[i])}`, size: 0.36, color: '#ffc466' }];
  return [first, { text: `各减一半再加，得 ${plain(m.out[i])}`, size: 0.33, color: '#7ff0b2' }];
}

export function MixStation({ state, dispatch, live, active }: { state: SoundState; dispatch: Go; live: boolean; active: boolean }) {
  const { levels, mode, listen } = state;
  const m = mix(levels.a, levels.b, mode);
  const text = useMemo(() => lines(state), [state]);
  const play = () => dispatch({ type: 'listen', what: 'mix' });
  return (
    <group>
      <Spot position={[-5.75, 8.2, -1.9]} drop={9.6} spread={2.4} />
      <Block mat="walnut" tint="#a98a6c" size={[3.1, 1.7, 2.4]} position={[-6.0, ROOM.floor + 0.85, -2.5]} bevel={0.08} />
      <Speaker position={[-6.0, ROOM.floor + 1.7, -1.55]} rotation={[0, 0.34, 0]} live={live} onPress={play} />
      <Screen state={state} />
      <Readout lines={text} />
      <Signs state={state} live={live} dispatch={dispatch} />
      <Block mat="walnut" tint="#c0a68c" size={[3.4, 2.0, 2.4]} position={[7.45, ROOM.floor + 1.0, -1.2]} bevel={0.08} />
      <Scope position={[7.45, ROOM.floor + 2.0, -0.35]} rotation={[0, -0.22, 0]} milliseconds={14} active={active} />
      <Console width={12} x={3.15}>
        {(['a', 'b'] as const).map((k, i) => (
          <group key={k} position={[i * 3.75, 0, 0]}>
            <Fader position={[-2.05, 0, -0.1]} length={1.9} value={levels[k] / 3} steps={LEVELS.length} color={i ? '#3f9fc0' : '#d8442e'} disabled={!live} onChange={(v) => dispatch({ type: 'level', track: k, value: Math.round(v * 3) })} />
            <TrackWindow position={[-0.28, 0.16, -0.66]} samples={m[k]} color={i ? '#8fe9f5' : '#ffb65c'} />
            <Plate lit text={`${i ? '高音' : '低音'}轨 ×${levels[k]}`} position={[-0.28, 0.06, 0.56]} width={2.3} />
          </group>
        ))}
        {MODES.map((id, i) => (
          <Key key={id} position={[6.0 + (i % 2) * 2.02, 0, -1.1 + Math.floor(i / 2) * 0.88]} width={1.88} text={MODE_NAME[id]} on={mode === id} disabled={!live} onPress={() => (mode === id ? play() : dispatch({ type: 'mode', mode: id }))} />
        ))}
        <Key position={[8.02, 0, -0.22]} width={1.88} text="放混音" on={listen?.what === 'mix'} color="#5fe3f2" disabled={!live} onPress={play} />
        <Plate lit text={m.over && mode !== 'half' ? `${thousands(m.over)} 个和放不下` : '每个和都放得下'} color={m.over && mode !== 'half' ? '#ff8b6e' : '#7ff0b2'} position={[7.0, 0.06, 0.56]} width={3.7} />
      </Console>
    </group>
  );
}
