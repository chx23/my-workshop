import { Grid, Line, RoundedBox } from '@react-three/drei';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import * as THREE from 'three';

export type V3 = readonly [number, number, number];

/* ---------------- palette (mirror of theme.css for WebGL) ---------------- */

export const COLORS = {
  wafer: '#070816',
  oxide: '#0e1129',
  oxide2: '#161a3a',
  ink: '#eaedff',
  ink2: '#a8aedb',
  ink3: '#6d73a3',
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
    const palette = [new THREE.Color('#a8aedb'), new THREE.Color('#57e3f0'), new THREE.Color('#a285ff'), new THREE.Color('#f5c451')];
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

export function DieFloor({ size = 60, y = 0, color = COLORS.ink3 }: { size?: number; y?: number; color?: string }) {
  return (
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
  const elRef = useRef<HTMLDivElement | null>(null);
  const root = useRef<Root | null>(null);
  const v = useMemo(() => new THREE.Vector3(), []);
  const render = useRef<() => void>(() => undefined);

  render.current = () => {
    const el = elRef.current;
    if (!el || !root.current) return;
    el.style.pointerEvents = onClick ? 'auto' : 'none';
    root.current.render(
      <div className={['s-label', `s-label--${tone}`, `s-label--${size}`, className ?? ''].filter(Boolean).join(' ')} onClick={onClick} role={onClick ? 'button' : undefined}>
        {children}
      </div>
    );
  };

  useLayoutEffect(() => {
    const el = document.createElement('div');
    el.style.cssText = 'position:absolute;top:0;left:0;will-change:transform;display:none;';
    (gl.domElement.parentNode as HTMLElement | null)?.appendChild(el);
    const r = createRoot(el);
    elRef.current = el;
    root.current = r;
    render.current();
    return () => {
      elRef.current = null;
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
    const el = elRef.current;
    if (!g || !el) return;
    g.getWorldPosition(v);
    v.project(camera);
    const hidden = v.z > 1 || v.z < -1;
    el.style.display = hidden ? 'none' : '';
    if (hidden) return;
    const x = (v.x * 0.5 + 0.5) * viewport.width;
    const y = (-v.y * 0.5 + 0.5) * viewport.height;
    el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`;
    el.style.zIndex = String(Math.round((1 - v.z) * 1000));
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
  const emissive = useMemo(() => new THREE.Color(color), [color]);
  return (
    <group position={[...position]}>
      <RoundedBox
        args={[size[0], size[1], size[2]]}
        radius={Math.min(0.12, size[1] / 3)}
        smoothness={3}
        onClick={onClick}
        onPointerOver={onPointerOver}
        onPointerOut={onPointerOut}
      >
        <meshStandardMaterial
          color={COLORS.oxide2}
          emissive={emissive}
          emissiveIntensity={0.08 + glow * 0.55}
          metalness={0.55}
          roughness={0.38}
          transparent={opacity < 1}
          opacity={opacity}
        />
      </RoundedBox>
      <lineSegments geometry={edges}>
        <lineBasicMaterial color={glowColor(color, 0.6 + glow * 2)} transparent opacity={0.35 + glow * 0.65} toneMapped={false} />
      </lineSegments>
      {children}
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
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  const t0 = useRef(0);
  useFrame((_, dt) => {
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
      <mesh geometry={tube}>
        <meshBasicMaterial color={active ? glowColor(color, 1.4) : new THREE.Color(color).multiplyScalar(0.28)} toneMapped={false} transparent opacity={active ? 0.95 : 0.55} />
      </mesh>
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

/** A single packet that travels from `from` to `to` once whenever `trigger` changes. */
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
  const t = useRef(1);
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
      return;
    }
    t.current = Math.min(1, t.current + dt / duration);
    m.visible = true;
    m.position.copy(curve.getPoint(t.current));
  });
  return (
    <mesh ref={ref} visible={false}>
      <sphereGeometry args={[size, 14, 14]} />
      <meshBasicMaterial color={glowColor(color, 3)} toneMapped={false} />
    </mesh>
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
  return (
    <instancedMesh
      ref={ref}
      args={[undefined, undefined, capacity]}
      onClick={onPick ? (e) => (e.stopPropagation(), e.instanceId !== undefined && onPick(e.instanceId)) : undefined}
    >
      <boxGeometry args={[1, 1, 1]} />
      {/* instance colours drive both albedo and glow */}
      <InstanceGlow strength={emissive} />
    </instancedMesh>
  );
}

/** Makes instance colours emissive by patching the standard material shader. */
function InstanceGlow({ strength }: { strength: number }) {
  return (
    <meshStandardMaterial
      key={strength}
      attach="material"
      metalness={0.25}
      roughness={0.45}
      toneMapped={false}
      onBeforeCompile={(shader) => {
        shader.uniforms.uGlow = { value: strength };
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform float uGlow;')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#ifdef USE_INSTANCING_COLOR\ntotalEmissiveRadiance += vColor * uGlow;\n#endif');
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
