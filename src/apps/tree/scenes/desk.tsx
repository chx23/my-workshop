import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import { Knob, PushButton, useHot, useSpring } from '../../../platform/three/kit/controls.tsx';
import { Block, GlassDisplay, type DisplayLine } from '../../../platform/three/kit/displays.tsx';
import { material } from '../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../platform/three/primitives.tsx';
import { useBenchDrag } from '../../../platform/three/useBenchDrag.ts';

const LEAN = 0.66;
const FLAT: V3 = [-Math.PI / 2, 0, 0];

/**
 * A walnut lectern beside the rack with a lit slope towards the player. `back` stands upright
 * behind the slope: a display, or the signs of the exhibits.
 */
export function Lectern({ side, width = 3.8, back, children }: { side: -1 | 1; width?: number; back?: ReactNode; children?: ReactNode }) {
  // the outer edge stays inside the picture whatever the width
  return (
    <group position={[side * (8 - ((width + 0.3) / 2) * 0.97), 0, 1.9]} rotation={[0, -side * 0.26, 0]}>
      <Block mat="walnut" tint="#96745a" size={[width * 0.62, 2.5, 1.0]} position={[0, 1.25, -0.1]} bevel={0.1} />
      <Block mat="walnut" tint="#96745a" size={[width * 0.86, 0.26, 1.7]} position={[0, 0.13, -0.1]} bevel={0.08} />
      <Block mat="brass" size={[width * 0.64, 0.05, 1.04]} position={[0, 2.2, -0.1]} bevel={0.02} cast={false} />
      <group position={[0, 2.86, 0]} rotation={[LEAN, 0, 0]}>
        <Block mat="walnut" tint="#b08c6e" size={[width + 0.3, 0.2, 2.3]} position={[0, -0.16, 0]} bevel={0.08} />
        <Block mat="felt" tint="#16244a" size={[width, 0.08, 2.0]} position={[0, -0.05, 0]} bevel={0.03} cast={false} />
        {children}
      </group>
      {back ? <group position={[0, 4.36, -1.0]}>{back}</group> : null}
    </group>
  );
}

/** Lit lettering on the slope of a lectern. */
export const Plate = ({ text, position, height = 0.34, color = '#ffe0ab' }: { text: string; position: V3; height?: number; color?: string }) => <Engraving glow text={text} height={height} weight={700} color={color} position={position} rotation={FLAT} />;

export function Dial({ x, z = 0.18, name, text, value, steps, live, radius = 0.46, onChange }: { x: number; z?: number; name: string; text: string; value: number; steps: number; live: boolean; radius?: number; onChange: (step: number) => void }) {
  return (
    <group position={[x, 0, z]}>
      <Knob position={[0, 0, 0]} radius={radius} value={value / (steps - 1)} steps={steps} disabled={!live} onChange={(v) => onChange(Math.round(v * (steps - 1)))} />
      <Plate text={name} position={[0, 0.02, -0.92]} />
      <Plate text={text} position={[0, 0.02, 0.9]} color="#ffffff" />
    </group>
  );
}
/** A push button with its name under it. */
export function Press({ x, z = 0.1, text, lit, live, color = '#f0a92e', onPress }: { x: number; z?: number; text: string; lit: boolean; live: boolean; color?: string; onPress: () => void }) {
  return (
    <group position={[x, 0, z]}>
      <PushButton position={[0, 0, 0]} radius={0.42} color={color} lit={lit} disabled={!live} onPress={onPress} />
      <Plate text={text} position={[0, 0.02, 0.86]} color="#ffffff" />
    </group>
  );
}

const THROW = 0.72, PIVOT = 0.2, REACH = 0.86;
/**
 * A knife switch. A click anywhere on it throws it over; held, the arm follows the hand by as much
 * as the hand has moved and falls to the side where it is let go.
 */
export function Switch({ on, live, onThrow }: { on: boolean; live: boolean; onThrow: () => void }) {
  const root = useRef<THREE.Group>(null), arm = useRef<THREE.Group>(null);
  const [held, setHeld] = useState<number | null>(null);
  const { hot, handlers } = useHot(live, 'grab');
  const start = useBenchDrag(live), rest = on ? THROW : -THROW;
  const tilt = useSpring(held ?? rest, 380, 27);
  useFrame(() => {
    arm.current!.rotation.z = -tilt.current;
  });
  const down = (e: ThreeEvent<PointerEvent>) => {
    const g = root.current!, plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1).transformDirection(g.matrixWorld), g.getWorldPosition(new THREE.Vector3()));
    let from: number | null = null, angle = rest, moved = false;
    start(e, {
      plane,
      move(p) {
        const q = g.worldToLocal(p.clone()), a = Math.atan2(q.x, Math.max(0.05, q.y - PIVOT));
        from ??= a;
        angle = THREE.MathUtils.clamp(rest + a - from, -0.8, 0.8);
        moved ||= Math.abs(a - from) > 0.12;
        if (moved) setHeld(angle);
      },
      finish(committed) {
        setHeld(null);
        if (!committed || (moved && angle > 0 === on)) return;
        sfx('relay');
        onThrow();
      },
    });
  };
  return (
    <group ref={root} {...handlers} onPointerDown={live ? down : undefined}>
      <Block mat="blackSteel" size={[1.0, 0.14, 0.44]} position={[0, 0.07, 0]} bevel={0.02} />
      {[-1, 1].map((s) => (
        <Block key={s} mat="brass" size={[0.28, 0.24, 0.06]} position={[0, 0.22, s * 0.14]} bevel={0.01} />
      ))}
      {/* a finger's width around the arm: thin steel is hard to hit */}
      <mesh visible={false} position={[0, 0.45, 0]}>
        <boxGeometry args={[1.7, 1.1, 0.5]} />
      </mesh>
      <group ref={arm} position={[0, PIVOT, 0]}>
        <mesh material={material('steel')} position={[0, REACH / 2, 0]} castShadow>
          <cylinderGeometry args={[0.042, 0.056, REACH, 16]} />
        </mesh>
        <mesh position={[0, REACH, 0]} castShadow>
          <sphereGeometry args={[0.13, 24, 18]} />
          <meshPhysicalMaterial color="#d9662b" roughness={0.3} clearcoat={1} emissive="#d9662b" emissiveIntensity={hot ? 0.5 : 0.08} />
        </mesh>
      </group>
    </group>
  );
}

/** A key that carries its own name and stays down while it is chosen. */
export function Key({ position, text, width = 1.5, depth = 0.52, on = false, live, onPress }: { position: V3; text: string; width?: number; depth?: number; on?: boolean; live: boolean; onPress: () => void }) {
  const [down, setDown] = useState(false);
  const { hot, handlers } = useHot(live);
  const cap = useRef<THREE.Group>(null);
  const travel = useSpring(down || on ? 1 : 0, 800, 40);
  useFrame(() => {
    cap.current!.position.y = 0.15 - 0.08 * travel.current;
  });
  return (
    <group position={[...position]}>
      <Block mat="blackSteel" size={[width + 0.12, 0.08, depth + 0.12]} position={[0, 0.02, 0]} bevel={0.03} cast={false} />
      <group
        ref={cap}
        {...handlers}
        onPointerDown={(e) => {
          if (!live || e.button !== 0) return;
          e.stopPropagation();
          setDown(true);
          window.addEventListener('pointerup', () => setDown(false), { once: true });
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (!live || e.delta > 6) return;
          sfx('press');
          onPress();
        }}
      >
        <Block mat="ceramic" tint={on ? '#ffd58a' : hot ? '#fff4dc' : '#cfc3a8'} size={[width, 0.22, depth]} bevel={0.06} />
        <Engraving glow text={text} height={0.33} weight={700} color="#2a1a08" position={[0, 0.115, 0.01]} rotation={FLAT} />
      </group>
    </group>
  );
}

/** Brass-framed signs above a lectern, one for each exhibit. Press one to walk on. */
export function Signs<T extends string>({ items, width = 3.4, onPick }: { items: readonly { readonly id: T; readonly text: string; readonly on: boolean; readonly live: boolean }[]; width?: number; onPick: (id: T) => void }) {
  return (
    <group>
      {items.map((it, i) => (
        <Lamp key={it.id} y={((items.length - 1) / 2 - i) * 0.6} width={width} {...it} onPress={() => onPick(it.id)} />
      ))}
    </group>
  );
}
function Lamp({ y, width, text, on, live, onPress }: { y: number; width: number; text: string; on: boolean; live: boolean; onPress: () => void }) {
  const { hot, handlers } = useHot(live && !on);
  return (
    <group position={[0, y, 0]} {...handlers} onClick={live && !on ? (e) => (e.stopPropagation(), e.delta < 6 && (sfx('press'), onPress())) : undefined}>
      <Block mat="brass" size={[width, 0.54, 0.16]} bevel={0.05} />
      <mesh position={[0, 0, 0.083]}>
        <planeGeometry args={[width - 0.14, 0.42]} />
        <meshBasicMaterial color={on ? '#7a4408' : hot ? '#23345f' : '#0c1530'} toneMapped={false} />
      </mesh>
      <Engraving glow text={text} height={0.38} weight={700} color={on ? '#fff3d8' : hot ? '#e4ecff' : '#a9bbe6'} position={[0, 0, 0.09]} />
    </group>
  );
}
export const Screen = ({ lines, width = 3.6, height = 1.5 }: { lines: readonly DisplayLine[]; width?: number; height?: number }) => <GlassDisplay position={[0, 0.1, 0]} width={width} height={height} lines={lines} />;
