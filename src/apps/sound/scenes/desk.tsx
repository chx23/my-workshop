import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import { useHot, useSpring } from '../../../platform/three/kit/controls.tsx';
import { Block } from '../../../platform/three/kit/displays.tsx';
import type { V3 } from '../../../platform/three/primitives.tsx';
import { useBenchDrag } from '../../../platform/three/useBenchDrag.ts';

/** How far the console leans towards the person sitting at it. */
export const LEAN = 0.2;
/** Letters on the console stand up a little more, so they face the eye. */
export const UP = -Math.PI / 2 + 0.36;

/** A lit window or a printed strip lying on the console. */
export function Plate({ text, position, width, height = 0.36, lit = false, color }: { text: string; position: V3; width: number; height?: number; lit?: boolean; color?: string }) {
  return (
    <group position={[...position]} rotation={[UP, 0, 0]}>
      <Block mat={lit ? 'rubber' : 'paper'} tint={lit ? '#0b0806' : '#d9ccb0'} size={[width, height + 0.12, 0.06]} bevel={0.04} />
      <Engraving glow={lit} text={text} height={height} weight={700} color={color ?? (lit ? '#ffc466' : '#23170d')} position={[0, 0, 0.04]} />
    </group>
  );
}

/** A long-throw fader. Away from you is more. A press on the slot brings the cap there. */
export function Fader({ position, length, value, steps, color = '#d8442e', disabled = false, onChange, children }: {
  position: V3;
  length: number;
  /** 0…1 from the near end. */
  value: number;
  steps: number;
  color?: string;
  disabled?: boolean;
  onChange: (value: number) => void;
  children?: ReactNode;
}) {
  const root = useRef<THREE.Group>(null), cap = useRef<THREE.Group>(null);
  const [held, setHeld] = useState(false);
  const { hot, handlers } = useHot(!disabled, 'ns-resize');
  const start = useBenchDrag(!disabled);
  const z = useSpring((0.5 - value) * length, held ? 760 : 210, held ? 48 : 23);
  useFrame(() => {
    cap.current!.position.z = z.current;
  });
  const down = (e: ThreeEvent<PointerEvent>) => {
    const g = root.current!;
    // the hand moves at the height of the cap, and is measured there from the first touch on
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0).transformDirection(g.matrixWorld), g.localToWorld(new THREE.Vector3(0, 0.25, 0)));
    const at = g.worldToLocal(e.ray.intersectPlane(plane, new THREE.Vector3()) ?? e.point.clone()).z;
    const grip = Math.abs(at - z.current) < 0.38 ? at - z.current : 0;
    let sent = value;
    const send = (pz: number) => {
      const next = Math.round(THREE.MathUtils.clamp(0.5 - (pz - grip) / length, 0, 1) * (steps - 1)) / (steps - 1);
      if (Math.abs(next - sent) < 1e-6) return;
      sent = next;
      sfx('tick', { gain: 0.6 });
      onChange(next);
    };
    setHeld(true);
    if (!grip) send(at);
    start(e, { plane, move: (p) => send(g.worldToLocal(p.clone()).z), finish: () => setHeld(false) });
  };
  return (
    <group ref={root} position={[...position]}>
      <Block mat="aluminium" tint="#8f949a" size={[0.62, 0.04, length + 0.7]} position={[0, 0.02, 0]} bevel={0.02} cast={false} />
      <Block mat="rubber" tint="#050505" size={[0.12, 0.03, length + 0.3]} position={[0, 0.035, 0]} bevel={0.01} cast={false} />
      {Array.from({ length: steps }, (_, i) => (
        <mesh key={i} position={[0, 0.046, (0.5 - i / (steps - 1)) * length]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[i % 2 ? 0.34 : 0.5, 0.025]} />
          <meshBasicMaterial color={i <= Math.round(value * (steps - 1)) ? '#e8b45c' : '#3b3f44'} toneMapped={false} />
        </mesh>
      ))}
      <mesh visible={false} position={[0, 0.2, 0]} {...handlers} onPointerDown={disabled ? undefined : down}>
        <boxGeometry args={[1.1, 0.45, length + 1.0]} />
      </mesh>
      <group ref={cap}>
        <Block mat="plastic" tint={disabled ? '#5b5f66' : '#e9e2d2'} size={[0.56, 0.2, 0.5]} position={[0, 0.17, 0]} bevel={0.07} />
        <Block mat="plastic" tint={disabled ? '#4a4e55' : '#d6cdb9'} size={[0.5, 0.16, 0.12]} position={[0, 0.27, 0.13]} bevel={0.05} />
        <Block mat="plastic" tint={disabled ? '#4a4e55' : '#d6cdb9'} size={[0.5, 0.16, 0.12]} position={[0, 0.27, -0.13]} bevel={0.05} />
        <mesh position={[0, 0.275, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.5, 0.05]} />
          <meshBasicMaterial color={disabled ? '#777b81' : hot || held ? '#ff7a55' : color} toneMapped={false} />
        </mesh>
        {children}
      </group>
    </group>
  );
}

/** A square key that lights up, as on a tape machine. The label is on the key. */
export function Key({ position, text, width = 1.5, depth = 0.62, on = false, color = '#ffc466', disabled = false, onPress }: { position: V3; text: string; width?: number; depth?: number; on?: boolean; color?: string; disabled?: boolean; onPress: () => void }) {
  const [down, setDown] = useState(false);
  const { hot, handlers } = useHot(!disabled);
  const cap = useRef<THREE.Group>(null);
  const travel = useSpring(down || on ? 1 : 0, 800, 40);
  useFrame(() => {
    cap.current!.position.y = 0.17 - 0.09 * travel.current;
  });
  return (
    <group position={[...position]}>
      <Block mat="blackSteel" size={[width + 0.14, 0.08, depth + 0.14]} position={[0, 0.03, 0]} bevel={0.03} cast={false} />
      <group
        ref={cap}
        {...handlers}
        onPointerDown={(e) => {
          if (disabled || e.button !== 0) return;
          e.stopPropagation();
          setDown(true);
          window.addEventListener('pointerup', () => setDown(false), { once: true });
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (disabled || e.delta > 6) return;
          sfx('press');
          onPress();
        }}
      >
        <Block mat="plastic" tint={disabled ? '#57534b' : on ? '#e4d2ab' : hot ? '#f4ead4' : '#d8cfba'} size={[width, 0.26, depth]} bevel={0.06} />
        <mesh position={[0, 0.0, depth / 2 + 0.004]}>
          <planeGeometry args={[width * 0.78, on ? 0.09 : 0.055]} />
          <meshBasicMaterial color={on ? color : '#4a4034'} toneMapped={false} />
        </mesh>
        <Engraving text={text} height={Math.min(0.38, depth * 0.64)} weight={700} color={disabled ? '#241f18' : '#1d140b'} position={[0, 0.134, 0.02]} rotation={[-Math.PI / 2, 0, 0]} />
      </group>
    </group>
  );
}

/** The sloping top of the console at one place. Its children stand on the slope. */
export function Console({ width = 13.4, x = 1.5, children }: { width?: number; x?: number; children: ReactNode }) {
  return (
    <group position={[0, 0.36, 3.75]} rotation={[LEAN, 0, 0]}>
      <Block mat="blackSteel" tint="#33302e" size={[width, 0.22, 3.5]} position={[x, -0.11, 0]} bevel={0.05} />
      {[-1, 1].map((s) => (
        <Block key={s} mat="walnut" size={[0.28, 0.5, 3.8]} position={[x + s * (width / 2 + 0.14), -0.06, 0]} bevel={0.08} />
      ))}
      {children}
    </group>
  );
}
