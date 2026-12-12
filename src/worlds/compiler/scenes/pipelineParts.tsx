import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import { COLORS, glowColor, lerpColor } from '../../../platform/three/primitives.tsx';
import { CANVAS_CODE, drawWithFonts } from '../../../platform/three/canvasText.ts';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { useFxFlags } from '../../../platform/three/fxStore.ts';
import type { V3 } from './pipelineLayout.ts';
import type { PulseKind, PulseSeg } from './pipelinePulses.ts';

/* ---------------- conveyor belt: segmented rubber, steel rails, end drums ---------------- */

const SEG = 0.26;
const BELT_W = 0.6;
const DRUM_R = 0.075;
export const BELT_TOP = 0.13;

function beltTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  if (!g) return null;
  g.fillStyle = '#1c2046';
  g.fillRect(0, 0, 64, 64);
  // a raised cleat across the belt, then the seam to the next plate
  g.fillStyle = '#2b3166';
  g.fillRect(4, 0, 10, 64);
  g.fillStyle = '#0a0c20';
  g.fillRect(60, 0, 4, 64);
  g.fillStyle = '#3a4280';
  for (let y = 6; y < 64; y += 12) g.fillRect(30, y, 4, 4);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** A physical token conveyor from x0 to x1 at depth z. The surface moves only while `active`. */
export function ConveyorBelt({ x0, x1, z, active }: { x0: number; x1: number; z: number; active: boolean }) {
  const len = x1 - x0;
  const cx = (x0 + x1) / 2;
  const { shadows } = useFxFlags();
  const tex = useMemo(() => {
    const t = beltTexture();
    if (t) t.repeat.set(len / SEG, 1);
    return t;
  }, [len]);
  useEffect(() => () => tex?.dispose(), [tex]);
  const drums = useRef<(THREE.Mesh | null)[]>([]);
  const speed = useRef(0);
  const ledMat = useRef<THREE.MeshBasicMaterial>(null);
  useFrame((_, dt) => {
    const d = Math.min(dt, 0.05);
    const target = active && !stageBridge.motionReduced() ? 2.2 : 0;
    speed.current += (target - speed.current) * (1 - Math.exp(-6 * d));
    if (speed.current < 1e-3) return;
    if (tex) tex.offset.x -= (speed.current * d) / SEG;
    for (const m of drums.current) if (m) m.rotation.y -= (speed.current * d) / DRUM_R;
    if (ledMat.current) ledMat.current.opacity = 0.35 + 0.55 * Math.min(1, speed.current / 2.2);
  });
  return (
    <group>
      {/* belt surface */}
      <mesh position={[cx, BELT_TOP - 0.02, z]} receiveShadow={shadows}>
        <boxGeometry args={[len, 0.04, BELT_W]} />
        <meshPhysicalMaterial color="#8a90c8" map={tex} metalness={0.15} roughness={0.62} clearcoat={0.35} clearcoatRoughness={0.4} />
      </mesh>
      {/* bed under the belt */}
      <mesh position={[cx, 0.05, z]} receiveShadow={shadows}>
        <boxGeometry args={[len + 0.1, 0.06, BELT_W - 0.06]} />
        <meshStandardMaterial color={COLORS.oxide} metalness={0.5} roughness={0.5} />
      </mesh>
      {/* end drums, axes across the belt */}
      {[x0, x1].map((x, i) => (
        <mesh key={x} ref={(m) => void (drums.current[i] = m)} position={[x, BELT_TOP - 0.04, z]} rotation={[Math.PI / 2, 0, 0]} castShadow={shadows}>
          <cylinderGeometry args={[DRUM_R, DRUM_R, BELT_W + 0.02, 20, 1]} />
          <meshPhysicalMaterial color="#9aa0d4" metalness={0.92} roughness={0.22} clearcoat={1} clearcoatRoughness={0.1} />
        </mesh>
      ))}
      {/* steel side rails with a dim status strip */}
      {[-1, 1].map((s) => (
        <group key={s} position={[cx, BELT_TOP, z + s * (BELT_W / 2 + 0.035)]}>
          <mesh castShadow={shadows} receiveShadow={shadows}>
            <boxGeometry args={[len + 0.28, 0.12, 0.05]} />
            <meshPhysicalMaterial color="#3b4178" metalness={0.88} roughness={0.24} clearcoat={1} clearcoatRoughness={0.12} />
          </mesh>
          {s > 0 ? (
            <mesh position={[0, 0.0, 0.027]}>
              <planeGeometry args={[len, 0.022]} />
              <meshBasicMaterial ref={ledMat} color={glowColor(COLORS.world.compiler, 1.6)} transparent opacity={0.35} toneMapped={false} />
            </mesh>
          ) : null}
        </group>
      ))}
      {/* feet */}
      {[x0 + 0.25, cx, x1 - 0.25].map((x) => (
        <mesh key={x} position={[x, 0.03, z]}>
          <boxGeometry args={[0.16, 0.06, BELT_W + 0.18]} />
          <meshStandardMaterial color="#2a2f5a" metalness={0.8} roughness={0.35} />
        </mesh>
      ))}
    </group>
  );
}

/* ---------------- token wafer: a glossy disc with the token laser-etched into its face ---------------- */

const WAFER_R = 0.2;
const WAFER_T = 0.045;
/** Lean back so the etched face looks up toward the default camera. */
const WAFER_LEAN = -0.42;
export const WAFER_CENTRE_Y = BELT_TOP + 0.03 + WAFER_R * Math.cos(WAFER_LEAN);

function etchTexture(text: string): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const S = 128;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d');
  if (!g) return null;
  const draw = () => {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#000';
    g.fillRect(0, 0, S, S);
    // the cap UVs map the face rotated a quarter turn: draw a quarter turn the other way
    g.translate(S / 2, S / 2);
    g.rotate(-Math.PI / 2);
    g.strokeStyle = 'rgba(255,255,255,0.32)';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(0, 0, S * 0.43, 0, Math.PI * 2);
    g.stroke();
    let size = 62;
    g.font = `700 ${size}px ${CANVAS_CODE}`;
    const w = g.measureText(text).width;
    if (w > S * 0.66) {
      size = Math.max(22, Math.floor((size * S * 0.66) / w));
      g.font = `700 ${size}px ${CANVAS_CODE}`;
    }
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 0, size * 0.04);
  };
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  drawWithFonts([`700 62px ${CANVAS_CODE}`], text, draw, t);
  return t;
}

/** Shared disc geometry + steel rim material for every wafer on the belt. */
export function useWaferKit() {
  const kit = useMemo(
    () => ({
      disc: new THREE.CylinderGeometry(WAFER_R, WAFER_R, WAFER_T, 40, 1),
      carrier: new THREE.BoxGeometry(0.3, 0.05, 0.16),
      rim: new THREE.MeshPhysicalMaterial({ color: '#a7acd8', metalness: 0.95, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08 }),
      carrierMat: new THREE.MeshStandardMaterial({ color: '#2c3264', metalness: 0.8, roughness: 0.3 }),
    }),
    []
  );
  useEffect(
    () => () => {
      kit.disc.dispose();
      kit.carrier.dispose();
      kit.rim.dispose();
      kit.carrierMat.dispose();
    },
    [kit]
  );
  return kit;
}

export function TokenWafer({
  kit,
  position,
  text,
  color,
  hot,
  onClick,
}: {
  kit: ReturnType<typeof useWaferKit>;
  position: V3;
  text: string;
  color: string;
  hot: boolean;
  onClick: (e: ThreeEvent<MouseEvent>) => void;
}) {
  const tex = useMemo(() => etchTexture(text), [text]);
  useEffect(() => () => tex?.dispose(), [tex]);
  const { shadows } = useFxFlags();
  const [hover, setHover] = useState(false);
  const lift = useRef<THREE.Group>(null);
  const body = useMemo(() => new THREE.Color(lerpColor('#151938', color, 0.22)), [color]);
  const glow = useMemo(() => new THREE.Color(hot ? COLORS.gold : color), [hot, color]);
  const hovering = useRef(false);
  hovering.current = hover;
  useEffect(
    () => () => {
      if (hovering.current) document.body.style.cursor = '';
    },
    []
  );
  useFrame((_, dt) => {
    const g = lift.current;
    if (!g) return;
    const target = (hot ? 0.07 : 0) + (hover ? 0.05 : 0);
    g.position.y += (target - g.position.y) * (1 - Math.exp(-14 * Math.min(dt, 0.05)));
  });
  return (
    <group position={[...position]}>
      <mesh geometry={kit.carrier} material={kit.carrierMat} position={[0, BELT_TOP + 0.025 - position[1], 0]} receiveShadow={shadows} />
      <group ref={lift}>
        <group rotation={[WAFER_LEAN, 0, 0]}>
          <mesh
            geometry={kit.disc}
            rotation={[Math.PI / 2, 0, 0]}
            castShadow={shadows}
            onClick={onClick}
            onPointerOver={(e) => {
              e.stopPropagation();
              setHover(true);
              document.body.style.cursor = 'pointer';
              sfx('hover');
            }}
            onPointerOut={() => {
              setHover(false);
              document.body.style.cursor = '';
            }}
          >
            <primitive object={kit.rim} attach="material-0" />
            <meshPhysicalMaterial
              attach="material-1"
              color={body}
              metalness={0.75}
              roughness={0.2}
              clearcoat={1}
              clearcoatRoughness={0.06}
              emissive={glow}
              emissiveMap={tex}
              emissiveIntensity={(hot ? 2.4 : 1.25) * (hover ? 1.3 : 1)}
              bumpMap={tex}
              bumpScale={-1.5}
            />
            <primitive object={kit.rim} attach="material-2" />
          </mesh>
        </group>
      </group>
    </group>
  );
}

/* ---------------- light pulses running along tree edges ---------------- */

const TRAIL = 3;
const CAPACITY = 48;

/**
 * Comets that run along `segs` after `trigger` changes (never on first mount, never under reduced
 * motion). One instanced mesh with fixed capacity, mounted up front, so playing never compiles.
 */
export function EdgePulses({ segs, trigger, colors, size = 0.07, trail = TRAIL }: { segs: readonly PulseSeg[]; trigger: number; colors: Record<PulseKind, string>; size?: number; trail?: number }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const start = useRef<number | null>(null);
  const seen = useRef(trigger);
  const list = segs.slice(0, CAPACITY);
  const end = list.reduce((m, s) => Math.max(m, s.start + s.duration), 0) + 0.2;
  const m4 = useMemo(() => new THREE.Matrix4(), []);
  const p = useMemo(() => new THREE.Vector3(), []);
  const q = useMemo(() => new THREE.Quaternion(), []);
  const sc = useMemo(() => new THREE.Vector3(), []);
  const col = useMemo(() => new THREE.Color(), []);
  useLayoutEffect(() => {
    const im = mesh.current;
    if (!im) return;
    for (let i = 0; i < CAPACITY * TRAIL; i += 1) {
      const s = list[Math.floor(i / TRAIL)];
      im.setColorAt(i, col.set(s ? colors[s.kind] : '#000000'));
    }
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
  });
  useEffect(() => {
    if (seen.current === trigger) return;
    seen.current = trigger;
    if (stageBridge.motionReduced()) return;
    start.current = performance.now();
  }, [trigger]);
  useFrame(() => {
    const im = mesh.current;
    if (!im) return;
    if (start.current === null) {
      im.visible = false;
      return;
    }
    const e = (performance.now() - start.current) / 1000;
    if (e > end) {
      start.current = null;
      im.visible = false;
      return;
    }
    im.visible = true;
    for (let i = 0; i < CAPACITY; i += 1) {
      const s = list[i];
      for (let k = 0; k < TRAIL; k += 1) {
        const idx = i * TRAIL + k;
        const u = s && k < trail ? (e - s.start - k * 0.045) / s.duration : -1;
        if (u < 0 || u > 1) {
          sc.setScalar(0);
          p.set(0, -50, 0);
        } else {
          const w = u * u * (3 - 2 * u);
          p.set(s.from[0] + (s.to[0] - s.from[0]) * w, s.from[1] + (s.to[1] - s.from[1]) * w, s.from[2] + (s.to[2] - s.from[2]) * w);
          sc.setScalar(size * (1 - k * 0.28) * (0.55 + 0.45 * Math.sin(Math.PI * u)));
        }
        im.setMatrixAt(idx, m4.compose(p, q, sc));
      }
    }
    im.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, CAPACITY * TRAIL]} visible={false} frustumCulled={false}>
      <sphereGeometry args={[1, 10, 8]} />
      <meshBasicMaterial color={glowColor('#ffffff', 2.6)} transparent toneMapped={false} depthWrite={false} blending={THREE.AdditiveBlending} />
    </instancedMesh>
  );
}
