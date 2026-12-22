import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { useHot } from '../../../../platform/three/kit/controls.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { useBenchDrag } from '../../../../platform/three/useBenchDrag.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { climb, hookAt } from './climb.ts';

const LIFT = 0.35;

/** A tag to hang on one of a row of upright things. Like the platform's `Carry`, whose docks lie flat on the bench. */
export function Hang({ at, xs, face, reach = 2.4, disabled = false, onDrop, onTap, onOver, children }: {
  at: V3;
  /** Where the upright things stand, left to right. */
  xs: readonly number[];
  /** z of their front. */
  face: number;
  reach?: number;
  disabled?: boolean;
  onDrop: (hook: number) => void;
  onTap: () => void;
  onOver?: (hook: number) => void;
  children: (state: { readonly hot: boolean; readonly held: boolean }) => ReactNode;
}) {
  const ref = useRef<THREE.Group>(null);
  const hand = useRef<THREE.Vector3 | null>(null);
  const camera = useThree((s) => s.camera);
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
    if (!hand.current && flat > 0.15) goal.y += Math.min(0.9, flat * 0.7);
    g.position.lerp(goal, first.current || stageBridge.motionReduced() ? 1 : 1 - Math.exp(-14 * Math.min(raw, 0.05)));
    first.current = false;
  });
  const down = (e: ThreeEvent<PointerEvent>) => {
    const frame = ref.current!.parent!;
    const from = ref.current!.position.clone();
    const eye = frame.worldToLocal(camera.getWorldPosition(new THREE.Vector3())).toArray();
    const level = frame.worldToLocal(e.point.clone()).y;
    let grip: readonly [number, number, number] | null = null;
    let over = -1;
    start(e, {
      plane: new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0), e.point),
      move(p) {
        const q = climb(eye, frame.worldToLocal(p.clone()).toArray(), level, face);
        grip ??= [q[0] - from.x, q[1] - from.y, q[2] - from.z];
        const [x, y, z] = [q[0] - grip[0], q[1] - grip[1], q[2] - grip[2]];
        if (!hand.current) {
          if (Math.hypot(x - from.x, z - from.z) < 0.18) return;
          setHeld(true);
          sfx('press', { gain: 0.5 });
        }
        hand.current = new THREE.Vector3(x, y + LIFT, Math.max(z, face + 0.3));
        const now = hookAt(q, xs, face, reach);
        if (now === over) return;
        over = now;
        onOver?.(now);
      },
      finish(commit) {
        const moved = hand.current !== null;
        hand.current = null;
        setHeld(false);
        onOver?.(-1);
        if (!commit) return;
        if (!moved) return onTap();
        sfx(over >= 0 ? 'relay' : 'tick', { gain: 0.7 });
        if (over >= 0) onDrop(over);
      },
    });
  };
  return (
    <group ref={ref} {...handlers} onPointerDown={disabled ? undefined : down}>
      {children({ hot, held })}
    </group>
  );
}
