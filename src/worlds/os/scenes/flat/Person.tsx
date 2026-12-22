import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { Halo, useHot } from '../../../../platform/three/kit/controls.tsx';
import { Label } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { useBenchDrag } from '../../../../platform/three/useBenchDrag.ts';
import type { P2 } from '../parts.tsx';
import { Doll, rest, type Look, type Pose } from './Doll.tsx';
import { spotAt, type Errand, type Spot } from './errands.ts';

const PULL = 0.9;
const TAU = Math.PI * 2;

/**
 * Someone who takes one step of a program when pushed. A push is a click, or a drag in any
 * direction; if the step is impossible the person shakes their head and says why.
 */
export function Person({ look, seed, home, face, errand, clock, mood, held, front, lefty, live, refusal, say, hint, beckon = false, tone, height = 2.5, onPush }: {
  look: Look;
  seed: number;
  /** Where to stand between errands, and the heading there. */
  home: P2;
  face: number;
  errand: Errand | null;
  clock: MutableRefObject<number>;
  mood?: Partial<Pose>;
  /** In the right hand: always, or only on the legs that carry something. */
  held?: (loaded: boolean) => ReactNode;
  front?: (loaded: boolean) => ReactNode;
  lefty?: boolean;
  live: boolean;
  /** Why this person cannot move now. null: they can. */
  refusal: string | null;
  say?: string | null;
  /** The next step, shown while the pointer rests on the person. */
  hint?: string;
  /** Nobody has moved yet: show who can be pushed. */
  beckon?: boolean;
  tone?: 'gold' | 'coral' | 'green' | 'dim';
  height?: number;
  onPush: () => void;
}) {
  const root = useRef<THREE.Group>(null);
  const pose = useRef<Pose>(rest());
  const spot = useMemo<Spot>(() => ({ x: 0, z: 0, face: null, pose: null, loaded: false }), []);
  const pull = useMemo(() => new THREE.Vector2(), []);
  const goal = useRef<{ x: number; z: number } | null>(null);
  const first = useRef(true);
  const [loaded, setLoaded] = useState(false);
  const [refused, setRefused] = useState(0);
  const shake = useRef(0);
  const { hot, handlers } = useHot(live, 'grab');
  const start = useBenchDrag(live);
  // an errand starts where the last one ended, also when a click came before the walk home was over
  const from = useRef<P2>(home);
  const running = useRef<Errand | null>(null);

  useEffect(() => {
    if (!refused) return;
    const t = window.setTimeout(() => setRefused(0), 2200);
    return () => window.clearTimeout(t);
  }, [refused]);
  useEffect(() => setRefused(0), [refusal]);

  useFrame((_, raw) => {
    const g = root.current!;
    const dt = Math.min(raw, 0.05);
    const snap = first.current || stageBridge.motionReduced();
    first.current = false;
    if (running.current !== errand) {
      running.current = errand;
      from.current = [g.position.x - pull.x, g.position.z - pull.y];
    }
    if (errand) spotAt(errand, from.current, clock.current, spot);
    else {
      spot.x = home[0];
      spot.z = home[1];
      spot.face = face;
      spot.pose = null;
      spot.loaded = false;
    }
    const held = goal.current;
    pull.x += ((held ? held.x : 0) - pull.x) * (1 - Math.exp(-16 * dt));
    pull.y += ((held ? held.z : 0) - pull.y) * (1 - Math.exp(-16 * dt));
    const [dx, dz] = [spot.x + pull.x - g.position.x, spot.z + pull.y - g.position.z];
    const far = Math.hypot(dx, dz);
    // on an errand the path sets the pace; the walk home is a brisk one
    const k = snap ? 1 : errand || held ? 1 - Math.exp(-20 * dt) : Math.min(1, (7 * dt) / Math.max(far, 0.001), 1 - Math.exp(-9 * dt) + (far > 0.7 ? 1 : 0));
    const moved = far * k;
    g.position.x += dx * k;
    g.position.z += dz * k;
    const walking = !snap && !held && moved / Math.max(dt, 1e-4) > 0.9;
    const aim = walking ? Math.atan2(dx, dz) : (spot.face ?? g.rotation.y);
    let turn = (aim - g.rotation.y) % TAU;
    if (turn > Math.PI) turn -= TAU;
    if (turn < -Math.PI) turn += TAU;
    g.rotation.y += turn * (snap ? 1 : 1 - Math.exp(-13 * dt));
    if (shake.current > 0) {
      shake.current = Math.max(0, shake.current - dt);
      g.rotation.y += Math.sin(shake.current * 34) * 0.09 * Math.min(1, shake.current * 3);
    }
    const p = pose.current;
    p.walk = walking ? 1 : 0;
    p.lean = spot.pose?.lean ?? mood?.lean ?? 0;
    p.reach = spot.pose?.reach ?? mood?.reach ?? 0;
    p.both = spot.pose?.both ?? mood?.both ?? 0;
    p.sad = spot.pose?.sad ?? mood?.sad ?? 0;
    p.eat = spot.pose?.eat ?? mood?.eat ?? 0;
    if (spot.loaded !== loaded) setLoaded(spot.loaded);
  });

  const push = () => {
    if (refusal === null) return onPush();
    sfx('error', { gain: 0.35 });
    shake.current = 0.5;
    setRefused((n) => n + 1);
  };
  const down = (e: ThreeEvent<PointerEvent>) => {
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -e.point.y);
    let grip: THREE.Vector3 | null = null;
    let far = 0;
    start(e, {
      plane,
      move(q) {
        grip ??= q.clone();
        const [x, z] = [q.x - grip.x, q.z - grip.z];
        far = Math.hypot(x, z);
        if (far < 0.12) return;
        const k = Math.min(PULL, far) / far;
        goal.current = { x: x * k, z: z * k };
      },
      finish(commit) {
        goal.current = null;
        if (commit) push();
      },
    });
  };
  const text = refused ? refusal : (say ?? (hot && refusal === null ? hint : null));
  return (
    <group ref={root} name={`person-${seed}`} {...handlers} onPointerDown={live ? down : undefined}>
      <Halo on={hot || (beckon && live && refusal === null)} radius={0.62} y={0.03} color={refusal === null ? '#f5c451' : '#ff7a68'} />
      {/* a hand's width of air around the figure: heads and arms are small */}
      <mesh visible={false} position={[0, 1, 0]}>
        <cylinderGeometry args={[0.58, 0.62, 2.1, 16]} />
      </mesh>
      <Doll look={look} pose={pose} seed={seed} held={held?.(loaded)} front={front?.(loaded)} lefty={lefty} />
      {text ? (
        <Label position={[0, height, 0]} tone={refused ? 'coral' : (tone ?? 'default')}>
          {text}
        </Label>
      ) : null}
    </group>
  );
}
