import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import { Forged, type Forge } from '../../../platform/exhibits/forge.tsx';
import { CANVAS_UI, drawWithFonts } from '../../../platform/three/canvasText.ts';
import { Engraving } from '../../../platform/three/kit/Engraving.tsx';
import { useHot, useSpring } from '../../../platform/three/kit/controls.tsx';
import { Block, blockGeometry, GlassDisplay, type DisplayLine } from '../../../platform/three/kit/displays.tsx';
import { material, type MaterialName } from '../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { useBenchDrag } from '../../../platform/three/useBenchDrag.ts';

/** Small things that both rooms use: weights and what carries them, flip plates, keys, number wheels. */

export type Spot = readonly [x: number, y: number, z: number];
/** Repeated blocks of one size and one material, drawn in a single call. */
export function Rows({ at, size, mat, tint, bevel = 0.03, cast = false }: { at: readonly Spot[]; size: V3; mat: MaterialName; tint?: string; bevel?: number; cast?: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    at.forEach((p, i) => ref.current!.setMatrixAt(i, m.makeTranslation(...p)));
    ref.current!.instanceMatrix.needsUpdate = true;
    ref.current!.computeBoundingSphere();
  }, [at]);
  return <instancedMesh ref={ref} args={[blockGeometry(size[0], size[1], size[2], bevel), material(mat, tint), at.length]} castShadow={cast} receiveShadow />;
}

/* ---------------- weights ---------------- */

/** Turned from one piece, one unit in radius, with a ring to hang it by. */
function forgeWeight(f: Forge, mat: MaterialName, tint: string | undefined, dark: string) {
  f.turned(mat, [[0, 1.52], [0.42, 1.52], [0.46, 1.4], [0.84, 1.28], [0.97, 1.16], [1, 1.04], [1, 0.12], [0.93, 0], [0, 0]], [0, 0, 0], { sides: 64, tint });
  f.ring(mat, 0.985, 0.035, [0, 1.0, 0], { sides: 64, tint: dark });
  f.ring(mat, 0.985, 0.035, [0, 0.16, 0], { sides: 64, tint: dark });
  f.rod(mat, 0.2, 0.34, [0, 1.62, 0], { tint });
  f.ball(mat, 0.31, [0, 1.92, 0], { tint });
  f.ring(mat, 0.25, 0.065, [0, 2.32, 0], { rot: [Math.PI / 2, 0, 0], tint: dark });
}
export const TOP = 2.6;
/** Twice the weight is twice the metal: the radius goes with the cube root. */
export const girth = (w: number) => 0.222 * Math.cbrt(Math.max(1, w));

const METAL = {
  steel: { mat: 'steel', tint: '#aab4bf', dark: '#5c6671', plate: '#1c3b52', hot: '#2f6388' },
  brass: { mat: 'brass', tint: '#d2a35c', dark: '#8a6430', plate: '#6d2017', hot: '#a83422' },
  copper: { mat: 'copper', tint: '#c97a4e', dark: '#7c432a', plate: '#2b1b12', hot: '#2b1b12' },
} as const;
export type Metal = keyof typeof METAL;
/** Steel ones hang in the hall, brass ones belong to the vault, copper is what the dial hands over. Its base is at the origin. */
export function Weight({ value, metal = 'steel', hot = false, radius, mute = false }: { value: number; metal?: Metal; hot?: boolean; radius?: number; /** Too far away to be read. */ mute?: boolean }) {
  const r = radius ?? girth(value), m = METAL[metal], text = Math.max(0.34, r * 0.8), wide = Math.max(text * 0.62 * String(value).length + 0.2, r * 1.1);
  return (
    <group>
      <group scale={r}>
        <Forged name={`lock:weight:${metal}`} make={(f) => forgeWeight(f, m.mat, m.tint, m.dark)} />
      </group>
      <Block mat="enamel" tint={hot ? m.hot : m.plate} size={[wide, text + 0.06, 0.07]} position={[0, r * 0.6, r * 0.985]} bevel={0.03} cast={false} />
      {mute ? null : <Engraving text={String(value)} height={text} weight={700} color="#fff4dc" position={[0, r * 0.6, r * 0.985 + 0.045]} />}
    </group>
  );
}

/**
 * Something that is carried to where it belongs. `goal` is asked every frame, so what stands on a
 * pan rides with it. It can be dragged in the plane that faces the player, and tapped.
 */
export function Mover({ goal, live = false, reach, size, plane = 1.2, onTap, onDrop, children }: {
  goal: (out: THREE.Vector3) => void;
  live?: boolean;
  /** Where a drop counts, asked at the moment of the drop: true on the target. */
  reach?: (p: THREE.Vector3) => boolean;
  /** Radius and height of what the pointer can catch. */
  size: readonly [number, number];
  plane?: number;
  onTap?: () => void;
  onDrop?: (reached: boolean) => void;
  children: ReactNode | ((hot: boolean) => ReactNode);
}) {
  const ref = useRef<THREE.Group>(null);
  const hand = useRef<THREE.Vector3 | null>(null);
  const [held, setHeld] = useState(false);
  const { hot, handlers } = useHot(live, 'grab');
  const start = useBenchDrag(live);
  const { to, was } = useMemo(() => ({ to: new THREE.Vector3(), was: new THREE.Vector3() }), []);
  const settled = useRef(true), first = useRef(true);
  useFrame((_, raw) => {
    const g = ref.current!;
    goal(to);
    if (hand.current) {
      to.copy(hand.current);
      settled.current = false;
    } else if (to.distanceTo(was) > 0.5) settled.current = false;
    if (!hand.current) was.copy(to);
    if (first.current || stageBridge.motionReduced() || settled.current) {
      first.current = false;
      settled.current = true;
      g.position.copy(to);
      return;
    }
    const flat = Math.hypot(to.x - g.position.x, to.z - g.position.z);
    // over the edge of the pan, never through it
    if (!hand.current && flat > 0.12) to.y += Math.min(1.1, flat * 0.55);
    g.position.lerp(to, 1 - Math.exp(-(hand.current ? 18 : 8.5) * Math.min(raw, 0.05)));
    if (!hand.current && g.position.distanceTo(was) < 0.02) settled.current = true;
  });
  const down = (e: ThreeEvent<PointerEvent>) => {
    // on its way it catches nothing: the press belongs to what is behind it
    if (!settled.current) return;
    const frame = ref.current!.parent!;
    let first: THREE.Vector3 | null = null, far = false;
    start(e, {
      plane: new THREE.Plane(new THREE.Vector3(0, 0, 1), -frame.localToWorld(new THREE.Vector3(0, 0, plane)).z),
      move(p) {
        const q = frame.worldToLocal(p.clone());
        first ??= q.clone();
        if (!far && q.distanceTo(first) < 0.2) return;
        if (!far) {
          far = true;
          setHeld(true);
          sfx('press', { gain: 0.5 });
        }
        q.y -= size[1] * 0.45;
        hand.current = q;
      },
      finish(commit) {
        const p = hand.current;
        hand.current = null;
        setHeld(false);
        if (!commit) return;
        if (!far) return onTap?.();
        const reached = Boolean(p && reach?.(p));
        sfx(reached ? 'relay' : 'tick', { gain: 0.7 });
        onDrop?.(reached);
      },
    });
  };
  return (
    <group ref={ref} {...handlers} onPointerDown={live ? down : undefined}>
      <mesh visible={false} position={[0, size[1] / 2, 0]}>
        <cylinderGeometry args={[size[0], size[0], size[1], 16]} />
      </mesh>
      {typeof children === 'function' ? children(hot || held) : children}
    </group>
  );
}

/* ---------------- signs and keys ---------------- */

/** An enamel plate that turns over: a bright 1 on one side, a dark 0 on the other, blank until it is known. */
export function BitPlate({ position, rotation, bit, size = 0.7, live = false, onPress }: { position: V3; rotation?: V3; bit: number | null; size?: number; live?: boolean; onPress?: () => void }) {
  const tile = useRef<THREE.Group>(null);
  const { hot, handlers } = useHot(live);
  const k = useSpring(bit === 1 ? 0 : 1, 150, 15);
  useFrame(() => {
    tile.current!.rotation.x = Math.PI * k.current;
  });
  const h = size * 1.12;
  return (
    <group position={[...position]} rotation={rotation ? [...rotation] : undefined} {...handlers} onClick={live ? (e) => (e.stopPropagation(), e.delta < 6 && (sfx('toggle'), onPress?.())) : undefined}>
      <Block mat="brass" tint={hot ? '#f0c983' : undefined} size={[size + 0.16, 0.07, 0.1]} position={[0, h / 2 + 0.06, 0]} bevel={0.02} cast={false} />
      <Block mat="brass" tint={hot ? '#f0c983' : undefined} size={[size + 0.16, 0.07, 0.1]} position={[0, -h / 2 - 0.06, 0]} bevel={0.02} cast={false} />
      <group ref={tile}>
        <Block mat="enamel" tint={bit === null ? '#2b3138' : bit ? '#d99a2b' : '#1b232b'} size={[size, h, 0.07]} bevel={0.03} />
        {bit === null ? null : (
          <>
            <Engraving text="1" height={h * 0.92} weight={700} color="#2a1703" position={[0, 0, 0.04]} />
            <Engraving text="0" height={h * 0.92} weight={700} color="#93a5b5" position={[0, 0, -0.04]} rotation={[Math.PI, 0, 0]} />
          </>
        )}
      </group>
    </group>
  );
}

/** A heavy key of the counter: enamel in a brass frame. The word on it says what will happen. */
export function BankKey({ position, text, width = 2, depth = 0.74, main = false, on = false, disabled = false, onPress }: { position: V3; text: string; width?: number; depth?: number; main?: boolean; on?: boolean; disabled?: boolean; onPress: () => void }) {
  const [down, setDown] = useState(false);
  const { hot, handlers } = useHot(!disabled);
  const cap = useRef<THREE.Group>(null);
  const travel = useSpring(down || on ? 1 : 0, 800, 40);
  useFrame(() => {
    cap.current!.position.y = 0.18 - 0.09 * travel.current;
  });
  const tint = disabled ? '#30353b' : main ? (hot ? '#ffcf70' : '#dda23a') : on ? '#8a5a20' : hot ? '#3d6f62' : '#264a41';
  return (
    <group position={[...position]}>
      <Block mat="brass" tint={disabled ? '#6d6047' : undefined} size={[width + 0.16, 0.1, depth + 0.16]} position={[0, 0.04, 0]} bevel={0.04} cast={false} />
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
        <Block mat="enamel" tint={tint} size={[width, 0.26, depth]} bevel={0.07} />
        <Engraving text={text} height={Math.min(0.42, depth * 0.62)} weight={700} color={disabled ? '#7b848d' : main ? '#2a1a04' : '#f4e8cb'} position={[0, 0.134, 0.01]} rotation={[-Math.PI / 2, 0, 0]} />
      </group>
    </group>
  );
}

/** The window over the counter that says where one stands. */
export function Readout({ position, lines, width = 7, height = 1.06 }: { position: V3; lines: readonly DisplayLine[]; width?: number; height?: number }) {
  return (
    <group>
      <GlassDisplay position={position} rotation={[-0.26, 0, 0]} width={width} height={height} lines={lines} />
      {[-1, 1].map((s) => (
        <Block key={s} mat="brass" size={[0.12, position[1], 0.12]} position={[position[0] + s * width * 0.36, position[1] / 2 - 0.25, position[2] - 0.32]} bevel={0.03} />
      ))}
    </group>
  );
}

/* ---------------- number wheels ---------------- */

let ring: THREE.MeshStandardMaterial | null = null;
/** 0 to 9 round a wheel, upright when its axle lies across. Kept for the life of the page. */
function digits(): THREE.MeshStandardMaterial {
  if (ring) return ring;
  const el = document.createElement('canvas');
  el.width = 1280;
  el.height = 128;
  const c = el.getContext('2d')!;
  const map = new THREE.CanvasTexture(el);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.anisotropy = 8;
  const font = `700 104px ${CANVAS_UI}`;
  drawWithFonts([font], '0123456789', () => {
    c.fillStyle = '#efe6d2';
    c.fillRect(0, 0, 1280, 128);
    c.font = font;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (let d = 0; d <= 10; d += 1) {
      c.fillStyle = 'rgba(90,70,40,0.35)';
      c.fillRect(d * 128 + 63, 0, 2, 128);
      c.save();
      c.translate(d * 128, 64);
      c.rotate(Math.PI / 2);
      c.fillStyle = '#1b130a';
      c.fillText(String(d % 10), 0, 7);
      c.restore();
    }
  }, map);
  return (ring = new THREE.MeshStandardMaterial({ map, roughness: 0.5, metalness: 0 }));
}

/** One wheel with ten figures. `read` gives the figure that faces the player; parts of a figure are in between. */
export function DigitWheel({ position, radius, width, read }: { position: V3; radius: number; width: number; read: () => number }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    ref.current!.rotation.x = (read() * Math.PI) / 5;
  });
  return (
    <group position={[...position]}>
      <group ref={ref}>
        <mesh rotation={[0, 0, Math.PI / 2]} material={digits()} castShadow>
          <cylinderGeometry args={[radius, radius, width, 48, 1, true]} />
        </mesh>
        {[-1, 1].map((s) => (
          <mesh key={s} rotation={[0, 0, Math.PI / 2]} position={[(s * width) / 2, 0, 0]} material={material('brass')}>
            <cylinderGeometry args={[radius * 1.05, radius * 1.05, width * 0.08, 48]} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/**
 * Two wheels for one number, as on a suitcase lock. A wheel is rolled with the hand; a tap on its
 * upper half goes one up, on its lower half one down.
 */
export function NumberLock({ position, rotation, value, radius = 0.6, disabled = false, onChange }: { position: V3; rotation?: V3; value: number; radius?: number; disabled?: boolean; onChange: (value: number) => void }) {
  const w = radius * 0.82, gap = w * 1.22;
  return (
    <group position={[...position]} rotation={rotation ? [...rotation] : undefined}>
      <Block mat="blackSteel" size={[gap * 2 + 0.34, radius * 1.1, radius * 1.3]} position={[0, -radius * 0.62, -radius * 0.1]} bevel={0.08} />
      {[10, 1].map((unit, i) => (
        <Roller key={unit} at={[(i - 0.5) * gap, 0, 0]} radius={radius} width={w} figure={Math.floor(value / unit) % 10} disabled={disabled} onStep={(n) => onChange(value + n * unit)} />
      ))}
      <mesh position={[0, 0, radius * 1.04]}>
        <boxGeometry args={[gap * 2 + 0.2, 0.025, 0.02]} />
        <meshBasicMaterial color="#ff6a45" toneMapped={false} transparent opacity={0.55} depthWrite={false} />
      </mesh>
    </group>
  );
}
function Roller({ at, radius, width, figure, disabled, onStep }: { at: V3; radius: number; width: number; figure: number; disabled: boolean; onStep: (n: number) => void }) {
  const root = useRef<THREE.Group>(null);
  const { hot, handlers } = useHot(!disabled, 'ns-resize');
  const start = useBenchDrag(!disabled);
  // counts on without end, so that nine rolls on to nought instead of all the way back
  const goal = useRef(figure);
  goal.current += ((((figure - goal.current) % 10) + 15) % 10) - 5;
  const shown = useSpring(goal.current, 260, 24);
  const step = useRef(onStep);
  step.current = onStep;
  const down = (e: ThreeEvent<PointerEvent>) => {
    const g = root.current!;
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1).transformDirection(g.matrixWorld), g.localToWorld(new THREE.Vector3(0, 0, radius)));
    const from = g.worldToLocal(e.point.clone()).y;
    let first: number | null = null, sent = 0;
    start(e, {
      plane,
      move(p) {
        const y = g.worldToLocal(p.clone()).y;
        first ??= y;
        // one figure is a tenth of the rim; the wheel goes down with the hand to show the higher one
        const n = Math.round((first - y) / (radius * 0.63));
        if (n === sent) return;
        sfx('tick', { gain: 0.6 });
        step.current(n - sent);
        sent = n;
      },
      finish(commit) {
        if (!commit || sent) return;
        sfx('tick', { gain: 0.6 });
        step.current(from > 0 ? 1 : -1);
      },
    });
  };
  return (
    <group ref={root} position={[...at]}>
      <DigitWheel position={[0, 0, 0]} radius={radius} width={width} read={() => shown.current} />
      <mesh visible={false} {...handlers} onPointerDown={disabled ? undefined : down}>
        <boxGeometry args={[width * 1.12, radius * 2.1, radius * 2.1]} />
      </mesh>
      {hot ? (
        <mesh position={[0, 0, radius * 1.03]}>
          <boxGeometry args={[width * 0.9, 0.04, 0.02]} />
          <meshBasicMaterial color="#ffd27a" toneMapped={false} />
        </mesh>
      ) : null}
    </group>
  );
}
export type PanSpots = RefObject<{ readonly left: THREE.Vector3; readonly right: THREE.Vector3 }>;
