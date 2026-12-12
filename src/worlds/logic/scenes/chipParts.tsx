import { RoundedBox } from '@react-three/drei';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import { useFxFlags } from '../../../platform/three/fxStore.ts';
import { CANVAS_UI, drawWithFonts } from '../../../platform/three/canvasText.ts';
import { COLORS, type V3 } from '../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { buildTraces, fillPerTrace, type PinSpec, type TraceSpec } from './chipLayout.ts';

/*
 * Packaged parts for the chip board: an epoxy package with a laser-etched top (the etching glows
 * in the signal colour), metal leads instanced across the whole board, and metal traces with a
 * pulse running along them while they carry a 1. Pass shows drive everything through `show.t`
 * (seconds since the pass, −1 when none) so nothing mounts or compiles mid-level.
 */

export interface ShowClock {
  /** Seconds into the current power sweep; negative when nothing is playing. */
  t: number;
  /** 0 for the first sweep after the pass, then 1, 2… for the calmer repeats. */
  cycle: number;
  /** Whether powered parts keep a raised glow after their flash (the CPU stays "on"). */
  hold: boolean;
}

export type Tone = 'hi' | 'lo' | 'x' | 'bad' | 'sel';

export const TONE_COLOUR: Record<Tone, string> = {
  hi: COLORS.gold,
  lo: COLORS.ink3,
  x: COLORS.violet,
  bad: COLORS.coral,
  sel: COLORS.cyan,
};

/* ---------------- etched top: one small canvas per package ---------------- */

function etchTexture(text: string, w: number, d: number, sub?: string): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const along = d > w * 1.35; // long, narrow package: run the text along its length
  const cw = 256;
  const ch = Math.max(64, Math.min(512, Math.round(256 * (d / Math.max(0.01, w)))));
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const family = CANVAS_UI;
  const draw = () => {
    ctx.clearRect(0, 0, cw, ch);
    // inset outline + pin-1 dot, like a real package top
    ctx.strokeStyle = 'rgba(255,255,255,0.32)';
    ctx.lineWidth = 3;
    ctx.strokeRect(10, 10, cw - 20, ch - 20);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.arc(26, 26, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(cw / 2, ch / 2);
    if (along) ctx.rotate(-Math.PI / 2);
    const span = (along ? ch : cw) - 44;
    const room = (along ? cw : ch) - 30;
    let size = Math.min(room * (sub ? 0.5 : 0.62), 96);
    ctx.font = `700 ${size}px ${family}`;
    const width = ctx.measureText(text).width;
    if (width > span) {
      size = Math.max(14, (size * span) / width);
      ctx.font = `700 ${size}px ${family}`;
    }
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, sub ? -size * 0.32 : 0);
    if (sub) {
      const small = Math.max(11, size * 0.42);
      ctx.font = `500 ${small}px ${family}`;
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.fillText(sub, 0, size * 0.48);
    }
    ctx.restore();
  };
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  drawWithFonts([`700 32px ${family}`, `500 32px ${family}`], text + (sub ?? ''), draw, tex);
  return tex;
}

const tmpColour = new THREE.Color();
const flashColour = new THREE.Color('#fff4cf');
const poweredColour = new THREE.Color(COLORS.gold);

export interface ChipPackageProps {
  readonly centre: V3;
  readonly size: V3;
  /** Package body colour (epoxy / ceramic). */
  readonly body: string;
  readonly tone: Tone;
  /** Resting glow strength of the etching and body, 0..1. */
  readonly glow: number;
  readonly etch: string;
  readonly etchSub?: string;
  readonly showEtch: boolean;
  /** Pass show: seconds after the pass when this package lights up. */
  readonly powerAt: number;
  /** Big modules flash harder during the pass show. */
  readonly major: boolean;
  /** Sends a power ring across the board when this part lights (pads and big modules). */
  readonly ring: boolean;
  readonly show: ShowClock;
  readonly onPick?: () => void;
}

/** One packaged part. Hover lifts it a touch; a click (not a drag) calls `onPick`. */
export function ChipPackage({ centre, size, body, tone, glow, etch, etchSub, showEtch, powerAt, major, ring, show, onPick }: ChipPackageProps) {
  const { shadows } = useFxFlags();
  const lift = useRef<THREE.Group>(null);
  const bodyMat = useRef<THREE.MeshPhysicalMaterial>(null);
  const etchMat = useRef<THREE.MeshBasicMaterial>(null);
  const ringMesh = useRef<THREE.Mesh>(null);
  const ringMat = useRef<THREE.MeshBasicMaterial>(null);
  const [hover, setHover] = useState(false);
  const tex = useMemo(() => (showEtch ? etchTexture(etch, size[0], size[2], etchSub) : null), [showEtch, etch, etchSub, size[0], size[2]]);
  useEffect(() => () => tex?.dispose(), [tex]);
  const pickable = Boolean(onPick);
  useEffect(
    () => () => {
      if (pickable) document.body.style.cursor = '';
    },
    [pickable]
  );
  const toneColour = useMemo(() => new THREE.Color(TONE_COLOUR[tone]), [tone]);
  const state = useRef({ hover: 0 });

  useFrame((_, dt) => {
    const s = state.current;
    const k = 1 - Math.exp(-14 * dt);
    s.hover += ((hover && onPick ? 1 : 0) - s.hover) * k;
    if (lift.current) lift.current.position.y = s.hover * Math.min(0.07, size[1] * 0.2);
    let flash = 0;
    let held = 0;
    if (show.t >= 0) {
      const d = show.t - powerAt;
      flash = Math.exp(-d * d * (major ? 6 : 12)) * (major ? 1.6 : 1) * (show.cycle === 0 ? 1 : 0.45);
      if (show.hold && (d > 0 || show.cycle > 0)) held = (show.cycle > 0 ? 1 : Math.min(1, d * 2)) * (major ? 0.35 : 0.12);
    } else if (show.hold && show.cycle > 0) held = major ? 0.35 : 0.12;
    const bm = bodyMat.current;
    if (bm) {
      bm.emissive.copy(toneColour).lerp(poweredColour, Math.min(1, held * 2.5)).lerp(flashColour, Math.min(1, flash));
      bm.emissiveIntensity = 0.03 + glow * 0.14 + s.hover * 0.16 + flash * 0.8 + held * 0.6;
    }
    const rm = ringMat.current;
    if (rm && ringMesh.current) {
      const d = show.t - powerAt;
      const live = show.t >= 0 && d >= 0 && d < 1.4;
      rm.opacity = live ? Math.exp(-d * 2.4) * (show.cycle === 0 ? 0.85 : 0.35) : 0;
      ringMesh.current.scale.setScalar(live ? 0.6 + d * (major ? 2.4 : 1.6) : 0.6);
    }
    const m = etchMat.current;
    if (m) {
      tmpColour.copy(toneColour).lerp(flashColour, Math.min(1, flash * 0.8));
      m.color.copy(tmpColour).multiplyScalar(0.45 + glow * 1.25 + s.hover * 0.35 + flash * 2.2 + held * 1.4);
    }
  });

  const pick = onPick
    ? (e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        if (e.delta > 4) return; // the player was orbiting, not clicking
        onPick();
      }
    : undefined;

  const top = size[1] / 2 + 0.004;
  const reach = Math.max(size[0], size[2]) * 0.6;
  return (
    <group position={[...centre]}>
      {ring ? (
        <mesh ref={ringMesh} position={[0, 0.012 - centre[1], 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[reach * 0.9, reach, 48]} />
          <meshBasicMaterial ref={ringMat} color={poweredColour} transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
        </mesh>
      ) : null}
      <group ref={lift}>
        <RoundedBox
          args={[size[0], size[1], size[2]]}
          radius={Math.min(0.06, size[1] / 3)}
          smoothness={2}
          castShadow={shadows}
          receiveShadow={shadows}
          onClick={pick}
          onPointerOver={
            onPick
              ? (e) => {
                  e.stopPropagation();
                  setHover(true);
                  document.body.style.cursor = 'pointer';
                  sfx('hover');
                }
              : undefined
          }
          onPointerOut={
            onPick
              ? () => {
                  setHover(false);
                  document.body.style.cursor = '';
                }
              : undefined
          }
        >
          <meshPhysicalMaterial ref={bodyMat} color={body} emissive={toneColour} emissiveIntensity={0.05} metalness={major ? 0.62 : 0.25} roughness={major ? 0.27 : 0.54} clearcoat={0.67} clearcoatRoughness={0.32} envMapIntensity={0.9} />
        </RoundedBox>
        {major ? (
          <mesh position={[0, -size[1] * 0.36, 0]}>
            <boxGeometry args={[size[0] + 0.035, 0.048, size[2] + 0.035]} />
            <meshStandardMaterial metalness={0.84} roughness={0.3} color={COLORS.ink2} />
          </mesh>
        ) : null}
        {tex ? (
          <mesh position={[0, top, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1}>
            <planeGeometry args={[size[0] * 0.9, size[2] * 0.9]} />
            <meshBasicMaterial ref={etchMat} map={tex} transparent depthWrite={false} toneMapped={false} polygonOffset polygonOffsetFactor={-2} />
          </mesh>
        ) : null}
      </group>
    </group>
  );
}

/* ---------------- leads: every pin on the board in one instanced draw ---------------- */

const PIN_W = 0.05;
const PIN_T = 0.022;
const Z_AXIS = new THREE.Vector3(0, 0, 1);

export function PinField({ pins, hot }: { pins: readonly PinSpec[]; hot: readonly boolean[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  // grow in steps so adding a gate rarely rebuilds the mesh
  const capacity = Math.max(64, 2 ** Math.ceil(Math.log2(Math.max(1, pins.length))));
  const geo = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  useEffect(() => () => geo.dispose(), [geo]);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const s = new THREE.Vector3();
    const c = new THREE.Color();
    const gold = new THREE.Color(COLORS.gold);
    const steel = new THREE.Color('#8d93ae');
    pins.forEach((p, i) => {
      a.set(...p.from);
      b.set(...p.to);
      dir.subVectors(b, a);
      const len = dir.length();
      q.setFromUnitVectors(Z_AXIS, dir.normalize());
      s.set(PIN_W, PIN_T, len + PIN_T);
      m.compose(a.add(b).multiplyScalar(0.5), q, s);
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c.copy(hot[i] ? gold : steel));
    });
    mesh.count = pins.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [pins, hot, capacity]);
  return (
    <instancedMesh key={capacity} ref={ref} args={[geo, undefined, capacity]} frustumCulled={false}>
      <meshStandardMaterial color="#ffffff" metalness={0.92} roughness={0.26} envMapIntensity={1.25} />
    </instancedMesh>
  );
}

/* ---------------- traces: all wires in one lit metal mesh with an emissive signal ---------------- */

export const TRACE_STATE = { lo: 0, hi: 1, x: 2, bad: 3 } as const;

export function TraceNet({ traces, states, show, speed }: { traces: readonly TraceSpec[]; states: readonly number[]; show: ShowClock; speed: number }) {
  const geo = useMemo(() => {
    const b = buildTraces(traces, 0.002, 0.024);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(b.position, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(b.normal, 3));
    g.setAttribute('aDist', new THREE.BufferAttribute(b.dist, 1));
    g.setAttribute('aStart', new THREE.BufferAttribute(b.start, 1));
    g.setAttribute('aState', new THREE.BufferAttribute(new Float32Array(b.dist.length), 1));
    g.setIndex(new THREE.BufferAttribute(b.index, 1));
    g.computeBoundingSphere();
    return { g, ranges: b.ranges };
  }, [traces]);
  useEffect(() => () => geo.g.dispose(), [geo]);
  useLayoutEffect(() => {
    const attr = geo.g.getAttribute('aState') as THREE.BufferAttribute;
    fillPerTrace(attr.array as Float32Array, geo.ranges, states);
    attr.needsUpdate = true;
  }, [geo, states]);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPass: { value: -1 },
      uGain: { value: 1 },
      uSpeed: { value: speed },
      uMotion: { value: 1 },
      uLo: { value: new THREE.Color(COLORS.ink3) },
      uHi: { value: new THREE.Color(COLORS.gold) },
      uX: { value: new THREE.Color(COLORS.violet) },
      uBad: { value: new THREE.Color(COLORS.coral) },
      uFront: { value: new THREE.Color('#ffe7a6') },
    }),
    []
  );
  uniforms.uSpeed.value = speed;
  const mat = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({ color: '#b07a4a', metalness: 0.9, roughness: 0.32, envMapIntensity: 1.1 });
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aDist; attribute float aStart; attribute float aState;\nvarying float vDist; varying float vStart; varying float vState;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDist = aDist; vStart = aStart; vState = aState;');
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform float uTime; uniform float uPass; uniform float uGain; uniform float uSpeed; uniform float uMotion;\nuniform vec3 uLo; uniform vec3 uHi; uniform vec3 uX; uniform vec3 uBad; uniform vec3 uFront;\nvarying float vDist; varying float vStart; varying float vState;'
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
float tHi = step(0.5, vState) * step(vState, 1.5);
float tX = step(1.5, vState) * step(vState, 2.5);
float tBad = step(2.5, vState);
float tLo = 1.0 - step(0.5, vState);
// idle copper is darkened so a lit (gold) trace reads clearly as a 1
diffuseColor.rgb *= mix(vec3(0.55, 0.5, 0.52), vec3(1.25, 1.05, 0.6), tHi);`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
float band = mix(0.35, pow(0.5 + 0.5 * sin(vDist * 5.5 - uTime * 6.0), 10.0), uMotion);
vec3 sig = uLo * tLo * 0.07 + uHi * tHi * (0.42 + 1.9 * band) + uX * tX * 0.45 + uBad * tBad * (0.6 + 1.3 * band);
if (uPass >= 0.0) {
  float d = uPass - (vStart + vDist / uSpeed);
  float front = exp(-d * d * 40.0);
  float trail = d > 0.0 ? exp(-d * 1.2) * 0.55 : 0.0;
  sig += uFront * (front * 3.2 + trail) * uGain;
}
totalEmissiveRadiance += sig;`
        );
    };
    m.customProgramCacheKey = () => 'logic-trace-v1';
    return m;
  }, [uniforms]);
  useEffect(() => () => mat.dispose(), [mat]);

  useFrame((_, dt) => {
    const reduced = stageBridge.motionReduced();
    uniforms.uMotion.value = reduced ? 0 : 1;
    if (!reduced) uniforms.uTime.value += dt;
    uniforms.uPass.value = show.t;
    uniforms.uGain.value = show.cycle === 0 ? 1 : 0.5;
  });

  // Always mounted (even with no wires yet) so the shader is compiled before the first wire lands.
  return <mesh geometry={geo.g} material={mat} receiveShadow frustumCulled={false} />;
}
