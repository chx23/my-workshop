import { useFrame } from '@react-three/fiber';
import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { useJourney } from '../../../../platform/journey.ts';
import { RELICS, carriedAs, carriedInto } from '../../../../platform/relics.ts';
import { ThrowLever, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { PAD, cellsTo, lockByte, openByte } from '../../levels/byteLock.ts';
import { Jewel, Plate, Press, Print } from '../kit.tsx';
import type { Spin } from './DialFace.tsx';

/** The byte the whole journey began with, on the last lock of it. */

function firstByte(): { readonly pattern: number; readonly own: boolean } {
  const carried = carriedInto('D04', useJourney.getState().journey);
  return { pattern: (carriedAs(carried, 'byte') ?? RELICS.D01.sample.data).pattern, own: carried?.own ?? false };
}

/** Milliseconds one half takes to come to rest on the dial. */
const HALF = 1900;

export function useByteLock(on: boolean, e: number, d: number) {
  const [{ pattern: byte, own }, setFirst] = useState(firstByte);
  const setByte = (change: (b: number) => number) => setFirst((f) => ({ ...f, pattern: change(f.pattern) }));
  /** Halves that are locked: 0, 1 or 2. */
  const [shut, setShut] = useState(0);
  const [spin, setSpin] = useState<Spin>({ id: 'byte0', value: 1, cells: null });
  const [busy, setBusy] = useState(false);
  const timers = useRef<number[]>([]);
  const count = useRef(0);
  const touched = useRef(false);
  const later = (f: () => void, ms: number) => timers.current.push(window.setTimeout(f, stageBridge.motionReduced() ? 0 : ms));
  const stop = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };
  const go = useCallback(
    (lock: boolean, pattern: number) => {
      const { plain, locked } = lockByte(pattern, BigInt(e));
      const from = lock ? plain : locked, to = lock ? locked : plain;
      setBusy(true);
      sfx('power');
      const run = (i: 0 | 1) => {
        count.current += 1;
        // the hand is put on the half, and then goes the whole way
        setSpin({ id: `byte${count.current}`, value: to[i], cells: cellsTo(from[i], BigInt(lock ? e : d)) });
      };
      run(0);
      later(() => {
        setShut(1);
        sfx('relay');
        run(1);
      }, HALF);
      later(() => {
        setShut(lock ? 2 : 0);
        setBusy(false);
        sfx(lock ? 'power' : 'arrive', { pitch: lock ? 0.7 : 1 });
      }, HALF * 2);
    },
    [e, d]
  );
  useEffect(() => {
    if (!on || stageBridge.motionReduced()) return;
    // once by itself, so that nobody leaves without having seen it
    const start = byte;
    later(() => !touched.current && go(true, start), 1500);
    later(() => !touched.current && go(false, start), 1500 + HALF * 2 + 1500);
    return stop;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on]);
  return {
    own,
    byte,
    shut,
    busy,
    spin,
    flip(bit: number) {
      if (busy || shut) return;
      touched.current = true;
      setByte((b) => b ^ (1 << bit));
    },
    toggle() {
      if (busy) return;
      touched.current = true;
      stop();
      go(shut === 0, byte);
    },
  };
}
export type ByteLockState = ReturnType<typeof useByteLock>;

function Bit({ bit, value, hidden, live, onFlip }: { bit: number; value: number; hidden: boolean; live: boolean; onFlip: () => void }) {
  const ref = useRef<THREE.Group>(null);
  const a = useSpring(hidden ? Math.PI : 0, 60, 11);
  useFrame(() => {
    ref.current!.rotation.y = a.current;
  });
  return (
    <group>
      <Press onPress={onFlip} disabled={!live || hidden} sound="toggle" reach={[0.8, 1.2, 0.4]}>
        {(hot) => (
          <group ref={ref}>
            <Block mat={value ? 'brass' : 'ceramic'} tint={value ? (hot ? '#ffe0a0' : '#f2bd62') : hot ? '#dfe7ef' : '#a9b5c3'} size={[0.7, 1.05, 0.2]} bevel={0.06} />
            <Print text={String(value)} mono weight={700} height={1.0} color={value ? '#2c1802' : '#1a2430'} position={[0, 0, 0.105]} />
            <group rotation={[0, Math.PI, 0]}>
              <Block mat="blackSteel" size={[0.5, 0.86, 0.03]} position={[0, 0, 0.1]} bevel={0.04} />
              <Print text="?" weight={700} height={0.74} glow color="#5d7896" position={[0, 0, 0.12]} />
            </group>
          </group>
        )}
      </Press>
      <Jewel position={[0, 0.86, 0]} radius={0.11} color="#ffb340" on={!hidden && value === 1} />
      <Print text={String(1 << bit)} height={0.34} glow color="#9db0c8" position={[0, -0.76, 0.06]} />
    </group>
  );
}

export function ByteLock({ lock, e, live }: { lock: ByteLockState; e: number; live: boolean }) {
  const { byte, shut, busy } = lock;
  const { plain, locked } = lockByte(byte, BigInt(e));
  const back = openByte(locked);
  return (
    <group position={[-3.3, 0.3, 0.9]} rotation={[-0.16, 0, 0]}>
      <Block mat="iron" size={[7.7, 5.2, 0.3]} position={[0, 2.5, -0.3]} bevel={0.1} />
      <Block mat="brass" size={[7.76, 0.08, 0.36]} position={[0, 5.06, -0.28]} bevel={0.02} />
      {Array.from({ length: 8 }, (_, i) => {
        const bit = 7 - i;
        return (
          <group key={bit} position={[-3.24 + i * 0.9 + (i > 3 ? 0.18 : 0), 3.78, 0]}>
            <Bit bit={bit} value={(byte >> bit) & 1} hidden={shut > (i > 3 ? 1 : 0)} live={live && !busy} onFlip={() => lock.flip(bit)} />
          </group>
        );
      })}
      {[0, 1].map((i) => {
        const done = shut > i;
        return (
          <group key={i} position={[-1.89 + i * 3.78, 1.98, 0]}>
            <Block mat="steel" size={[3.5, 1.24, 0.24]} position={[0, 0, -0.08]} bevel={0.08} />
            <Print text={i === 0 ? '高四位' : '低四位'} height={0.34} color="#0f1720" position={[-1.12, 0.36, 0.05]} />
            <Plate text={`${plain[i] - PAD} + ${PAD} = ${plain[i]}`} position={[-0.62, -0.18, 0.09]} width={1.9} height={0.5} size={0.42} color={done ? '#50647c' : '#ffd27a'} />
            <Plate text={done ? String(locked[i]) : '…'} position={[1.1, -0.02, 0.09]} width={0.94} height={0.86} size={0.8} color={done ? '#8fc4ff' : '#50647c'} />
          </group>
        );
      })}
      <Print text={`垫 ${PAD}：0 和 1 怎么乘都不变，锁不住（拓展）`} height={0.36} glow color="#a9bdd6" position={[0.85, 1.12, -0.13]} />
      <group position={[-2.7, 0.36, 0.3]}>
        <ThrowLever position={[0, 0, 0]} on={shut > 0} length={0.8} disabled={!live || busy} onThrow={lock.toggle} />
      </group>
      <Press onPress={lock.toggle} disabled={!live || busy} sound="relay" reach={[2.2, 0.7, 0.2]} reachAt={[-0.7, 0.5, 0]}>
        {(hot) => <Plate text={busy ? '指针在走' : shut ? '用私钥打开' : '用公钥锁上'} position={[-0.7, 0.5, 0]} width={2.1} height={0.56} size={0.44} tint={hot ? '#3a2408' : undefined} color={busy ? '#8a94a3' : '#ffd27a'} />}
      </Press>
      <Plate text={shut === 2 ? '别人只看得到这两个数' : shut === 0 && back === byte ? '谁都读得出来：没上锁' : '先锁高四位，再锁低四位'} position={[2.02, 0.5, 0]} width={3.1} height={0.4} size={0.28} color={shut === 2 ? '#8fc4ff' : '#c9d6e8'} />
    </group>
  );
}
