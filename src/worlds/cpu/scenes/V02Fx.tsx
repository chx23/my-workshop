import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { COLORS, glowColor, makeCurve, type V3 } from '../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import type { V8State } from '../engine/v8.ts';
import { usePassClock } from './fx.tsx';
import { damp } from './sceneMath.ts';
import { cellHeight, pillarHeight, V8_MEM_CELL, V8_PC_POS, v8MemPos, v8RegPos } from './V8Scene.tsx';

/*
 * V02 逐拍追踪 extras: the execution trail (a light band over the instruction bytes already run,
 * replayed head-first when the level is passed) and the floating marker over the location the
 * player predicts will change.
 */

const TRAIL_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const TRAIL_FRAG = /* glsl */ `
uniform vec3 uColor; uniform vec3 uHeadColor; uniform float uReveal; uniform float uHead; uniform float uBase;
uniform float uOpacity; uniform float uTime; uniform float uLength;
varying vec2 vUv;
void main() {
  if (vUv.x > uReveal) discard;
  float s = vUv.x * uLength;
  float behind = (uReveal - vUv.x) * uLength;
  float head = exp(-behind * behind * 2.5) * uHead;
  float flow = 0.5 + 0.5 * sin(s * 3.0 - uTime * 3.5);
  float rim = pow(abs(sin(vUv.y * 3.14159)), 0.7);
  vec3 col = uColor * uBase * (0.75 + 0.35 * flow) + uHeadColor * head * 2.4;
  gl_FragColor = vec4(col * mix(0.7, 1.0, rim), uOpacity);
}`;

/** Centre of the two-byte instruction at `pc`, lifted just above its memory cells. */
function instrPoint(pc: number, mem: readonly number[] | null, lift: number): V3 {
  const [x, , z] = v8MemPos(pc);
  const h = Math.max(cellHeight(mem ? mem[pc] : 0), cellHeight(mem ? mem[(pc + 1) & 0xff] : 0));
  return [x + V8_MEM_CELL / 2, h + lift, z];
}

/** Trail points over the executed instructions; jumps arc over the grid. */
export function trailPoints(pcs: readonly number[], mem: readonly number[] | null): V3[] {
  const out: V3[] = [];
  pcs.forEach((pc, i) => {
    const p = instrPoint(pc, mem, 0.16);
    if (i > 0 && pc !== ((pcs[i - 1] + 2) & 0xff)) {
      const q = out[out.length - 1];
      out.push([(q[0] + p[0]) / 2, Math.max(q[1], p[1]) + 0.8, (q[2] + p[2]) / 2]);
    }
    out.push(p);
  });
  return out;
}

const PARK: V3[] = [
  [0, -4, 0],
  [0.01, -4, 0],
];

export function ExecutionTrail({ pcs, machine, passed }: { pcs: readonly number[]; machine: V8State | null; passed: boolean }) {
  const pts = useMemo(() => {
    const p = trailPoints(pcs, machine?.mem ?? null);
    return p.length >= 2 ? p : null;
  }, [pcs, machine]);
  const curve = useMemo(() => makeCurve(pts ?? PARK, false), [pts]);
  const geo = useMemo(() => new THREE.TubeGeometry(curve, Math.max(24, (pts?.length ?? 2) * 18), 0.065, 8, false), [curve, pts]);
  useEffect(() => () => geo.dispose(), [geo]);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: TRAIL_VERT,
        fragmentShader: TRAIL_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        uniforms: {
          uColor: { value: new THREE.Color(COLORS.cyan).multiplyScalar(1.2) },
          uHeadColor: { value: glowColor(COLORS.gold, 1.6) },
          uReveal: { value: 1 },
          uHead: { value: 0 },
          uBase: { value: 0.4 },
          uOpacity: { value: 0 },
          uTime: { value: 0 },
          uLength: { value: 1 },
        },
      }),
    []
  );
  useEffect(() => () => mat.dispose(), [mat]);
  mat.uniforms.uLength.value = curve.getLength();
  const clock = usePassClock(passed);
  const replay = Math.max(1.6, (pts?.length ?? 2) * 0.16);
  useFrame((_, dt) => {
    const u = mat.uniforms;
    if (!stageBridge.motionReduced()) u.uTime.value += dt;
    const t = clock.current;
    const reduced = stageBridge.motionReduced();
    let reveal = 1;
    let head = 0;
    let base = 0.5;
    if (t >= 0 && !reduced) {
      const k = Math.min(1, t / replay);
      reveal = 1 - (1 - k) * (1 - k);
      head = t < replay + 0.6 ? Math.min(1, (replay + 0.6 - t) / 0.6) : 0;
      base = 0.45 + 0.6 * Math.min(1, t / replay);
    } else if (t >= 0) base = 1;
    u.uReveal.value = reveal;
    u.uHead.value = head;
    u.uBase.value = damp(u.uBase.value, base, 6, dt);
    u.uOpacity.value = damp(u.uOpacity.value, pts ? 0.9 : 0, 5, dt);
  });
  return <mesh geometry={geo} material={mat} renderOrder={2} />;
}

export type PickedDest = { readonly kind: 'reg'; readonly index: number } | { readonly kind: 'mem'; readonly addr: number } | { readonly kind: 'jump' } | { readonly kind: 'halt' };

function markerTarget(dest: PickedDest, m: V8State | null): V3 | null {
  if (dest.kind === 'reg') {
    const [x, , z] = v8RegPos(dest.index);
    return [x, pillarHeight(m ? m.regs[dest.index] : 0) + 0.85, z];
  }
  if (dest.kind === 'mem') {
    const [x, , z] = v8MemPos(dest.addr);
    return [x, cellHeight(m ? m.mem[dest.addr] : 0) + 0.55, z];
  }
  if (dest.kind === 'jump') return [V8_PC_POS[0], 1.75, V8_PC_POS[2]];
  return null;
}

/** A gold chevron hovering over the predicted destination; glides between picks. */
export function DestMarker({ dest, machine, visible }: { dest: PickedDest; machine: V8State | null; visible: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const target = markerTarget(dest, machine);
  const goal = useRef(new THREE.Vector3());
  const shown = useRef(0);
  const placed = useRef(false);
  useFrame((state, dt) => {
    const g = ref.current;
    if (!g) return;
    const on = visible && target !== null;
    if (target) goal.current.set(target[0], target[1], target[2]);
    const reduced = stageBridge.motionReduced();
    if (!placed.current || reduced) {
      g.position.copy(goal.current);
      placed.current = target !== null;
    } else {
      g.position.x = damp(g.position.x, goal.current.x, 10, dt);
      g.position.z = damp(g.position.z, goal.current.z, 10, dt);
      g.position.y = damp(g.position.y, goal.current.y + (reduced ? 0 : Math.sin(state.clock.elapsedTime * 2.4) * 0.06), 10, dt);
    }
    shown.current = damp(shown.current, on ? 1 : 0, 9, dt);
    g.scale.setScalar(Math.max(0.0001, shown.current));
    g.rotation.y += dt * (reduced ? 0 : 1.2);
  });
  return (
    <group ref={ref}>
      <mesh rotation={[Math.PI, 0, 0]}>
        <coneGeometry args={[0.16, 0.3, 4]} />
        <meshBasicMaterial color={glowColor(COLORS.gold, 2.2)} toneMapped={false} />
      </mesh>
      <mesh position={[0, -0.28, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.2, 0.25, 32]} />
        <meshBasicMaterial color={glowColor(COLORS.gold, 1.8)} toneMapped={false} transparent opacity={0.7} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
    </group>
  );
}
