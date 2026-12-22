import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { sfx } from '../../audio/sfx.ts';
import type { V3 } from '../primitives.tsx';
import { stageBridge } from '../stageBridge.ts';
import { useBenchDrag } from '../useBenchDrag.ts';
import { material } from './materials.ts';

/**
 * Hand controls with one feel: they light up when the pointer finds them, follow the hand while it
 * holds them, click at their stops and settle on a damped spring. Each scene also offers the same
 * action from the keyboard-reachable strip below it.
 */

/** A damped spring towards `target`; read `.current` inside useFrame. */
export function useSpring(target: number, stiffness = 260, damping = 24): { readonly current: number } {
  const s = useRef(target);
  const v = useRef(0);
  const goal = useRef(target);
  goal.current = target;
  useFrame((_, raw) => {
    if (stageBridge.motionReduced()) {
      s.current = goal.current;
      v.current = 0;
      return;
    }
    // two sub-steps keep stiff springs stable on a slow frame
    const dt = Math.min(raw, 1 / 30) / 2;
    for (let i = 0; i < 2; i += 1) {
      v.current += ((goal.current - s.current) * stiffness - v.current * damping) * dt;
      s.current += v.current * dt;
    }
    if (Math.abs(goal.current - s.current) < 1e-4 && Math.abs(v.current) < 1e-3) {
      s.current = goal.current;
      v.current = 0;
    }
  });
  return s;
}

/** Hover state plus the right cursor. The cursor is always handed back, also on unmount. */
export function useHot(active: boolean, cursor = 'pointer') {
  const [hot, setHot] = useState(false);
  const mine = useRef(false);
  const release = useCallback(() => {
    if (mine.current) document.body.style.cursor = '';
    mine.current = false;
  }, []);
  useEffect(() => release, [release]);
  useEffect(() => {
    if (!active) {
      setHot(false);
      release();
    }
  }, [active, release]);
  const handlers = useMemo(
    () =>
      active
        ? {
            onPointerOver: (e: ThreeEvent<PointerEvent>) => {
              e.stopPropagation();
              setHot(true);
              mine.current = true;
              document.body.style.cursor = cursor;
              sfx('hover');
            },
            onPointerOut: () => {
              setHot(false);
              release();
            },
          }
        : {},
    [active, cursor, release]
  );
  return { hot: hot && active, handlers };
}

/** A soft ring that says "this can be held". Drawn only while the pointer is on the control. */
export function Halo({ on, radius, y = 0.01, color = '#f5c451' }: { on: boolean; radius: number; y?: number; color?: string }) {
  const ref = useRef<THREE.Mesh>(null);
  const k = useSpring(on ? 1 : 0, 200, 26);
  useFrame(() => {
    const m = ref.current!;
    m.visible = k.current > 0.01;
    m.scale.setScalar(0.94 + 0.06 * k.current);
    (m.material as THREE.MeshBasicMaterial).opacity = 0.85 * k.current;
  });
  return (
    <mesh ref={ref} position={[0, y, 0]} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
      <ringGeometry args={[radius, radius + 0.035, 56]} />
      <meshBasicMaterial color={color} transparent opacity={0} depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

/** A heavy push button. `lit` keeps its lens on; a press travels, clicks and springs back. */
export function PushButton({
  position,
  rotation,
  radius = 0.42,
  color = '#f5c451',
  lit = false,
  disabled = false,
  onPress,
  children,
}: {
  position: V3;
  rotation?: V3;
  radius?: number;
  color?: string;
  lit?: boolean;
  disabled?: boolean;
  onPress: () => void;
  children?: ReactNode;
}) {
  const [down, setDown] = useState(false);
  const { hot, handlers } = useHot(!disabled);
  const cap = useRef<THREE.Group>(null);
  const travel = useSpring(down ? 1 : 0, 900, 42);
  useFrame(() => {
    cap.current!.position.y = radius * (0.5 - 0.22 * travel.current);
  });
  useEffect(() => {
    if (!down) return;
    const up = () => setDown(false);
    window.addEventListener('pointerup', up);
    return () => window.removeEventListener('pointerup', up);
  }, [down]);
  const glow = disabled ? 0.02 : lit ? 1.1 : hot ? 0.75 : 0.32;
  return (
    <group position={[...position]} rotation={rotation ? [...rotation] : undefined}>
      <mesh material={material('blackSteel')} position={[0, radius * 0.16, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[radius * 1.36, radius * 1.46, radius * 0.32, 40]} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]} material={material('brass')} position={[0, radius * 0.34, 0]} castShadow>
        <torusGeometry args={[radius * 1.1, radius * 0.1, 12, 48]} />
      </mesh>
      <group
        ref={cap}
        {...handlers}
        onPointerDown={(e) => {
          if (disabled || e.button !== 0) return;
          e.stopPropagation();
          setDown(true);
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (disabled || e.delta > 6) return;
          sfx('relay');
          onPress();
        }}
      >
        <mesh castShadow>
          <cylinderGeometry args={[radius * 0.94, radius, radius * 0.5, 40]} />
          <meshPhysicalMaterial color={disabled ? '#4b515c' : color} emissive={color} emissiveIntensity={glow} roughness={0.32} clearcoat={1} />
        </mesh>
      </group>
      {children}
    </group>
  );
}
const A0 = -Math.PI * 0.75;
const A1 = Math.PI * 0.75;

/**
 * A rotary control standing on a horizontal panel. Turning follows the hand around the axis;
 * `steps` gives it click stops. The pointer always shows the value that will be used.
 */
export function Knob({
  position,
  rotation,
  value,
  steps,
  radius = 0.5,
  reach = radius * 1.7,
  sweep = [A0, A1],
  disabled = false,
  onChange,
  children,
}: {
  position: V3;
  rotation?: V3;
  /** 0…1 */
  value: number;
  steps?: number;
  radius?: number;
  /** How far from the axis a press still counts. Cover the lettering round the dial with it. */
  reach?: number;
  sweep?: readonly [number, number];
  disabled?: boolean;
  onChange: (value: number) => void;
  children?: ReactNode;
}) {
  const root = useRef<THREE.Group>(null);
  const dial = useRef<THREE.Group>(null);
  const { hot, handlers } = useHot(!disabled, 'grab');
  const start = useBenchDrag(!disabled);
  const [lo, hi] = sweep;
  const angle = useSpring(lo + (hi - lo) * value, 420, 32);
  useFrame(() => {
    dial.current!.rotation.y = -angle.current;
  });
  const down = (e: ThreeEvent<PointerEvent>) => {
    const g = root.current!;
    const normal = new THREE.Vector3(0, 1, 0).transformDirection(g.matrixWorld);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, g.getWorldPosition(new THREE.Vector3()));
    let last: number | null = null;
    let raw = value;
    let sent = value;
    let turned = 0;
    const from = g.worldToLocal(e.point.clone());
    start(e, {
      plane,
      move(p) {
        const q = g.worldToLocal(p.clone());
        const a = Math.atan2(q.x, -q.z);
        if (last !== null) {
          let d = a - last;
          if (d > Math.PI) d -= 2 * Math.PI;
          if (d < -Math.PI) d += 2 * Math.PI;
          turned += Math.abs(d);
          raw = THREE.MathUtils.clamp(raw + d / (hi - lo), 0, 1);
          const next = steps ? Math.round(raw * (steps - 1)) / (steps - 1) : raw;
          if (Math.abs(next - sent) > (steps ? 1e-6 : 0.004)) {
            sent = next;
            if (steps) sfx('tick', { gain: 0.6 });
            onChange(next);
          }
        }
        last = a;
      },
      finish(commit) {
        // a plain click beside the dial turns it to the stop that was clicked
        if (!commit || !steps || turned > 0.08 || Math.hypot(from.x, from.z) < radius) return;
        const at = (Math.atan2(from.x, -from.z) - lo) / (hi - lo);
        const next = Math.round(THREE.MathUtils.clamp(at, 0, 1) * (steps - 1)) / (steps - 1);
        if (at < -0.1 || at > 1.1 || Math.abs(next - value) < 1e-6) return;
        sfx('tick', { gain: 0.6 });
        onChange(next);
      },
    });
  };
  return (
    <group ref={root} position={[...position]} rotation={rotation ? [...rotation] : undefined}>
      <mesh material={material('blackSteel')} position={[0, 0.03, 0]} receiveShadow>
        <cylinderGeometry args={[radius * 1.5, radius * 1.56, 0.06, 56]} />
      </mesh>
      <Halo on={hot} radius={radius * 1.32} y={0.07} />
      <mesh visible={false} position={[0, 0.05, 0]} {...handlers} onPointerDown={disabled ? undefined : down}>
        <cylinderGeometry args={[reach, reach, 0.1, 24]} />
      </mesh>
      {steps
        ? Array.from({ length: steps }, (_, i) => {
            const a = lo + ((hi - lo) * i) / (steps - 1);
            return (
              <mesh key={i} position={[Math.sin(a) * radius * 1.27, 0.065, -Math.cos(a) * radius * 1.27]} rotation={[0, -a, 0]} material={material('brass')}>
                <boxGeometry args={[0.035, 0.02, radius * 0.2]} />
              </mesh>
            );
          })
        : null}
      <group ref={dial} {...handlers} onPointerDown={down}>
        <mesh material={material('steel')} position={[0, radius * 0.28, 0]} castShadow>
          <cylinderGeometry args={[radius * 0.86, radius * 0.98, radius * 0.5, 28]} />
        </mesh>
        <mesh material={material('brass')} position={[0, radius * 0.56, 0]}>
          <cylinderGeometry args={[radius * 0.72, radius * 0.8, radius * 0.08, 48]} />
        </mesh>
        <mesh position={[0, radius * 0.61, -radius * 0.4]}>
          <boxGeometry args={[radius * 0.1, 0.02, radius * 0.56]} />
          <meshBasicMaterial color={hot ? '#ffe7ae' : '#f5c451'} toneMapped={false} />
        </mesh>
      </group>
      {children}
    </group>
  );
}

/** A two-position throw lever. Drag it or click it across. */
export function ThrowLever({
  position,
  rotation,
  on,
  length = 1.1,
  color = '#d9662b',
  disabled = false,
  onThrow,
  children,
}: {
  position: V3;
  rotation?: V3;
  /** null: not thrown yet, the arm stands upright. */
  on: boolean | null;
  length?: number;
  color?: string;
  disabled?: boolean;
  onThrow: (on: boolean) => void;
  children?: ReactNode;
}) {
  const root = useRef<THREE.Group>(null);
  const arm = useRef<THREE.Group>(null);
  const [held, setHeld] = useState<number | null>(null);
  const { hot, handlers } = useHot(!disabled, 'grab');
  const start = useBenchDrag(!disabled);
  const tilt = useSpring(held ?? (on === null ? 0 : on ? 0.72 : -0.72), 380, 27);
  useFrame(() => {
    arm.current!.rotation.z = -tilt.current;
  });
  const down = (e: ThreeEvent<PointerEvent>, plate: boolean) => {
    const g = root.current!;
    const normal = new THREE.Vector3(0, 0, 1).transformDirection(g.matrixWorld);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, g.getWorldPosition(new THREE.Vector3()));
    const rest = on === null ? 0 : on ? 0.72 : -0.72;
    let angle = rest;
    let moved = false;
    const side = g.worldToLocal(e.point.clone()).x;
    const angleAt = (p: THREE.Vector3) => {
      const q = g.worldToLocal(p.clone());
      return Math.atan2(q.x, Math.max(0.05, q.y));
    };
    // the hand seldom lands on the axis of the arm: what counts is how far it has turned since then
    const pressed = e.ray.intersectPlane(plane, new THREE.Vector3());
    const from = pressed ? angleAt(pressed) : rest;
    start(e, {
      plane,
      move(p) {
        const now = angleAt(p);
        if (Math.abs(now - from) > 0.12) moved = true;
        if (moved) setHeld((angle = THREE.MathUtils.clamp(rest + now - from, -0.8, 0.8)));
      },
      finish() {
        setHeld(null);
        // a plain click on the arm throws it across; on the plate or its lettering, to that side
        const next = moved ? angle > 0 : on === null || plate ? side > 0 : !on;
        if (next !== on) {
          sfx('relay');
          onThrow(next);
        }
      },
    });
  };
  return (
    <group ref={root} position={[...position]} rotation={rotation ? [...rotation] : undefined}>
      <mesh material={material('blackSteel')} position={[0, 0.07, 0]} castShadow receiveShadow>
        <boxGeometry args={[length * 0.95, 0.14, length * 0.42]} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} material={material('brass')} position={[0, 0.22, s * length * 0.13]} castShadow>
          <boxGeometry args={[length * 0.26, 0.24, 0.06]} />
        </mesh>
      ))}
      {/* a finger's width around the plate and the arm: thin steel is hard to hit */}
      <mesh visible={false} position={[0, 0.12, length * 0.24]} {...handlers} onPointerDown={disabled ? undefined : (e) => down(e, true)}>
        <boxGeometry args={[length * 2.1, 0.26, length * 1.1]} />
      </mesh>
      <group ref={arm} position={[0, 0.22, 0]} {...handlers} onPointerDown={disabled ? undefined : (e) => down(e, false)}>
        <mesh visible={false} position={[0, length * 0.55, 0]}>
          <boxGeometry args={[length * 0.42, length * 1.1, length * 0.34]} />
        </mesh>
        <mesh material={material('steel')} position={[0, length * 0.42, 0]} castShadow>
          <cylinderGeometry args={[0.045, 0.06, length * 0.84, 16]} />
        </mesh>
        <mesh position={[0, length * 0.9, 0]} castShadow>
          <sphereGeometry args={[length * 0.13, 24, 18]} />
          <meshPhysicalMaterial color={color} roughness={0.3} clearcoat={1} emissive={color} emissiveIntensity={hot ? 0.5 : 0.08} />
        </mesh>
      </group>
      {children}
    </group>
  );
}
