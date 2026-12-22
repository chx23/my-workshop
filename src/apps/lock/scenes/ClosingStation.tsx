import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import { ramp } from '../../../platform/exhibits/wake.ts';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import { Block } from '../../../platform/three/kit/displays.tsx';
import { material } from '../../../platform/three/kit/materials.ts';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { publicOf, weigh } from '../engine/knapsack.ts';
import { bitsOfByte, groupsOf } from '../engine/message.ts';
import type { LockAction, LockState } from '../model.ts';
import { VaultDoor } from './Door.tsx';
import { DOOR } from './layout.ts';

/* The end of the journey: the byte it began with goes in, is locked, and comes back as it was. */

/** When each thing happens, in seconds from the start. */
const AT = { roll: 1.4, inside: 3.6, shut: 5.6, held: 8.4, open: 11.0, back: 11.6, home: 13.8 } as const;
const HOME = [DOOR.at[0], 2.15, 3.0] as const, DEEP = -7.5;

export function ClosingStation({ state: s, dispatch, live }: { state: LockState; dispatch: (a: LockAction) => void; live: boolean }) {
  const bits = bitsOfByte(s.byte.pattern);
  const totals = groupsOf(bits).map((g) => weigh(publicOf(s.choice), g));
  const t = useRef(0), door = useRef<number | null>(1), tray = useRef<THREE.Group>(null);
  const [step, setStep] = useState<'out' | 'locked' | 'back'>('out');
  const shown = useRef(step);
  shown.current = step;
  useEffect(() => {
    t.current = stageBridge.motionReduced() ? 99 : 0;
    setStep(stageBridge.motionReduced() ? 'back' : 'out');
  }, [s.closing]);
  useFrame((_, raw) => {
    const before = t.current, now = (t.current += Math.min(raw, 0.05));
    const past = (at: number) => before < at && now >= at;
    if (past(AT.roll)) sfx('whoosh', { gain: 0.4, pitch: 0.7 });
    if (past(AT.held)) sfx('swell', { gain: 0.6 });
    if (past(AT.home)) sfx('arrive', { gain: 0.8 });
    const next = now < AT.inside ? 'out' : now < AT.open ? 'locked' : 'back';
    if (next !== shown.current) setStep((shown.current = next));
    // the door shuts over it, holds, and opens again
    door.current = now < AT.inside ? 1 : now < AT.held ? 1 - ramp(now, AT.inside, AT.shut) : THREE.MathUtils.clamp((now - AT.held) / (AT.open - AT.held), 0, 1);
    const away = ramp(now, AT.roll, AT.inside) - ramp(now, AT.back, AT.home);
    const g = tray.current!;
    g.position.set(HOME[0], HOME[1] + 1.15 * Math.sin(Math.min(1, away * 1.6) * Math.PI * 0.5), HOME[2] + (DEEP - HOME[2]) * away);
    g.visible = door.current > 0.35;
  }, -1);
  const gold = step === 'back';
  return (
    <group>
      <VaultDoor open clock={door} tag={step === 'locked' ? totals.join('   ') : null} onPress={live ? () => dispatch({ type: 'close' }) : undefined} />
      <group ref={tray} position={[...HOME]}><Byte bits={bits} gold={gold} /></group>
      <Plinth lit={gold} text={gold ? '还是原来那八位' : step === 'locked' ? '用你配的砝码锁上了' : s.byte.own ? '第一关的字节' : '示例字节'} />
    </group>
  );
}

const rail = [-2.55, 2.55];
/** Eight enamel plates in one brass frame: the same 0 and 1 as in the first lesson. */
function Byte({ bits, gold }: { bits: readonly number[]; gold: boolean }) {
  return (
    <group>
      <Block mat="walnut" tint="#a98a6c" size={[5.7, 0.2, 0.9]} position={[0, -0.66, 0]} bevel={0.06} />
      <Block mat="brass" size={[5.5, 0.1, 0.24]} position={[0, -0.52, 0]} bevel={0.03} />
      <Block mat="brass" size={[5.5, 0.1, 0.24]} position={[0, 0.5, 0]} bevel={0.03} />
      {rail.map((x) => <Block key={x} mat="brass" size={[0.14, 1.12, 0.24]} position={[x * 1.05, 0, 0]} bevel={0.03} />)}
      {bits.map((b, i) => (
        <group key={i} position={[(i - 3.5) * 0.63 + (i > 3 ? 0.08 : -0.08), -0.01, 0]}>
          <Block mat={gold && b ? 'brass' : 'enamel'} tint={b ? (gold ? '#ffcf74' : '#d99a2b') : '#1b232b'} size={[0.58, 0.88, 0.1]} bevel={0.04} />
          <Engraving text={String(b)} height={0.76} weight={700} glow={gold && b === 1} color={b ? (gold ? '#fff3cf' : '#2a1703') : '#93a5b5'} position={[0, 0, 0.056]} />
        </group>
      ))}
    </group>
  );
}
/** Where the tray stands: a stone block in front of the door, with the last words on it. */
function Plinth({ text, lit }: { text: string; lit: boolean }) {
  const mat = useMemo(() => material('granite'), []);
  return (
    <group position={[HOME[0], 0, HOME[2]]}>
      <mesh position={[0, 0.66, 0]} material={mat} castShadow receiveShadow><boxGeometry args={[6.1, 1.34, 1.5]} /></mesh>
      <Block mat="walnut" tint="#7a5f49" size={[6.24, 0.1, 1.64]} position={[0, 1.36, 0]} bevel={0.04} />
      <Block mat="brass" size={[4.9, 0.8, 0.06]} position={[0, 0.66, 0.77]} bevel={0.03} />
      <Block mat="enamel" tint="#15110c" size={[4.74, 0.66, 0.06]} position={[0, 0.66, 0.79]} bevel={0.02} cast={false} />
      <Engraving glow text={text} height={0.48} weight={700} color={lit ? '#ffd27a' : '#8d7446'} position={[0, 0.66, 0.83]} />
    </group>
  );
}
