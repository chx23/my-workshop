import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { sfx } from '../../audio/sfx.ts';
import type { V3 } from '../primitives.tsx';
import { stageBridge } from '../stageBridge.ts';
import { useBenchDrag } from '../useBenchDrag.ts';
import { useHot, useSpring } from './controls.tsx';
import { Block } from './displays.tsx';
import { material } from './materials.ts';

/** Controls that travel: a slider on a rail, a crank, and things carried from place to place. */

/** A brass slide on a rail along x. `steps` gives it click stops; a press on the rail brings it there. */
export function Slider({ position, rotation, length, value, steps, disabled = false, onChange, children }: {
  position: V3;
  rotation?: V3;
  length: number;
  /** 0…1 from the left end. */
  value: number;
  steps?: number;
  disabled?: boolean;
  onChange: (value: number) => void;
  /** Rides on the slide: a flag, a tag, a pointer. */
  children?: ReactNode;
}) {
  const root = useRef<THREE.Group>(null);
  const slide = useRef<THREE.Group>(null);
  const [held, setHeld] = useState(false);
  const { hot, handlers } = useHot(!disabled, 'ew-resize');
  const start = useBenchDrag(!disabled);
  const x = useSpring((value - 0.5) * length, held ? 700 : 190, held ? 46 : 22);
  useFrame(() => {
    slide.current!.position.x = x.current;
  });
  const down = (e: ThreeEvent<PointerEvent>) => {
    const g = root.current!;
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0).transformDirection(g.matrixWorld), g.getWorldPosition(new THREE.Vector3()));
    const at = g.worldToLocal(e.point.clone()).x;
    // taken by the slide it keeps its grip; pressed on the rail it jumps to the finger
    const grip = Math.abs(at - x.current) < 0.35 ? at - x.current : 0;
    let sent = value;
    const send = (px: number) => {
      const raw = THREE.MathUtils.clamp((px - grip) / length + 0.5, 0, 1);
      const next = steps ? Math.round(raw * (steps - 1)) / (steps - 1) : raw;
      if (Math.abs(next - sent) < (steps ? 1e-6 : 0.002)) return;
      sent = next;
      if (steps) sfx('tick', { gain: 0.6 });
      onChange(next);
    };
    setHeld(true);
    if (!grip) send(at);
    start(e, { plane, move: (p) => send(g.worldToLocal(p.clone()).x), finish: () => setHeld(false) });
  };
  return (
    <group ref={root} position={[...position]} rotation={rotation ? [...rotation] : undefined}>
      <Block mat="blackSteel" size={[length + 0.5, 0.08, 0.3]} position={[0, 0.04, 0]} bevel={0.03} />
      <mesh rotation={[0, 0, Math.PI / 2]} position={[0, 0.13, 0]} material={material('steel')} castShadow>
        <cylinderGeometry args={[0.04, 0.04, length + 0.3, 16]} />
      </mesh>
      {steps && steps <= 24
        ? Array.from({ length: steps }, (_, i) => (
            <mesh key={i} position={[(i / (steps - 1) - 0.5) * length, 0.085, 0.11]} material={material('brass')}>
              <boxGeometry args={[0.03, 0.012, 0.08]} />
            </mesh>
          ))
        : null}
      <mesh visible={false} position={[0, 0.2, 0]} {...handlers} onPointerDown={disabled ? undefined : down}>
        <boxGeometry args={[length + 0.9, 0.42, 0.8]} />
      </mesh>
      <group ref={slide}>
        <Block mat="brass" tint={hot || held ? '#f0c983' : undefined} size={[0.34, 0.26, 0.42]} position={[0, 0.17, 0]} bevel={0.05} />
        <mesh position={[0, 0.305, 0]}>
          <boxGeometry args={[0.03, 0.01, 0.38]} />
          <meshBasicMaterial color={hot || held ? '#fff0c8' : '#5a4420'} toneMapped={false} />
        </mesh>
        {children}
      </group>
    </group>
  );
}

/** A crank on a vertical shaft. `onTurn` gets the angle turned since the last call, clockwise positive. */
export function Crank({ position, rotation, radius = 0.7, angle, disabled = false, onTurn, onRelease, children }: {
  position: V3;
  rotation?: V3;
  radius?: number;
  /** Where the arm stands, in radians. The caller keeps it, so a machine can also turn the crank. */
  angle: number;
  disabled?: boolean;
  onTurn: (delta: number) => void;
  onRelease?: () => void;
  children?: ReactNode;
}) {
  const root = useRef<THREE.Group>(null);
  const arm = useRef<THREE.Group>(null);
  const { hot, handlers } = useHot(!disabled, 'grab');
  const start = useBenchDrag(!disabled);
  const a = useSpring(angle, 520, 40);
  useFrame(() => {
    arm.current!.rotation.y = -a.current;
  });
  const down = (e: ThreeEvent<PointerEvent>) => {
    const g = root.current!;
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0).transformDirection(g.matrixWorld), g.getWorldPosition(new THREE.Vector3()));
    let last: number | null = null;
    let since = 0;
    start(e, {
      plane,
      move(p) {
        const q = g.worldToLocal(p.clone());
        const now = Math.atan2(q.x, -q.z);
        if (last !== null) {
          let d = now - last;
          if (d > Math.PI) d -= 2 * Math.PI;
          if (d < -Math.PI) d += 2 * Math.PI;
          since += Math.abs(d);
          if (since > Math.PI / 6) {
            since = 0;
            sfx('tick', { gain: 0.35, pitch: 0.8 });
          }
          onTurn(d);
        }
        last = now;
      },
      finish: () => onRelease?.(),
    });
  };
  return (
    <group ref={root} position={[...position]} rotation={rotation ? [...rotation] : undefined}>
      <mesh material={material('blackSteel')} position={[0, 0.1, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[radius * 0.42, radius * 0.5, 0.2, 40]} />
      </mesh>
      <mesh visible={false} position={[0, 0.3, 0]} {...handlers} onPointerDown={disabled ? undefined : down}>
        <cylinderGeometry args={[radius * 1.3, radius * 1.3, 0.5, 24]} />
      </mesh>
      <group ref={arm} position={[0, 0.26, 0]}>
        <Block mat="steel" size={[0.16, 0.1, radius + 0.2]} position={[0, 0, -radius / 2]} bevel={0.04} />
        <mesh material={material('brass')} castShadow>
          <cylinderGeometry args={[0.14, 0.14, 0.18, 28]} />
        </mesh>
        <mesh position={[0, 0.24, -radius]} castShadow>
          <cylinderGeometry args={[0.11, 0.13, 0.42, 28]} />
          <meshPhysicalMaterial color="#c9552a" emissive="#c9552a" emissiveIntensity={hot ? 0.5 : 0.06} roughness={0.35} clearcoat={1} />
        </mesh>
      </group>
      {children}
    </group>
  );
}

export interface Dock {
  readonly id: string;
  /** In the frame of the carried thing's parent. */
  readonly at: V3;
  readonly radius?: number;
}

/**
 * Something you can pick up. It follows the hand at `lift` above the bench, lands in the nearest
 * dock that is in reach, and glides home otherwise. A plain click calls `onTap`: every carry must
 * also work that way, for trackpads and short arms.
 */
export function Carry({ at, docks, lift = 0.7, disabled = false, onDrop, onTap, onOver, children }: {
  /** Where it stands now. Change it after a drop; the thing glides there. */
  at: V3;
  docks: readonly Dock[];
  lift?: number;
  disabled?: boolean;
  /** `null`: let go outside every dock. */
  onDrop: (dock: string | null) => void;
  onTap?: () => void;
  /** The dock under the hand, for highlighting. */
  onOver?: (dock: string | null) => void;
  children: ReactNode | ((state: { readonly hot: boolean; readonly held: boolean }) => ReactNode);
}) {
  const ref = useRef<THREE.Group>(null);
  const hand = useRef<THREE.Vector3 | null>(null);
  const [held, setHeld] = useState(false);
  const { hot, handlers } = useHot(!disabled, 'grab');
  const start = useBenchDrag(!disabled);
  const goal = useMemo(() => new THREE.Vector3(), []);
  const first = useRef(true);
  useFrame((_, raw) => {
    const g = ref.current!;
    goal.set(at[0], at[1] + (hot && !held ? 0.06 : 0), at[2]);
    if (hand.current) goal.copy(hand.current);
    const flat = Math.hypot(goal.x - g.position.x, goal.z - g.position.z);
    // glide over the bench, not through what stands on it
    if (!hand.current && flat > 0.15) goal.y += Math.min(0.9, flat * 0.7);
    const k = first.current || stageBridge.motionReduced() ? 1 : 1 - Math.exp(-14 * Math.min(raw, 0.05));
    first.current = false;
    g.position.lerp(goal, k);
  });
  const down = (e: ThreeEvent<PointerEvent>) => {
    const frame = ref.current!.parent!;
    const from = ref.current!.position.clone();
    const level = from.y + lift;
    const up = new THREE.Vector3(0, 1, 0).transformDirection(frame.matrixWorld);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(up, e.point);
    let grip: THREE.Vector3 | null = null;
    let far = false;
    let over: string | null = null;
    const near = (p: THREE.Vector3) => {
      let best: string | null = null;
      let d0 = Infinity;
      for (const d of docks) {
        const d1 = Math.hypot(p.x - d.at[0], p.z - d.at[2]);
        if (d1 < (d.radius ?? 0.9) && d1 < d0) [best, d0] = [d.id, d1];
      }
      return best;
    };
    start(e, {
      plane,
      move(p) {
        const q = frame.worldToLocal(p.clone());
        grip ??= q.clone().sub(from);
        q.sub(grip);
        if (!far && Math.hypot(q.x - from.x, q.z - from.z) < 0.18) return;
        if (!far) {
          far = true;
          setHeld(true);
          sfx('press', { gain: 0.5 });
        }
        hand.current = q.setY(level);
        const now = near(q);
        if (now !== over) {
          over = now;
          onOver?.(now);
        }
      },
      finish(commit) {
        const p = hand.current;
        hand.current = null;
        setHeld(false);
        onOver?.(null);
        if (!commit) return;
        if (!far) return onTap?.();
        const dock = p ? near(p) : null;
        sfx(dock ? 'relay' : 'tick', { gain: 0.7 });
        onDrop(dock);
      },
    });
  };
  return (
    <group ref={ref} {...handlers} onPointerDown={disabled ? undefined : down}>
      {typeof children === 'function' ? children({ hot, held }) : children}
    </group>
  );
}
