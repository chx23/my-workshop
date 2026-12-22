import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { CANVAS_CODE, drawWithFonts } from '../../../../platform/three/canvasText.ts';
import { Halo, useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block, blockGeometry } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { material, type MaterialName } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { useBenchDrag } from '../../../../platform/three/useBenchDrag.ts';
import { alongPath, marksPassed, nearestTurn } from './motion.ts';

/** Small parts shared by every machine in the hall. On a desk, +y is the panel's normal and +z runs towards the player. */

export const FLAT: V3 = [-Math.PI / 2, 0, 0];
export const AMBER = '#ffb84a';
export const GREEN = '#7fe0a2';
export const RED = '#ff7a6b';
export const DIM = '#8f8a78';

/** Repeated blocks of one size and one material in a single draw call. */
export function Rows({ at, size, mat, tint, bevel = 0.03, cast = true }: { at: readonly V3[]; size: V3; mat: MaterialName; tint?: string; bevel?: number; cast?: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    at.forEach((p, i) => ref.current!.setMatrixAt(i, m.makeTranslation(p[0], p[1], p[2])));
    ref.current!.instanceMatrix.needsUpdate = true;
    ref.current!.computeBoundingSphere();
  }, [at]);
  return <instancedMesh key={at.length} ref={ref} args={[blockGeometry(size[0], size[1], size[2], bevel), material(mat, tint), at.length]} castShadow={cast} receiveShadow />;
}

/* ---------------- lamps ---------------- */

const lens = new THREE.SphereGeometry(0.5, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.7);
const lensMaterial = new THREE.MeshBasicMaterial({ toneMapped: false });
const socket = new THREE.TorusGeometry(0.56, 0.12, 6, 20);

/** A bank of jewel lamps facing +z. `colors[i]` is null for a dark lamp. */
export function Lamps({ at, size, colors, dark = '#2b2a22', onPick }: { at: readonly V3[]; size: number; colors: readonly (string | null)[]; dark?: string; onPick?: (i: number) => void }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const rings = useRef<THREE.InstancedMesh>(null);
  const { handlers } = useHot(Boolean(onPick));
  useLayoutEffect(() => {
    const m = new THREE.Matrix4().makeScale(size, size, size);
    at.forEach((p, i) => {
      m.setPosition(p[0], p[1], p[2]);
      ref.current!.setMatrixAt(i, m);
      rings.current!.setMatrixAt(i, m);
    });
    for (const mesh of [ref.current!, rings.current!]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, [at, size]);
  useLayoutEffect(() => {
    const c = new THREE.Color();
    colors.forEach((v, i) => ref.current!.setColorAt(i, v ? c.set(v).multiplyScalar(1.5) : c.set(dark)));
    if (ref.current!.instanceColor) ref.current!.instanceColor.needsUpdate = true;
  }, [colors, dark, at]);
  return (
    <group>
      <instancedMesh ref={rings} args={[socket, material('blackSteel'), at.length]} />
      <instancedMesh
        ref={ref}
        args={[lens, lensMaterial, at.length]}
        {...handlers}
        onClick={
          onPick &&
          ((e: ThreeEvent<MouseEvent>) => {
            e.stopPropagation();
            if (e.delta < 6 && e.instanceId !== undefined) onPick(e.instanceId);
          })
        }
      />
    </group>
  );
}

/* ---------------- windows and plates ---------------- */

const glass = new THREE.MeshPhysicalMaterial({ color: '#0a0d0c', roughness: 0.18, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 0.45 });

/** One lit value in a small bezel, facing +z. The number jumps when it changes. */
export function Window({ position, rotation, width, height = 0.62, text, label, color = AMBER, size, frame = 'brass', children }: {
  position: V3;
  rotation?: V3;
  width: number;
  height?: number;
  text: string;
  label?: string;
  color?: string;
  size?: number;
  frame?: MaterialName;
  children?: ReactNode;
}) {
  const ink = useRef<THREE.Group>(null);
  const kick = useRef(0);
  const last = useRef(text);
  if (last.current !== text) {
    last.current = text;
    kick.current = 1;
  }
  useFrame((_, dt) => {
    kick.current = stageBridge.motionReduced() ? 0 : Math.max(0, kick.current - dt * 4);
    ink.current!.scale.setScalar(1 + 0.28 * kick.current ** 2);
  });
  const h = size ?? height * 0.82;
  return (
    <group position={[...position]} rotation={rotation ? [...rotation] : undefined}>
      <Block mat={frame} size={[width + 0.13, height + 0.13, 0.1]} bevel={0.03} />
      <mesh material={glass} position={[0, 0, 0.052]}>
        <planeGeometry args={[width, height]} />
      </mesh>
      <group ref={ink} position={[0, 0, 0.062]}>
        <Engraving glow mono text={text} height={h} color={color} />
      </group>
      {label ? <Engraving text={label} height={0.3} color="#e9dcb8" position={[0, height / 2 + 0.24, 0.02]} /> : null}
      {children}
    </group>
  );
}

/** A nameplate on a hinge: new text falls over the old one. Faces +z. */
export function Flap({ position, rotation, width, height = 0.5, text, size = height * 0.7, tone = 'plain' }: { position: V3; rotation?: V3; width: number; height?: number; text: string; size?: number; tone?: 'plain' | 'hot' | 'bad' | 'blank' }) {
  const ref = useRef<THREE.Group>(null);
  const t = useRef(1);
  const last = useRef(text);
  if (last.current !== text) {
    last.current = text;
    t.current = 0;
  }
  useFrame((_, dt) => {
    t.current = stageBridge.motionReduced() ? 1 : Math.min(1, t.current + dt * 3.4);
    const k = 1 - t.current;
    // one small bounce when the leaf lands
    ref.current!.rotation.x = -1.5 * k ** 2 + (t.current > 0.62 ? 0.22 * Math.sin((t.current - 0.62) * 8.3) * k : 0);
  });
  const tint = { plain: '#c9bd9c', hot: '#e0ac45', bad: '#d8735f', blank: '#43504a' }[tone];
  return (
    <group position={[...position]} rotation={rotation ? [...rotation] : undefined}>
      <Block mat="blackSteel" size={[width + 0.1, height + 0.1, 0.06]} position={[0, 0, -0.03]} bevel={0.02} />
      <group ref={ref} position={[0, height / 2, 0.03]}>
        <Block mat="enamel" tint={tint} size={[width, height, 0.04]} position={[0, -height / 2, 0]} bevel={0.02} cast={false} />
        <Engraving text={text} height={size} weight={700} color={tone === 'blank' ? '#c9d2c4' : '#1b1409'} position={[0, -height / 2, 0.024]} />
      </group>
    </group>
  );
}

/** A desk key with a printed cap and a lamp: question numbers, inputs, commands. */
export function Key({ position, width = 0.8, depth = 0.56, label, size = 0.34, active = false, state = 'todo', tint, disabled = false, onPress }: {
  position: V3;
  width?: number;
  depth?: number;
  label: string;
  size?: number;
  active?: boolean;
  state?: 'todo' | 'done' | 'fail' | 'none';
  tint?: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  const ref = useRef<THREE.Group>(null);
  const { hot, handlers } = useHot(!disabled);
  const [down, setDown] = useState(false);
  const y = useSpring(down ? 0.03 : active ? 0.06 : hot ? 0.15 : 0.12, 700, 34);
  useFrame(() => {
    ref.current!.position.y = y.current;
  });
  useEffect(() => {
    if (!down) return;
    const up = () => setDown(false);
    window.addEventListener('pointerup', up);
    return () => window.removeEventListener('pointerup', up);
  }, [down]);
  const lamp = state === 'done' ? '#ffc65a' : state === 'fail' ? '#ff6f61' : '#3b352a';
  const lampX = width / 2 - 0.13;
  return (
    <group position={[...position]}>
      <Block mat="blackSteel" size={[width + 0.1, 0.08, depth + 0.1]} position={[0, 0.02, 0]} bevel={0.02} cast={false} />
      <group
        ref={ref}
        {...handlers}
        onPointerDown={disabled ? undefined : (e) => (e.stopPropagation(), setDown(true))}
        onClick={(e) => {
          e.stopPropagation();
          if (disabled || e.delta > 6) return;
          sfx('press');
          onPress();
        }}
      >
        <Block mat="enamel" tint={tint ?? (active ? '#f0c468' : '#d9cfb4')} size={[width, 0.16, depth]} bevel={0.05} />
        <Engraving text={label} height={size} weight={700} color="#17120a" position={[state === 'none' ? 0 : -0.07, 0.086, 0]} rotation={FLAT} />
        {state === 'none' ? null : (
          <mesh position={[lampX, 0.088, -depth / 2 + 0.13]} rotation={[...FLAT]}>
            <circleGeometry args={[0.06, 18]} />
            <meshBasicMaterial color={lamp} toneMapped={false} />
          </mesh>
        )}
      </group>
    </group>
  );
}

/* ---------------- hexadecimal thumbwheel ---------------- */

const WHEEL_R = 1.7;
const FACES = 16;
const FACE = (Math.PI * 2) / FACES;
const WHEEL_W = 0.86;
const drum = new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, WHEEL_W, 96, 1, true).rotateZ(-Math.PI / 2);
const rim = new THREE.CylinderGeometry(WHEEL_R + 0.05, WHEEL_R + 0.05, 0.09, 64).rotateZ(Math.PI / 2);
let drumMaterial: THREE.MeshPhysicalMaterial | null = null;

/** Sixteen digits round an ivory drum; every wheel in the hall shares this one print. */
function printedDrum() {
  if (drumMaterial) return drumMaterial;
  const el = document.createElement('canvas');
  el.width = 2048;
  el.height = 164;
  const c = el.getContext('2d')!;
  const map = new THREE.CanvasTexture(el);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const font = `800 138px ${CANVAS_CODE}`;
  drawWithFonts([font], '0123456789ABCDEF', () => {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#efe6cf';
    c.fillRect(0, 0, 2048, 164);
    for (let i = 0; i < FACES; i += 1) {
      // larger digits come from above, so pulling the wheel towards you counts up
      const digit = FACES - 1 - i;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.fillStyle = 'rgba(70,54,28,0.4)';
      c.fillRect(i * 128 - 1, 0, 2, 164);
      c.translate((i + 0.5) * 128, 82);
      c.rotate(-Math.PI / 2);
      c.font = font;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = '#100b05';
      c.fillText(digit.toString(16).toUpperCase(), 0, 5);
    }
  }, map);
  drumMaterial = new THREE.MeshPhysicalMaterial({ map, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.25, envMapIntensity: 0.8 });
  return drumMaterial;
}
const faceAngle = (digit: number) => Math.PI * 1.5 - FACE * (FACES - 1 - digit + 0.5);
/** Length of one digit along the desk. */
export const WHEEL_FACE = WHEEL_R * FACE;

/**
 * A hexadecimal thumbwheel let into a desk. Roll it with the hand, or press the brass keys above
 * and below it. Three digits show, so the hand always knows what comes next.
 */
export function HexWheel({ position, digit, disabled = false, accent = false, name, onDigit }: { position: V3; digit: number; disabled?: boolean; accent?: boolean; name: string; onDigit: (digit: number) => void }) {
  const root = useRef<THREE.Group>(null);
  const wheel = useRef<THREE.Group>(null);
  const [held, setHeld] = useState(false);
  const { hot, handlers } = useHot(!disabled, 'ns-resize');
  const start = useBenchDrag(!disabled);
  const turn = useRef(digit);
  turn.current = nearestTurn(turn.current, digit, FACES);
  const drag = useRef(0);
  const at = useSpring(turn.current, held ? 900 : 240, held ? 58 : 19);
  useFrame(() => {
    wheel.current!.rotation.x = faceAngle(0) + (at.current + drag.current) * FACE;
  });
  const down = (e: ThreeEvent<PointerEvent>) => {
    const g = root.current!;
    const normal = new THREE.Vector3(0, 1, 0).transformDirection(g.matrixWorld);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, e.point);
    const z0 = g.worldToLocal(e.point.clone()).z;
    const first = digit;
    let sent = digit;
    let moved = false;
    setHeld(true);
    start(e, {
      plane,
      move(p) {
        const dz = g.worldToLocal(p.clone()).z - z0;
        if (Math.abs(dz) > 0.08) moved = true;
        const steps = dz / WHEEL_FACE;
        const whole = Math.round(steps);
        const next = (((first + whole) % FACES) + FACES) % FACES;
        if (next !== sent) {
          sent = next;
          sfx('tick', { gain: 0.7, pitch: 0.8 + next / 40 });
          onDigit(next);
        }
        drag.current = (steps - whole) * 0.7;
      },
      finish(commit) {
        drag.current = 0;
        setHeld(false);
        if (!commit || moved || Math.abs(z0) < WHEEL_FACE * 0.42) return;
        // a plain press on the neighbour above or below brings it to the middle
        sfx('tick');
        onDigit((first + (z0 < 0 ? 1 : FACES - 1)) % FACES);
      },
    });
  };
  const w = WHEEL_W + 0.26;
  const l = 1.3;
  const step = (d: number) => () => {
    sfx('tick');
    onDigit((digit + d + FACES) % FACES);
  };
  return (
    <group ref={root} position={[...position]} userData={{ wheel: name }}>
      <group ref={wheel} position={[0, -WHEEL_R + 0.15, 0]}>
        <mesh geometry={drum} material={printedDrum()} receiveShadow />
        {[-1, 1].map((s) => (
          <mesh key={s} geometry={rim} material={material('brass')} position={[s * (WHEEL_W / 2 + 0.05), 0, 0]} />
        ))}
      </group>
      <mesh visible={false} position={[0, 0.12, 0]} {...handlers} onPointerDown={disabled ? undefined : down}>
        <boxGeometry args={[w, 0.24, l]} />
      </mesh>
      {[-1, 1].map((s) => (
        <group key={s}>
          <Block mat={accent || hot || held ? 'brass' : 'steel'} size={[w + 0.24, 0.24, 0.12]} position={[0, 0.06, s * (l / 2 + 0.04)]} bevel={0.04} />
          <Block mat={accent || hot || held ? 'brass' : 'steel'} size={[0.12, 0.24, l + 0.2]} position={[s * (w / 2 + 0.06), 0.06, 0]} bevel={0.04} />
        </group>
      ))}
      {/* a hairline across the window: the digit under it is the one that counts */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * (WHEEL_W / 2 + 0.05), 0.225, 0]} rotation={[-Math.PI / 2, 0, (s * Math.PI) / 2]}>
          <circleGeometry args={[0.09, 3]} />
          <meshBasicMaterial color={accent ? '#ffb84a' : '#c9763a'} toneMapped={false} />
        </mesh>
      ))}
      <Nudge position={[0, 0, -l / 2 - 0.36]} up disabled={disabled} onPress={step(1)} />
      <Nudge position={[0, 0, l / 2 + 0.36]} disabled={disabled} onPress={step(-1)} />
    </group>
  );
}

/** The small brass key that moves a wheel by one. */
function Nudge({ position, up = false, disabled, onPress }: { position: V3; up?: boolean; disabled: boolean; onPress: () => void }) {
  const { hot, handlers } = useHot(!disabled);
  return (
    <group position={[...position]} {...handlers} onClick={(e) => (e.stopPropagation(), !disabled && e.delta < 6 && onPress())}>
      <Block mat="brass" tint={hot ? '#f3cf8c' : '#b08c50'} size={[0.92, 0.14, 0.36]} position={[0, 0.05, 0]} bevel={0.05} />
      <mesh position={[0, 0.125, 0]} rotation={[-Math.PI / 2, 0, up ? Math.PI / 2 : -Math.PI / 2]}>
        <circleGeometry args={[0.11, 3]} />
        <meshBasicMaterial color="#231706" />
      </mesh>
    </group>
  );
}

/* ---------------- things that travel ---------------- */

export interface Trip {
  readonly path: readonly V3[];
  /** Seconds after the replay starts. */
  readonly from: number;
  readonly to: number;
  readonly color?: string;
}

const pill = new THREE.SphereGeometry(0.13, 20, 14);
const pillMaterials = new Map<string, THREE.MeshBasicMaterial>();
function pillMaterial(color: string) {
  let m = pillMaterials.get(color);
  if (!m) pillMaterials.set(color, (m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.7), toneMapped: false })));
  return m;
}

/** Light running along the real wiring. `clock` counts seconds since the replay began. */
export function Couriers({ trips, clock, size = 1 }: { trips: readonly Trip[]; clock: { readonly current: number }; size?: number }) {
  const refs = useRef<(THREE.Group | null)[]>([]);
  useFrame(() => {
    trips.forEach((trip, i) => {
      const g = refs.current[i];
      if (!g) return;
      const t = (clock.current - trip.from) / (trip.to - trip.from);
      g.visible = t > 0 && t < 1;
      if (!g.visible) return;
      const n = g.children.length;
      for (let k = 0; k < n; k += 1) alongPath(trip.path, t - k * 0.035, g.children[k].position);
    });
  });
  return (
    <group>
      {trips.map((trip, i) => (
        <group key={i} ref={(g) => void (refs.current[i] = g)} visible={false}>
          {[1, 0.72, 0.5].map((s) => (
            <mesh key={s} geometry={pill} material={pillMaterial(trip.color ?? AMBER)} scale={s * size} />
          ))}
        </group>
      ))}
    </group>
  );
}

/**
 * Replays something that has already been computed: returns a running clock and how many of the
 * marks have passed. Nothing plays on the first mount, only when `key` changes afterwards.
 */
export function useReplay(key: number | string, marks: readonly number[], sound?: (mark: number) => void) {
  const clock = useRef(1e3);
  const seen = useRef(key);
  const [passed, setPassed] = useState(marks.length);
  const passedRef = useRef(marks.length);
  const noise = useRef(sound);
  noise.current = sound;
  if (seen.current !== key) {
    seen.current = key;
    const still = stageBridge.motionReduced() || marks.length === 0;
    clock.current = still ? 1e3 : 0;
    passedRef.current = still ? marks.length : 0;
  }
  useFrame((_, dt) => {
    if (clock.current < 1e3) clock.current += Math.min(dt, 0.05);
    const n = marksPassed(marks, clock.current);
    if (n !== passedRef.current) {
      for (let i = passedRef.current; i < n; i += 1) noise.current?.(i);
      passedRef.current = n;
    }
    if (passed !== passedRef.current) setPassed(passedRef.current);
    if (n >= marks.length && clock.current < 1e3 && clock.current > (marks[marks.length - 1] ?? 0) + 1.2) clock.current = 1e3;
  });
  // the render that starts a replay must already show its beginning
  return { clock, passed: Math.min(passed, passedRef.current) };
}

/**
 * The last act's result, punched on a card, carried along the front of the machine to the next
 * place. It appears when the act is passed and is taken in once the camera has caught up.
 */
export function PunchedCard({ from, to, moving, y, z, title, text }: { from: number; to: number; moving: boolean; y: number; z: number; title: string; text: string }) {
  const ref = useRef<THREE.Group>(null);
  const t = useRef(2);
  const was = useRef(moving);
  if (was.current !== moving) {
    was.current = moving;
    t.current = moving ? 0 : 1;
  }
  useFrame((_, dt) => {
    const g = ref.current!;
    if (stageBridge.motionReduced()) t.current = 2;
    // up in the first second, along with the camera, then down into the next desk
    else if (t.current < 2) t.current = Math.min(moving ? 0.96 : 2, t.current + dt * (moving ? 1.1 : 0.62));
    const up = moving ? THREE.MathUtils.smoothstep(t.current, 0, 0.7) : 1 - THREE.MathUtils.smoothstep(t.current, 1.7, 2);
    g.visible = t.current < 2;
    g.position.set(moving ? from : from + (to - from) * THREE.MathUtils.smoothstep(t.current, 1, 1.75), y + up * 1.1, z);
    g.scale.setScalar(0.35 + 0.65 * up);
    g.rotation.set(-0.35, 0, 0.05 * Math.sin(t.current * 9) * (moving ? 1 - t.current : 0));
  });
  return (
    <group ref={ref} visible={false}>
      <CardFace title={title} text={text} />
    </group>
  );
}

/** The card itself, 4.2 by 1.7, with its text punched below in six rows. */
export function CardFace({ title, text }: { title: string; text: string }) {
  const holes = useMemo<V3[]>(() => {
    const out: V3[] = [];
    [...text].forEach((ch, i) => {
      for (let b = 0; b < 6; b += 1) if ((ch.charCodeAt(0) >> b) & 1) out.push([-1.85 + (i % 22) * 0.17, -0.5 + b * 0.1, 0.03]);
    });
    return out.length ? out : [[0, 0, 0.03]];
  }, [text]);
  return (
    <group>
      <Block mat="paper" tint="#ead9ab" size={[4.2, 1.7, 0.04]} bevel={0.015} />
      <Rows at={holes} size={[0.075, 0.06, 0.01]} mat="blackSteel" bevel={0} cast={false} />
      <Engraving text={title} height={0.34} color="#5a4522" position={[0, 0.6, 0.03]} />
      <Engraving text={text} mono height={0.36} weight={700} color="#1d1405" position={[0, 0.25, 0.03]} />
    </group>
  );
}

/** A tube of the machine's wiring, laid along a polyline. */
export function Conduit({ path, radius = 0.05, mat = 'copper', tint }: { path: readonly V3[]; radius?: number; mat?: MaterialName; tint?: string }) {
  const geometry = useMemo(() => {
    const curve = new THREE.CurvePath<THREE.Vector3>();
    const v = path.map((p) => new THREE.Vector3(...p));
    for (let i = 1; i < v.length; i += 1) {
      const a = v[i - 1].clone();
      const b = v[i].clone();
      const cut = 0.16;
      const dir = b.clone().sub(a);
      const len = dir.length();
      dir.normalize();
      if (i > 1) a.addScaledVector(dir, Math.min(cut, len / 2));
      const c = i < v.length - 1 ? b.clone().addScaledVector(dir, -Math.min(cut, len / 2)) : b;
      curve.add(new THREE.LineCurve3(a, c));
      if (i < v.length - 1) {
        const next = v[i + 1].clone().sub(b);
        const nl = next.length();
        curve.add(new THREE.QuadraticBezierCurve3(c, b, b.clone().addScaledVector(next.normalize(), Math.min(cut, nl / 2))));
      }
    }
    return new THREE.TubeGeometry(curve as unknown as THREE.Curve<THREE.Vector3>, Math.max(24, path.length * 16), radius, 8);
  }, [path, radius]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh geometry={geometry} material={material(mat, tint)} castShadow />;
}

export { Halo };
