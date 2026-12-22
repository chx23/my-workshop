import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode, type RefObject } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { useHot } from '../../../../platform/three/kit/controls.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { Block, blockGeometry } from '../../../../platform/three/kit/displays.tsx';
import type { MaterialName } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { useBenchDrag } from '../../../../platform/three/useBenchDrag.ts';
import type { TokenKind } from '../../engine/lexer.ts';

/** Metal, ink and paper of the printing house. A kind of word looks the same on every machine. */
export const INK = '#17130f';
export const CREAM = '#f4ead4';
export const AMBER = '#ffc65a';
export const RUNNING = '#5fd6b8';
export const WRONG = '#ff6f5c';

export interface Face {
  readonly mat: MaterialName;
  readonly tint: string;
  readonly ink: string;
}
export const FACES: Record<TokenKind, Face> = {
  keyword: { mat: 'enamel', tint: '#2d4c63', ink: '#fbf3e0' },
  builtin: { mat: 'enamel', tint: '#3a6a55', ink: '#fbf3e0' },
  ident: { mat: 'ceramic', tint: '#e8dcc0', ink: INK },
  number: { mat: 'ceramic', tint: '#e2bd68', ink: INK },
  operator: { mat: 'enamel', tint: '#9a3421', ink: '#fff3e2' },
  punct: { mat: 'enamel', tint: '#6d747c', ink: '#fff8ec' },
};

const outlines: Record<string, THREE.MeshBasicMaterial> = {};
const outline = (color: string) => (outlines[color] ??= new THREE.MeshBasicMaterial({ color, toneMapped: false }));

/** A lit rim round a block: a slightly larger plate behind its face. */
export function Rim({ on, size, position, color = AMBER }: { on: boolean; size: V3; position?: V3; color?: string }) {
  return on ? <mesh geometry={blockGeometry(size[0], size[1], size[2], 0.04)} material={outline(color)} position={position ? [...position] : undefined} /> : null;
}

/** Ink never catches the light: printed letters stay as dark on a bright bed as in the shade. */
export const Printed = (props: Omit<ComponentProps<typeof Engraving>, 'glow'>) => <Engraving {...props} glow />;

/** A piece of type. `up`: it lies on its back and shows its face to the ceiling. */
export function TypeBlock({ text, width, height = 0.42, depth = 0.24, face, size = 0.34, up = false, rim, mono = true, children }: {
  text: string;
  width: number;
  height?: number;
  depth?: number;
  face: Face;
  /** Line height of the letter. */
  size?: number;
  up?: boolean;
  rim?: string | null;
  mono?: boolean;
  children?: ReactNode;
}) {
  return (
    <group rotation={up ? [-Math.PI / 2, 0, 0] : undefined}>
      <Rim on={Boolean(rim)} size={[width + 0.1, height + 0.1, depth * 0.7]} position={[0, 0, depth * 0.08]} color={rim ?? AMBER} />
      <Block mat={face.mat} tint={face.tint} size={[width, height, depth]} bevel={0.045} />
      <Printed text={text} height={size} mono={mono} weight={700} color={face.ink} position={[0, 0, depth / 2 + 0.004]} />
      {children}
    </group>
  );
}

/** A small enamel plate naming a part of the machine. */
export function Tag({ text, width, height = 0.34, position, rotation, tint = '#1c2624', color = '#f0e2c2', size = 0.26 }: { text: string; width: number; height?: number; position: V3; rotation?: V3; tint?: string; color?: string; size?: number }) {
  return (
    <group position={[...position]} rotation={rotation ? [...rotation] : undefined}>
      <Block mat="enamel" tint={tint} size={[width, height, 0.05]} bevel={0.02} cast={false} />
      <Printed text={text} height={size} color={color} position={[0, 0, 0.03]} />
    </group>
  );
}

/** What a part of a tree comes to: a small lit window beside a sum, or above the root (`top`). Covered it only asks. */
export function Result({ value, top, covered, at }: { value: string; top: boolean; covered: boolean; at: V3 }) {
  const s = covered ? '？' : top ? `= ${value}` : value;
  return (
    <group position={[...at]}>
      <Block mat="plastic" tint="#0f1413" size={[Math.max(0.46, s.length * 0.18 + 0.2), 0.32, 0.06]} bevel={0.02} cast={false} />
      <Engraving glow mono text={s} height={top ? 0.36 : 0.3} weight={700} color={covered ? '#c9b98f' : '#8fe9cf'} position={[0, 0, 0.035]} />
    </group>
  );
}

/** Seconds since `trigger` last changed, kept in a ref. A fresh scene and reduced motion start at the end. */
export function useSince(trigger: unknown): RefObject<number> {
  const t = useRef(1e3);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else if (!stageBridge.motionReduced()) t.current = 0;
  }, [trigger]);
  useFrame((_, dt) => {
    t.current += Math.min(dt, 0.05);
  });
  return t;
}

/** A rod between two points that move. The caller sets its ends every frame. */
export function setRod(mesh: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3): void {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dy, dz);
  mesh.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  mesh.scale.set(1, Math.max(len, 1e-4), 1);
  mesh.quaternion.setFromUnitVectors(UP, dir.set(dx, dy, dz).divideScalar(len || 1));
}
const UP = new THREE.Vector3(0, 1, 0);
const dir = new THREE.Vector3();
export const rodGeometry = new THREE.CylinderGeometry(0.045, 0.045, 1, 12);

export interface Socket {
  readonly id: string;
  /** In the frame of the scene group the piece belongs to. */
  readonly at: V3;
  readonly radius?: number;
}

/**
 * A piece lifted off the desk and carried in front of the standing machine: it moves in the plane
 * of the picture, so it reaches everything the eye can reach. Sockets are found where they are
 * seen. A plain click calls `onTap`, which must do the same job.
 */
export function Grab({ at, sockets, disabled = false, onDrop, onTap, onOver, children }: {
  at: V3;
  sockets: readonly Socket[];
  disabled?: boolean;
  /** `null`: let go where nothing takes it. */
  onDrop: (socket: string | null) => void;
  onTap?: () => void;
  onOver?: (socket: string | null) => void;
  children: ReactNode | ((state: { readonly hot: boolean; readonly held: boolean }) => ReactNode);
}) {
  const ref = useRef<THREE.Group>(null);
  const hand = useRef<THREE.Vector3 | null>(null);
  const [held, setHeld] = useState(false);
  const { hot, handlers } = useHot(!disabled, 'grab');
  const { camera, scene } = useThree();
  const start = useBenchDrag(!disabled);
  const goal = useMemo(() => new THREE.Vector3(), []);
  const first = useRef(true);
  useFrame((_, dt) => {
    goal.set(at[0], at[1] + (hot && !held ? 0.07 : 0), at[2]);
    if (hand.current) goal.copy(hand.current);
    const k = first.current || stageBridge.motionReduced() ? 1 : 1 - Math.exp(-(hand.current ? 26 : 11) * Math.min(dt, 0.05));
    first.current = false;
    ref.current!.position.lerp(goal, k);
  });
  const down = (e: ThreeEvent<PointerEvent>) => {
    const frame = ref.current!.parent!;
    const root = frameOf(frame) ?? scene;
    const view = camera.getWorldDirection(new THREE.Vector3());
    // a little nearer than where it was taken, so it passes in front of what stands on the desk
    const near = e.point.clone().addScaledVector(view, -0.6);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(view, near);
    const eye = camera.getWorldPosition(new THREE.Vector3());
    const seen = sockets.map((s) => ({ s, p: new THREE.Ray(eye, root.localToWorld(new THREE.Vector3(...s.at)).sub(eye).normalize()).intersectPlane(plane, new THREE.Vector3()) }));
    const grip = ref.current!.getWorldPosition(new THREE.Vector3()).sub(e.point);
    let from: THREE.Vector3 | null = null;
    let far = false;
    let over: string | null = null;
    start(e, {
      plane,
      move(p) {
        from ??= p.clone();
        if (!far && p.distanceTo(from) < 0.16) return;
        if (!far) {
          far = true;
          setHeld(true);
          sfx('press', { gain: 0.5 });
        }
        hand.current = frame.worldToLocal(p.clone().add(grip));
        let best: string | null = null;
        let d0 = Infinity;
        for (const { s, p: q } of seen) {
          const d = q ? q.distanceTo(p) : Infinity;
          if (d < (s.radius ?? 0.8) && d < d0) [best, d0] = [s.id, d];
        }
        if (best !== over) onOver?.((over = best));
      },
      finish(commit) {
        hand.current = null;
        setHeld(false);
        onOver?.(null);
        if (!commit) return;
        if (!far) return onTap?.();
        sfx(over ? 'relay' : 'tick', { gain: 0.7 });
        onDrop(over);
      },
    });
  };
  return (
    <group ref={ref} {...handlers} onPointerDown={disabled ? undefined : down}>
      {typeof children === 'function' ? children({ hot, held }) : children}
    </group>
  );
}
/** The station a part belongs to: the nearest ancestor marked with `userData.station`. */
function frameOf(o: THREE.Object3D | null): THREE.Object3D | null {
  for (let p = o; p; p = p.parent) if (p.userData.station) return p;
  return null;
}

/** An enamel key with a word on it. */
export function Key({ text, position, rotation, width, height = 0.42, size = 0.3, on = false, tint = '#26312e', lit = '#b23a27', color = '#fbf0d8', disabled = false, onPress, mono = false }: {
  text: string;
  position: V3;
  rotation?: V3;
  width: number;
  height?: number;
  size?: number;
  on?: boolean;
  tint?: string;
  lit?: string;
  color?: string;
  disabled?: boolean;
  onPress: () => void;
  mono?: boolean;
}) {
  const { hot, handlers } = useHot(!disabled);
  return (
    <group position={[...position]} rotation={rotation ? [...rotation] : undefined} {...handlers} onClick={disabled ? undefined : (e: ThreeEvent<MouseEvent>) => (e.stopPropagation(), e.delta < 6 && (sfx('press'), onPress()))}>
      <Rim on={hot} size={[width + 0.08, height + 0.08, 0.07]} position={[0, 0, -0.012]} />
      <Block mat="enamel" tint={on ? lit : tint} size={[width, height, 0.1]} bevel={0.045} />
      <Printed text={text} height={size} mono={mono} weight={700} color={color} position={[0, 0, 0.055]} />
    </group>
  );
}
