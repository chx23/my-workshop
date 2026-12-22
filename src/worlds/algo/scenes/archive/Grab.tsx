import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { useHot } from '../../../../platform/three/kit/controls.tsx';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { useBenchDrag } from '../../../../platform/three/useBenchDrag.ts';

export interface Spot {
  readonly id: string;
  /** In the frame of the thing's parent. */
  readonly at: V3;
  /** Reach in screen pixels. */
  readonly reach?: number;
}

/** The spot nearest to a point on the screen, or null if none is within reach. */
export function nearestSpot(x: number, y: number, spots: readonly { readonly id: string; readonly x: number; readonly y: number; readonly reach: number }[]): string | null {
  let best: string | null = null;
  let d0 = Infinity;
  for (const s of spots) {
    const d = Math.hypot(s.x - x, s.y - y);
    if (d <= s.reach && d < d0) [best, d0] = [s.id, d];
  }
  return best;
}

/**
 * A thing taken in the hand and put somewhere: on a pile, in a tilted ring, in a wall. It moves
 * in the plane of the picture and lands on the spot that looks nearest, whatever its depth. A
 * plain click calls `onTap`, so nothing depends on being able to drag.
 */
export function Grab({ at, rotation, scale = 1, spots, disabled = false, rate = 11, hop = 0.35, onDrop, onTap, onOver, children }: {
  at: V3;
  rotation?: V3;
  scale?: number;
  spots: readonly Spot[];
  disabled?: boolean;
  rate?: number;
  /** Rise on the way, in units per unit travelled. */
  hop?: number;
  onDrop: (spot: string | null) => void;
  onTap?: () => void;
  onOver?: (spot: string | null) => void;
  children: (state: { readonly hot: boolean; readonly held: boolean }) => ReactNode;
}) {
  const ref = useRef<THREE.Group>(null);
  const hand = useRef<THREE.Vector3 | null>(null);
  const [held, setHeld] = useState(false);
  const { hot, handlers } = useHot(!disabled, 'grab');
  const start = useBenchDrag(!disabled);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const goal = useMemo(() => new THREE.Vector3(), []);
  const first = useRef(true);
  useFrame((_, raw) => {
    const g = ref.current!;
    const k = first.current || stageBridge.motionReduced() ? 1 : 1 - Math.exp(-(hand.current ? 26 : rate) * Math.min(raw, 0.05));
    first.current = false;
    goal.set(at[0], at[1] + (hot && !held ? 0.07 : 0), at[2]);
    if (hand.current) goal.copy(hand.current);
    else goal.y += Math.min(2.2, Math.hypot(goal.x - g.position.x, goal.z - g.position.z) * hop);
    g.position.lerp(goal, k);
    if (rotation) {
      g.rotation.x += (rotation[0] - g.rotation.x) * k;
      g.rotation.y += (rotation[1] - g.rotation.y) * k;
      g.rotation.z += (rotation[2] - g.rotation.z) * k;
    }
    g.scale.setScalar(g.scale.x + (scale - g.scale.x) * k);
  });
  const down = (e: ThreeEvent<PointerEvent>) => {
    const frame = ref.current!.parent!;
    const from = ref.current!.position.clone();
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()).negate(), e.point);
    const v = new THREE.Vector3();
    const screen = (p: THREE.Vector3) => {
      frame.localToWorld(v.copy(p)).project(camera);
      return [((v.x + 1) / 2) * size.width, ((1 - v.y) / 2) * size.height] as const;
    };
    const marks = spots.map((s) => {
      const [x, y] = screen(new THREE.Vector3(...s.at));
      return { id: s.id, x, y, reach: s.reach ?? 70 };
    });
    const [x0, y0] = screen(from);
    let grip: THREE.Vector3 | null = null;
    let far = false;
    let over: string | null = null;
    start(e, {
      plane,
      move(p) {
        const q = frame.worldToLocal(p.clone());
        grip ??= q.clone().sub(from);
        q.sub(grip);
        const [x, y] = screen(q);
        if (!far && Math.hypot(x - x0, y - y0) < 8) return;
        if (!far) {
          far = true;
          setHeld(true);
          sfx('press', { gain: 0.5 });
        }
        hand.current = q;
        const now = nearestSpot(x, y, marks);
        if (now === over) return;
        over = now;
        if (now) sfx('tick', { gain: 0.5 });
        onOver?.(now);
      },
      finish(commit) {
        hand.current = null;
        setHeld(false);
        onOver?.(null);
        if (!commit) return;
        if (!far) return onTap?.();
        onDrop(over);
      },
    });
  };
  return (
    <group ref={ref} {...handlers} onPointerDown={disabled ? undefined : down}>
      {children({ hot, held })}
    </group>
  );
}
