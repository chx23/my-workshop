import { useFrame } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import { useSpring } from '../../../platform/three/kit/controls.tsx';
import { Block, blockGeometry, type DisplayLine } from '../../../platform/three/kit/displays.tsx';
import { material } from '../../../platform/three/kit/materials.ts';
import { BELL_HZ, BITS, board, boardAt, COLUMNS, LIMIT_BYTES, RATES, SECONDS } from '../engine/master.ts';
import { MODE_NAME, MODES } from '../engine/mix.ts';
import { bytesOf } from '../engine/pcm.ts';
import { foldedHz } from '../engine/tone.ts';
import { findings, thousands, type SoundAction, type SoundState } from '../model.ts';
import { Console, Fader, Key, Plate } from './desk.tsx';
import { RIG, RIG_AT, ROOM } from './layout.ts';
import { Frame, Readout } from './Rig.tsx';
import { Scope } from './Scope.tsx';
import { Spot } from './Studio.tsx';

type Go = (a: SoundAction) => void;
const W = RIG.width;
const BASE = -2.2, TALL = 3.9;
const xOf = (hz: number) => -W / 2 + boardAt(hz) * W;

/** All pitches of the material side by side, low to high. The shutter hides what the rate cannot keep. */
function Board({ rate }: { rate: number }) {
  const half = rate / 2;
  const voice = useRef<THREE.InstancedMesh>(null), bell = useRef<THREE.InstancedMesh>(null), ghost = useRef<THREE.InstancedMesh>(null);
  const shutter = useRef<THREE.Group>(null), curtain = useRef<THREE.Mesh>(null);
  const lost = half < BELL_HZ, falls = foldedHz(BELL_HZ, rate);
  const x = useSpring(xOf(half), 90, 17), k = useSpring(lost ? 1 : 0, 60, 13), to = useSpring(xOf(falls) - xOf(BELL_HZ), 90, 17);
  const { amber, cyan, red, m } = useMemo(
    () => ({
      amber: new THREE.MeshBasicMaterial({ color: '#ffae4d', toneMapped: false }),
      cyan: new THREE.MeshBasicMaterial({ color: '#8cf0ff', toneMapped: false }),
      red: new THREE.MeshBasicMaterial({ color: '#ff4a30', toneMapped: false, transparent: true, opacity: 0.9, depthWrite: false }),
      m: new THREE.Matrix4(),
    }),
    []
  );
  useEffect(() => () => (amber.dispose(), cyan.dispose(), red.dispose()), [amber, cyan, red]);
  useLayoutEffect(() => {
    const b = board(), col = W / COLUMNS;
    for (const [mesh, bars] of [[voice, b.voice], [bell, b.bell], [ghost, b.bell]] as const) {
      bars.forEach((h, i) => mesh.current!.setMatrixAt(i, h > 0.01 ? m.makeScale(col * 0.66, h * TALL, 1).setPosition(-W / 2 + (i + 0.5) * col, BASE + (h * TALL) / 2, 0) : m.makeScale(0, 0, 0)));
      mesh.current!.instanceMatrix.needsUpdate = true;
    }
  }, [m]);
  useFrame(() => {
    shutter.current!.position.x = x.current;
    const w = Math.max(0.001, W / 2 - x.current);
    curtain.current!.scale.x = w;
    curtain.current!.position.x = w / 2;
    ghost.current!.position.x = to.current * k.current;
    red.opacity = 0.9 * k.current;
    ghost.current!.visible = k.current > 0.02;
  });
  return (
    <group position={[...RIG_AT]}>
      <Frame tape={false} rail={false} />
      <Block mat="walnut" tint="#a08b76" size={[W, 0.05, 0.12]} position={[0, BASE - 0.03, -0.08]} cast={false} />
      {[1000, 10_000].map((hz) => (
        <Block key={hz} mat="walnut" tint="#5a4c3d" size={[0.025, 4.6, 0.02]} position={[xOf(hz), -0.24, -0.14]} cast={false} />
      ))}
      <instancedMesh ref={voice} args={[blockGeometry(1, 1, 0.08, 0.01), amber, COLUMNS]} frustumCulled={false} />
      <instancedMesh ref={bell} args={[blockGeometry(1, 1, 0.1, 0.01), cyan, COLUMNS]} position={[0, 0, 0.02]} frustumCulled={false} />
      <instancedMesh ref={ghost} args={[blockGeometry(1, 1, 0.1, 0.01), red, COLUMNS]} position={[0, 0, 0.14]} frustumCulled={false} renderOrder={5} />
      <group ref={shutter} position={[0, -0.2, 0.2]}>
        <mesh ref={curtain} material={material('felt', '#4a2a22')} castShadow receiveShadow position={[0, 0, 0.02]}>
          <boxGeometry args={[1, 4.84, 0.06]} />
        </mesh>
        <Block mat="brass" size={[0.12, 4.88, 0.16]} position={[0, 0, 0.04]} bevel={0.03} />
      </group>
      {/* on the beams of the frame, where the shutter never reaches */}
      <Engraving glow text="人声" height={0.34} weight={700} color="#ffc277" position={[xOf(800), 2.42, 0.07]} />
      <Engraving glow text="铃声" height={0.34} weight={700} color="#a5f3ff" position={[xOf(BELL_HZ), 2.42, 0.07]} />
      {([[100, '100'], [1000, '1,000'], [10_000, '10,000 赫兹']] as const).map(([hz, text]) => (
        <Engraving key={hz} glow text={text} height={0.3} weight={700} color="#e8cf9f" position={[xOf(hz) + (hz === 100 ? 0.35 : 0), -2.87, 0.07]} />
      ))}
    </group>
  );
}

/** One tin holds twelve thousand bytes. */
export const ROUND = 12_000;
const THICK = 0.155, ROUNDS = 32;
export const stackHeight = (bytes: number) => (bytes / ROUND) * THICK;

/** The file as a pile of film tins beside a brass gauge that shows how much will fit. */
function Pile({ bytes }: { bytes: number }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const h = useSpring(bytes / ROUND, 70, 14);
  const m = useMemo(() => new THREE.Matrix4(), []);
  const drawn = useRef(-1);
  const good = bytes <= LIMIT_BYTES;
  useFrame(() => {
    if (Math.abs(drawn.current - h.current) < 1e-4) return;
    const n = (drawn.current = h.current);
    for (let i = 0; i < ROUNDS; i += 1) {
      const part = Math.min(1, Math.max(0, n - i));
      // a tall pile never stands quite straight
      mesh.current!.setMatrixAt(i, part ? m.makeScale(1, part, 1).setPosition(Math.sin(i * 1.7) * 0.035, THICK * (i + part / 2), Math.cos(i * 2.3) * 0.035) : m.makeScale(0, 0, 0));
    }
    mesh.current!.instanceMatrix.needsUpdate = true;
  });
  const limit = stackHeight(LIMIT_BYTES);
  return (
    <group>
      <mesh material={material('brass')} position={[0, 0.05, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[1.22, 1.3, 0.1, 64]} />
      </mesh>
      <instancedMesh ref={mesh} args={[useRound(), material('aluminium', '#c9ccd0'), ROUNDS]} position={[0, 0.1, 0]} castShadow receiveShadow frustumCulled={false} />
      <mesh material={material('steel')} position={[1.42, 3, 0]} castShadow>
        <cylinderGeometry args={[0.05, 0.05, 6, 16]} />
      </mesh>
      <group position={[0, 0.1 + limit, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
          <torusGeometry args={[1.2, 0.05, 14, 72]} />
          <meshStandardMaterial color={good ? '#58d68d' : '#ff4a30'} emissive={good ? '#2fae66' : '#e02810'} emissiveIntensity={1.1} roughness={0.4} />
        </mesh>
        <Block mat="brass" size={[0.4, 0.2, 0.3]} position={[1.36, 0, 0]} bevel={0.04} />
        <group position={[0.1, 0, 1.3]}>
          <Block mat="enamel" tint={good ? '#1d5a38' : '#7d1f14'} size={[2.3, 0.46, 0.1]} bevel={0.05} />
          <Engraving glow text={`上限 ${thousands(LIMIT_BYTES)} 字节`} height={0.36} weight={700} color="#fff0d8" position={[0, 0, 0.055]} />
        </group>
      </group>
    </group>
  );
}
let round: THREE.BufferGeometry | null = null;
/** A flat film tin. Kept for the lifetime of the page, like the shared blocks. */
const useRound = () => (round ??= new THREE.LatheGeometry([[0, -0.5], [1.06, -0.5], [1.12, -0.42], [1.12, 0.3], [1.09, 0.42], [0.9, 0.44], [0.84, 0.36], [0, 0.36]].map(([x, y]) => new THREE.Vector2(x, y * THICK)), 56));

function lines(s: SoundState): DisplayLine[] {
  const { trial } = s;
  if (!trial) return [{ text: '人声加铃声，两秒', size: 0.4 }, { text: '定好数字，试录一遍', size: 0.31, color: '#e3cfae' }];
  return findings(trial).map((f) => ({ text: `${f.passed ? '✓' : '✗'} ${f.detail}`, size: 0.33, color: f.passed ? '#7ff0b2' : '#ff8b6e' }));
}

export function BuildStation({ state, dispatch, live, active }: { state: SoundState; dispatch: Go; live: boolean; active: boolean }) {
  const { choice: c, listen, trial } = state;
  const bytes = bytesOf(c.rate, c.bits, c.channels, SECONDS);
  const text = useMemo(() => lines(state), [state]);
  const at = (list: readonly number[], v: number) => list.indexOf(v) / (list.length - 1);
  const pick = (list: readonly number[], v: number) => list[Math.round(v * (list.length - 1))];
  const choose = (patch: Partial<typeof c>) => dispatch({ type: 'choose', patch });
  const X = [4.75, 6.6, 8.35] as const;
  return (
    <group>
      <Spot position={[-5.75, 8.6, -1.9]} drop={9.8} spread={2.4} />
      <Block mat="walnut" tint="#a98a6c" size={[3.2, 1.5, 3.0]} position={[-6.0, ROOM.floor + 0.75, -2.4]} bevel={0.08} />
      <group position={[-6.05, ROOM.floor + 1.5, -2.4]} rotation={[0, 0.3, 0]}>
        <Pile bytes={bytes} />
      </group>
      <Board rate={c.rate} />
      <Readout pairs={trial ? text : undefined} lines={trial ? undefined : text} />
      <Block mat="walnut" tint="#c0a68c" size={[3.4, 1.6, 2.4]} position={[7.45, ROOM.floor + 0.8, -1.2]} bevel={0.08} />
      <Scope position={[7.45, ROOM.floor + 1.6, -0.35]} rotation={[0, -0.22, 0]} scale={0.9} milliseconds={14} active={active} />
      <Console width={12.2} x={3.2}>
        <Plate lit text={`${thousands(c.rate)} × ${c.bits} × ${c.channels} × ${SECONDS} ÷ 8 = ${thousands(bytes)} 字节`} color={bytes <= LIMIT_BYTES ? '#7ff0b2' : '#ff8b6e'} position={[0.6, 0.06, -1.2]} width={6.3} height={0.35} />
        <Fader position={[-2.15, 0, 0.36]} length={1.5} value={at(RATES, c.rate)} steps={RATES.length} disabled={!live} onChange={(v) => choose({ rate: pick(RATES, v) })} />
        <Plate lit text={`每秒量 ${thousands(c.rate)} 次`} position={[-0.26, 0.06, 0.52]} width={2.8} />
        <Fader position={[1.75, 0, 0.36]} length={1.5} value={at(BITS, c.bits)} steps={BITS.length} color="#3f9fc0" disabled={!live} onChange={(v) => choose({ bits: pick(BITS, v) })} />
        <Plate lit text={`${c.bits} 位`} position={[2.8, 0.06, 0.52]} width={1.2} />
        <Key position={[X[0], 0, -1.2]} width={1.7} text="分两轨存" on={c.channels === 2} disabled={!live} onPress={() => choose({ channels: 2 })} />
        <Key position={[X[1], 0, -1.2]} width={1.7} text="混成一轨" on={c.channels === 1} disabled={!live} onPress={() => choose({ channels: 1 })} />
        <Key position={[X[2], 0, -1.2]} width={1.5} text="听素材" on={listen?.what === 'source'} color="#5fe3f2" disabled={!live} onPress={() => dispatch({ type: 'listen', what: 'source' })} />
        {MODES.map((id, i) => (
          <Key key={id} position={[X[i] + (i === 2 ? 0.02 : 0), 0, -0.32]} width={i === 2 ? 1.66 : 1.7} text={MODE_NAME[id]} on={c.channels === 1 && c.mode === id} disabled={!live || c.channels === 2} onPress={() => choose({ mode: id })} />
        ))}
        <Key position={[6.6, 0, 0.56]} width={3.4} text="试录一遍" on={listen?.what === 'master' || Boolean(trial)} color="#ff5b46" disabled={!live} onPress={() => dispatch({ type: 'trial' })} />
      </Console>
    </group>
  );
}
