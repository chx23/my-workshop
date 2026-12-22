import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { registerCaption, type Caption } from './labels.ts';
import { stageBridge } from './stageBridge.ts';
import { Grid, Line, RoundedBox } from '@react-three/drei';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import * as THREE from 'three';
import { sfx } from '../audio/sfx.ts';
import { useFxFlags as useFlags } from './fxStore.ts';
import { circuitTexture } from './textures.ts';

export type V3 = readonly [number, number, number];

/* ---------------- palette (mirror of theme.css for WebGL) ---------------- */

export const COLORS = {
  wafer: '#070816',
  oxide: '#101528',
  oxide2: '#1c2539',
  ink: '#edf1f7',
  ink2: '#b9c5d5',
  ink3: '#919fb8',
  gold: '#f5c451',
  cyan: '#57e3f0',
  violet: '#a285ff',
  coral: '#ff6b81',
  green: '#6ef0a6',
  bit0: '#2a2f5a',
  world: {
    bits: '#f5c451',
    logic: '#57e3f0',
    cpu: '#ff9a4d',
    compiler: '#a285ff',
    os: '#6ef0a6',
    algo: '#5aa9ff',
    ai: '#ff6fcf',
    theory: '#e8e4ff',
  },
} as const;

/** Emissive colour boosted above 1 so it blooms on the high tier. */
export function glowColor(hex: string, strength = 2.2): THREE.Color {
  return new THREE.Color(hex).multiplyScalar(strength);
}

/* ---------------- Starfield ---------------- */

export function Starfield({ count = 1200, radius = 140 }: { count?: number; radius?: number }) {
  const geom = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    let seed = 7;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const palette = [new THREE.Color('#b9c5d5'), new THREE.Color('#57e3f0'), new THREE.Color('#a285ff'), new THREE.Color('#f5c451')];
    for (let i = 0; i < count; i += 1) {
      const u = rnd() * 2 - 1;
      const th = rnd() * Math.PI * 2;
      const r = radius * (0.55 + rnd() * 0.45);
      const s = Math.sqrt(1 - u * u);
      pos.set([r * s * Math.cos(th), r * u * 0.6 + 10, r * s * Math.sin(th)], i * 3);
      const c = palette[Math.floor(rnd() * (rnd() > 0.85 ? 4 : 1))];
      col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  }, [count, radius]);
  const ref = useRef<THREE.Points>(null);
  useFrame((_, dt) => {
    if (ref.current) ref.current.rotation.y += dt * 0.006;
  });
  return (
    <points ref={ref} geometry={geom}>
      <pointsMaterial size={0.35} sizeAttenuation vertexColors transparent opacity={0.8} depthWrite={false} />
    </points>
  );
}

/* ---------------- Floor ---------------- */

// Own the reflection target explicitly. Repeated route changes must release
// the off-screen textures and geometry even when the renderer stays alive.
export function Reflection({ size, y }: { size: number; y: number }) {
  const plane = useMemo(() => new Reflector(new THREE.PlaneGeometry(size, size), {
    color: 0x384052, textureWidth: 512, textureHeight: 512, multisample: 0, clipBias: 0.002,
  }), [size]);
  useEffect(() => () => { plane.dispose(); plane.geometry.dispose(); }, [plane]);
  return <primitive object={plane} position={[0, y, 0]} rotation={[-Math.PI / 2, 0, 0]} />;
}

export function DieFloor({ size = 60, y = 0, color = COLORS.ink3 }: { size?: number; y?: number; color?: string }) {
  const { reflections } = useFlags();
  return (
    <group>
      {reflections && <Reflection size={size * 2.4} y={y - 0.04} />}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, y - 0.02, 0]} receiveShadow renderOrder={-1}>
        <planeGeometry args={[size * 2.4, size * 2.4]} />
        <meshStandardMaterial color={COLORS.wafer} roughness={0.69} metalness={0.48} envMapIntensity={0.24}
          transparent={reflections} opacity={reflections ? 0.64 : 1} />
      </mesh>
      <Grid
        position={[0, y, 0]}
        args={[size, size]}
        cellSize={1}
        cellThickness={0.5}
        cellColor="#151938"
        sectionSize={4}
        sectionThickness={0.9}
        sectionColor={new THREE.Color(color).lerp(new THREE.Color('#141838'), 0.72)}
        fadeDistance={size * 0.7}
        fadeStrength={1.4}
        infiniteGrid={false}
      />
    </group>
  );
}

/* ---------------- Label (DOM, so Chinese text renders crisply) ---------------- */

export function Label({
  position,
  children,
  tone = 'default',
  size = 'md',
  className,
  onClick,
}: {
  position: V3;
  children: ReactNode;
  tone?: 'default' | 'accent' | 'dim' | 'gold' | 'cyan' | 'coral' | 'green' | 'violet';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  onClick?: () => void;
}) {
  const { gl, camera, size: viewport } = useThree();
  const anchor = useRef<THREE.Group>(null);
  const caption = useRef<Caption | null>(null);
  const root = useRef<Root | null>(null);
  const v = useMemo(() => new THREE.Vector3(), []);
  const render = useRef<() => void>(() => undefined);

  render.current = () => {
    const el = caption.current?.el;
    if (!el || !root.current) return;
    caption.current!.rank = onClick ? 3 : size === 'lg' || tone === 'coral' ? 2 : tone === 'dim' ? 0 : 1;
    el.style.pointerEvents = onClick ? 'auto' : 'none';
    root.current.render(
      <div className={['s-label', `s-label--${tone}`, `s-label--${size}`, className ?? ''].filter(Boolean).join(' ')} onClick={onClick} role={onClick ? 'button' : undefined}>
        {children}
      </div>
    );
  };

  useLayoutEffect(() => {
    const el = document.createElement('div');
    el.style.cssText = 'position:absolute;top:0;left:0;width:max-content;visibility:hidden;';
    (gl.domElement.parentNode as HTMLElement | null)?.appendChild(el);
    const r = createRoot(el);
    const handle = registerCaption(el);
    caption.current = handle.item;
    root.current = r;
    render.current();
    return () => {
      handle.release();
      caption.current = null;
      root.current = null;
      // Unmount outside React's commit phase (avoids the React 19 sync-unmount warning).
      window.setTimeout(() => {
        r.unmount();
        el.remove();
      }, 0);
    };
  }, [gl]);

  useLayoutEffect(() => {
    render.current();
  });

  useFrame(() => {
    const g = anchor.current;
    const el = caption.current?.el;
    if (!g || !el) return;
    g.getWorldPosition(v);
    v.project(camera);
    const label = caption.current!;
    label.x = (v.x * 0.5 + 0.5) * viewport.width;
    label.y = (-v.y * 0.5 + 0.5) * viewport.height;
    label.z = v.z;
  });

  return <group ref={anchor} position={[...position]} />;
}

/* ---------------- Chip block: rounded slab with glowing rim ---------------- */

export function ChipBlock({
  position,
  size,
  color,
  glow = 0,
  opacity = 1,
  onClick,
  onPointerOver,
  onPointerOut,
  children,
}: {
  position: V3;
  size: V3;
  color: string;
  /** 0..1 rim/emissive intensity. */
  glow?: number;
  opacity?: number;
  onClick?: (e: ThreeEvent<MouseEvent>) => void;
  onPointerOver?: (e: ThreeEvent<PointerEvent>) => void;
  onPointerOut?: (e: ThreeEvent<PointerEvent>) => void;
  children?: ReactNode;
}) {
  const edges = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(size[0], size[1], size[2])), [size[0], size[1], size[2]]);
  useEffect(() => () => edges.dispose(), [edges]);
  const emissive = useMemo(() => new THREE.Color(color), [color]);
  const traces = useMemo(() => circuitTexture('block'), []);
  const { shadows } = useFlags();
  const [hover, setHover] = useState(false);
  const lift = useRef<THREE.Group>(null);
  const interactive = Boolean(onClick);
  useEffect(
    () => () => {
      if (interactive) document.body.style.cursor = '';
    },
    [interactive]
  );
  useFrame((_, dt) => {
    const g = lift.current;
    if (!g) return;
    const target = interactive && hover ? Math.min(0.12, size[1] * 0.25) : 0;
    g.position.y += (target - g.position.y) * Math.min(1, dt * 14);
  });
  return (
    <group position={[...position]}>
      <group ref={lift}>
        <RoundedBox
          args={[size[0], size[1], size[2]]}
          radius={Math.min(0.12, size[1] / 3)}
          smoothness={3}
          castShadow={shadows && opacity > 0.6}
          receiveShadow={shadows}
          onClick={onClick}
          onPointerOver={(e) => {
            if (interactive) {
              e.stopPropagation();
              setHover(true);
              document.body.style.cursor = 'pointer';
              sfx('hover');
            }
            onPointerOver?.(e);
          }}
          onPointerOut={(e) => {
            if (interactive) {
              setHover(false);
              document.body.style.cursor = '';
            }
            onPointerOut?.(e);
          }}
        >
          <meshPhysicalMaterial
            color="#283445"
            emissive={emissive}
            emissiveMap={traces}
            emissiveIntensity={(0.1 + glow * 0.7) * (hover && interactive ? 1.35 : 1)}
            metalness={0.78}
            roughness={0.33}
            clearcoat={1}
            clearcoatRoughness={0.14}
            envMapIntensity={1.1}
            transparent={opacity < 1}
            opacity={opacity}
          />
        </RoundedBox>
        <lineSegments geometry={edges}>
          <lineBasicMaterial color={glowColor(color, 0.6 + glow * 2 + (hover && interactive ? 0.8 : 0))} transparent opacity={0.26 + glow * 0.63} toneMapped={false} />
        </lineSegments>
        {children}
      </group>
    </group>
  );
}

/* ---------------- Glow line & flowing path ---------------- */

export function GlowLine({
  points,
  color = COLORS.cyan,
  width = 2,
  intensity = 1,
  dashed,
  opacity = 1,
}: {
  points: readonly V3[];
  color?: string;
  width?: number;
  intensity?: number;
  dashed?: boolean;
  opacity?: number;
}) {
  const col = useMemo(() => glowColor(color, 0.8 + intensity * 1.6), [color, intensity]);
  return (
    <Line
      points={points.map((p) => [...p] as [number, number, number])}
      color={col}
      lineWidth={width}
      dashed={dashed}
      dashSize={0.3}
      gapSize={0.2}
      transparent
      opacity={opacity}
      toneMapped={false}
    />
  );
}

/** Returns a smooth curve through the given points (Catmull-Rom, or polyline when `sharp`). */
export function makeCurve(points: readonly V3[], sharp = false): THREE.Curve<THREE.Vector3> {
  const v = points.map((p) => new THREE.Vector3(...p));
  if (sharp || v.length === 2) {
    const path = new THREE.CurvePath<THREE.Vector3>();
    for (let i = 0; i < v.length - 1; i += 1) path.add(new THREE.LineCurve3(v[i], v[i + 1]));
    return path;
  }
  return new THREE.CatmullRomCurve3(v, false, 'centripetal');
}

/**
 * A light tube along a path. When `active`, glowing packets stream along it in the
 * direction of the path; otherwise it rests as a dim conduit.
 */
const FLOW_VERT = /* glsl */ `
varying vec2 vUv;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const FLOW_FRAG = /* glsl */ `
uniform vec3 uColor; uniform float uTime; uniform float uActive; uniform float uLength; uniform float uOpacity;
varying vec2 vUv;
#include <fog_pars_fragment>
void main() {
  // energy bands travelling along the conduit (uv.x runs along the path)
  float s = vUv.x * uLength;
  float band = pow(0.5 + 0.5 * sin((s * 2.2 - uTime * 5.0)), 6.0);
  float fine = 0.5 + 0.5 * sin(s * 14.0 - uTime * 11.0);
  // brighter rim, darker core reads as a glass tube with light inside
  float rim = pow(abs(sin(vUv.y * 3.14159)), 0.6);
  float idle = 0.22 + 0.08 * fine;
  float live = 0.55 + 1.6 * band + 0.25 * fine;
  vec3 col = uColor * mix(idle, live, uActive) * mix(0.75, 1.0, rim);
  gl_FragColor = vec4(col, mix(0.55, 0.95, uActive) * uOpacity);
  #include <fog_fragment>
}`;

/**
 * A light tube along a path. When `active`, energy bands and glowing packets stream along it in
 * the direction of the path; otherwise it rests as a dim, faintly shimmering conduit.
 */
export function FlowPath({
  points,
  color = COLORS.cyan,
  active = false,
  radius = 0.05,
  speed = 1,
  packets = 3,
  sharp = true,
  label,
}: {
  points: readonly V3[];
  color?: string;
  active?: boolean;
  radius?: number;
  speed?: number;
  packets?: number;
  sharp?: boolean;
  label?: ReactNode;
}) {
  const curve = useMemo(() => makeCurve(points, sharp), [points, sharp]);
  const tube = useMemo(() => new THREE.TubeGeometry(curve, Math.max(16, points.length * 24), radius, 8, false), [curve, radius, points.length]);
  useEffect(() => () => tube.dispose(), [tube]);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: FLOW_VERT,
        fragmentShader: FLOW_FRAG,
        transparent: true,
        depthWrite: false,
        fog: true,
        toneMapped: false,
        uniforms: THREE.UniformsUtils.merge([
          THREE.UniformsLib.fog,
          { uColor: { value: new THREE.Color() }, uTime: { value: 0 }, uActive: { value: 0 }, uLength: { value: 1 }, uOpacity: { value: 1 } },
        ]),
      }),
    []
  );
  useEffect(() => () => mat.dispose(), [mat]);
  mat.uniforms.uColor.value.set(color).multiplyScalar(1.4);
  mat.uniforms.uLength.value = curve.getLength();
  const activeT = useRef(active ? 1 : 0);
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  const t0 = useRef(0);
  useFrame((_, dt) => {
    if (stageBridge.motionReduced()) dt = 0;
    activeT.current += ((active ? 1 : 0) - activeT.current) * (dt === 0 ? 1 : Math.min(1, dt * 6));
    mat.uniforms.uActive.value = activeT.current;
    mat.uniforms.uTime.value += dt * speed;
    t0.current = (t0.current + dt * 0.45 * speed) % 1;
    refs.current.forEach((m, i) => {
      if (!m) return;
      const u = (t0.current + i / packets) % 1;
      m.position.copy(curve.getPointAt(u));
      m.visible = active;
    });
  });
  const mid = useMemo(() => curve.getPointAt(0.5), [curve]);
  return (
    <group>
      <mesh geometry={tube} material={mat} />
      {Array.from({ length: packets }, (_, i) => (
        <mesh key={i} ref={(m) => (refs.current[i] = m)} visible={false}>
          <sphereGeometry args={[radius * 2.6, 12, 12]} />
          <meshBasicMaterial color={glowColor(color, 3)} toneMapped={false} />
        </mesh>
      ))}
      {label ? (
        <Label position={[mid.x, mid.y + 0.35, mid.z]} size="sm" tone={active ? 'accent' : 'dim'}>
          {label}
        </Label>
      ) : null}
    </group>
  );
}

const TRAIL = 7;

/** A single packet that travels from `from` to `to` once whenever `trigger` changes, trailing a
 * short comet tail and throwing sparks when it lands. */
export function Packet({ from, to, trigger, color = COLORS.gold, duration = 0.7, size = 0.14, arc = 0.6 }: {
  from: V3;
  to: V3;
  trigger: unknown;
  color?: string;
  duration?: number;
  size?: number;
  arc?: number;
}) {
  const ref = useRef<THREE.Mesh>(null);
  const tail = useRef<(THREE.Mesh | null)[]>([]);
  const t = useRef(1);
  const [landed, setLanded] = useState(0);
  const curve = useMemo(() => {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const m = a.clone().lerp(b, 0.5).add(new THREE.Vector3(0, arc + a.distanceTo(b) * 0.12, 0));
    return new THREE.QuadraticBezierCurve3(a, m, b);
  }, [from[0], from[1], from[2], to[0], to[1], to[2], arc]);
  useLayoutEffect(() => {
    t.current = 0;
  }, [trigger]);
  useFrame((_, dt) => {
    const m = ref.current;
    if (!m) return;
    if (t.current >= 1) {
      m.visible = false;
      tail.current.forEach((g) => g && (g.visible = false));
      return;
    }
    t.current = Math.min(1, t.current + dt / duration);
    m.visible = true;
    m.position.copy(curve.getPoint(t.current));
    tail.current.forEach((g, i) => {
      if (!g) return;
      const u = t.current - (i + 1) * 0.035;
      g.visible = u > 0;
      if (u > 0) g.position.copy(curve.getPoint(u));
    });
    if (t.current >= 1) {
      setLanded((n) => n + 1);
      sfx('pluck');
    }
  });
  return (
    <group>
      <mesh ref={ref} visible={false}>
        <sphereGeometry args={[size, 14, 14]} />
        <meshBasicMaterial color={glowColor(color, 3)} toneMapped={false} />
      </mesh>
      {Array.from({ length: TRAIL }, (_, i) => (
        <mesh key={i} ref={(g) => (tail.current[i] = g)} visible={false} scale={1 - (i + 1) / (TRAIL + 2)}>
          <sphereGeometry args={[size * 0.8, 8, 8]} />
          <meshBasicMaterial color={glowColor(color, 2.2)} transparent opacity={0.55 * (1 - i / TRAIL)} toneMapped={false} depthWrite={false} />
        </mesh>
      ))}
      {landed > 0 ? <Burst position={to} color={color} trigger={landed} count={14} speed={2.2} size={size * 0.6} /> : null}
    </group>
  );
}

/* ---------------- Burst: a one-shot spray of sparks ---------------- */

export function Burst({
  position,
  color = COLORS.gold,
  trigger,
  count = 40,
  speed = 4,
  size = 0.08,
  life = 0.9,
  gravity = 3,
}: {
  position: V3;
  color?: string;
  trigger: unknown;
  count?: number;
  speed?: number;
  size?: number;
  life?: number;
  gravity?: number;
}) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const t = useRef(life);
  const vel = useMemo(() => {
    const v: THREE.Vector3[] = [];
    for (let i = 0; i < count; i += 1) {
      const th = Math.random() * Math.PI * 2;
      const up = 0.35 + Math.random() * 0.65;
      const r = Math.sqrt(1 - up * up);
      v.push(new THREE.Vector3(Math.cos(th) * r, up, Math.sin(th) * r).multiplyScalar(speed * (0.4 + Math.random() * 0.6)));
    }
    return v;
    // new directions for every trigger
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count, speed, trigger]);
  useLayoutEffect(() => {
    t.current = 0;
  }, [trigger]);
  const m4 = useMemo(() => new THREE.Matrix4(), []);
  const p = useMemo(() => new THREE.Vector3(), []);
  const q = useMemo(() => new THREE.Quaternion(), []);
  const sc = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, dt) => {
    const im = mesh.current;
    if (!im) return;
    if (t.current >= life) {
      im.visible = false;
      return;
    }
    t.current = Math.min(life, t.current + dt);
    const k = t.current;
    const fade = 1 - k / life;
    im.visible = true;
    vel.forEach((v, i) => {
      p.set(position[0] + v.x * k, position[1] + v.y * k - 0.5 * gravity * k * k, position[2] + v.z * k);
      sc.setScalar(size * (0.4 + fade));
      im.setMatrixAt(i, m4.compose(p, q, sc));
    });
    im.instanceMatrix.needsUpdate = true;
    (im.material as THREE.MeshBasicMaterial).opacity = fade;
  });
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, count]} visible={false} frustumCulled={false}>
      <octahedronGeometry args={[1, 0]} />
      <meshBasicMaterial color={glowColor(color, 3)} transparent toneMapped={false} depthWrite={false} blending={THREE.AdditiveBlending} />
    </instancedMesh>
  );
}

/* ---------------- Pulse ring ---------------- */

export function PulseRing({ position, color = COLORS.gold, radius = 1, trigger, loop }: { position: V3; color?: string; radius?: number; trigger?: unknown; loop?: number }) {
  const ref = useRef<THREE.Mesh>(null);
  const t = useRef(1);
  useLayoutEffect(() => {
    t.current = 0;
  }, [trigger]);
  useFrame((_, dt) => {
    const m = ref.current;
    if (!m) return;
    t.current = Math.min(1, t.current + dt * 1.4);
    if (stageBridge.motionReduced()) t.current = loop ? 0.5 : 1;
    if (loop && t.current >= 1) t.current -= 1;
    const s = 0.4 + t.current * 1.4;
    m.scale.set(s * radius, s * radius, 1);
    (m.material as THREE.MeshBasicMaterial).opacity = (1 - t.current) * 0.9;
    m.visible = t.current < 1;
  });
  return (
    <mesh ref={ref} position={[...position]} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
      <ringGeometry args={[0.9, 1, 48]} />
      <meshBasicMaterial color={glowColor(color, 2.5)} transparent toneMapped={false} side={THREE.DoubleSide} />
    </mesh>
  );
}

/* ---------------- Instanced cells (memory grids, bars, voxels) ---------------- */

export interface CellSpec {
  readonly position: V3;
  readonly scale?: V3;
  readonly color: string;
}

/**
 * Renders many small boxes in one draw call. `cells` may change every frame; colours and
 * transforms are re-uploaded only when the array identity changes.
 */
export function InstancedCells({ cells, size = 0.9, emissive = 0.6, onPick }: { cells: readonly CellSpec[]; size?: number; emissive?: number; onPick?: (index: number) => void }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const capacity = Math.max(1, cells.length);
  const { shadows } = useFlags();
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const c = new THREE.Color();
    cells.forEach((cell, i) => {
      const s = cell.scale ?? [1, 1, 1];
      m.compose(new THREE.Vector3(...cell.position), q, new THREE.Vector3(s[0] * size, s[1] * size, s[2] * size));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c.set(cell.color));
    });
    mesh.count = cells.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [cells, size]);
  useEffect(
    () => () => {
      if (onPick) document.body.style.cursor = '';
    },
    [onPick]
  );
  return (
    <instancedMesh
      ref={ref}
      args={[undefined, undefined, capacity]}
      castShadow={shadows && cells.length <= 1500}
      receiveShadow={shadows && cells.length <= 1500}
      onClick={onPick ? (e) => (e.stopPropagation(), e.instanceId !== undefined && onPick(e.instanceId)) : undefined}
      onPointerOver={onPick ? () => (document.body.style.cursor = 'pointer') : undefined}
      onPointerOut={onPick ? () => (document.body.style.cursor = '') : undefined}
    >
      <boxGeometry args={[1, 1, 1]} />
      {/* instance colours drive both albedo and glow */}
      <InstanceGlow strength={emissive} />
    </instancedMesh>
  );
}

/**
 * Makes instance colours emissive by patching the standard material shader. (Until v4 the
 * patch tested a vertex-only define and never ran; it now does, scaled down so grids keep the
 * brightness they were tuned at.)
 */
function InstanceGlow({ strength }: { strength: number }) {
  return (
    <meshStandardMaterial
      key={strength}
      attach="material"
      metalness={0.3}
      roughness={0.42}
      envMapIntensity={0.3}
      toneMapped={false}
      onBeforeCompile={(shader) => {
        shader.uniforms.uGlow = { value: strength * 0.14 };
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform float uGlow;')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )\ntotalEmissiveRadiance += vColor.rgb * uGlow;\n#endif');
      }}
    />
  );
}

/* ---------------- helpers ---------------- */

export function lerpColor(a: string, b: string, t: number): string {
  return `#${new THREE.Color(a).lerp(new THREE.Color(b), Math.max(0, Math.min(1, t))).getHexString()}`;
}

export function bitColor(on: boolean): string {
  return on ? COLORS.gold : COLORS.bit0;
}
