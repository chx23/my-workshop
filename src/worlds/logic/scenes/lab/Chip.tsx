import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { memo, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { useHot } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import type { Signal } from '../../engine/contracts.ts';
import { NAME_H, textWidth, type PartSpot } from './boardPlan.ts';
import { useShown } from './useWave.ts';

export const CHIP_LIFT = 0.17;
export const CHIP_H = 0.4;
const TOP = CHIP_LIFT + CHIP_H;

const CORAL = '#ff6b78';

/* ---------------- flip dots: a bit you can see turn over ---------------- */

const dotGeometry = (() => {
  const g = new THREE.CylinderGeometry(0.5, 0.5, 0.12, 20);
  const n = g.getAttribute('normal');
  const colour = new Float32Array(n.count * 3);
  const [one, zero] = [new THREE.Color('#ffc13d'), new THREE.Color('#1c2226')];
  for (let i = 0; i < n.count; i += 1) (n.getY(i) > 0.5 ? one : zero).toArray(colour, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(colour, 3));
  return g;
})();
const dotMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0, emissive: '#ffb020', emissiveIntensity: 0.12 });
const wellMaterial = new THREE.MeshStandardMaterial({ color: '#0b0e10', roughness: 0.7 });
const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const P = new THREE.Vector3();
const S = new THREE.Vector3();

/**
 * A row of two-sided discs, highest bit on the left. Yellow side up is 1. They turn together when
 * the register takes a new value; an unknown bit stands on its edge.
 */
export function FlipDots({ value, bits, width, position, size }: { value: Signal | undefined; bits: number; width: number; position: V3; size?: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const pitch = Math.min(width / bits, size ?? 0.34);
  const goal = useMemo(
    () => Array.from({ length: bits }, (_, i) => (typeof value === 'number' ? ((value >> (bits - 1 - i)) & 1 ? 0 : Math.PI) : Math.PI / 2)),
    [value, bits]
  );
  const angle = useRef<number[]>([]);
  const speed = useRef<number[]>([]);
  const busy = useRef(true);
  const write = () => {
    for (let i = 0; i < bits; i += 1) {
      P.set((i - (bits - 1) / 2) * pitch, 0, 0);
      M.compose(P, Q.setFromEuler(E.set(angle.current[i], 0, 0)), S.setScalar(pitch * 0.88));
      ref.current!.setMatrixAt(i, M);
    }
    ref.current!.instanceMatrix.needsUpdate = true;
  };
  useLayoutEffect(() => {
    if (angle.current.length !== bits || stageBridge.motionReduced()) {
      angle.current = [...goal];
      speed.current = goal.map(() => 0);
      write();
      ref.current!.computeBoundingSphere();
    }
    busy.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goal, bits, pitch]);
  useFrame((_, raw) => {
    if (!busy.current) return;
    const dt = Math.min(raw, 1 / 40);
    let moving = false;
    for (let i = 0; i < bits; i += 1) {
      const v = speed.current[i] + ((goal[i] - angle.current[i]) * 420 - speed.current[i] * 24) * dt;
      speed.current[i] = v;
      angle.current[i] += v * dt;
      if (Math.abs(v) > 0.01 || Math.abs(goal[i] - angle.current[i]) > 0.002) moving = true;
      else angle.current[i] = goal[i];
    }
    write();
    busy.current = moving;
  });
  return (
    <group position={[...position]}>
      <mesh material={wellMaterial} position={[0, -pitch * 0.36, 0]}>
        <boxGeometry args={[pitch * bits + 0.08, 0.02, pitch + 0.08]} />
      </mesh>
      <instancedMesh key={bits} ref={ref} args={[dotGeometry, dotMaterial, bits]} />
    </group>
  );
}

/* ---------------- a memory seen through its window ---------------- */

const cellGeometry = new THREE.BoxGeometry(1, 1, 1);
const cellMaterial = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.2 });
const lineMaterial = new THREE.MeshBasicMaterial({ color: '#ffd27a', toneMapped: false });
const DARK = new THREE.Color('#26343b');
const WARM = new THREE.Color('#e08b2c');
const COOL = new THREE.Color('#58a7b8');
const HOT = new THREE.Color('#fff0c4').multiplyScalar(2);
const K = new THREE.Color();

/** 256 cells, 16 to a row. The addressed row and column light up and meet at the cell in use. */
export function CellWindow({ words, address, size, position, tone }: { words: readonly Signal[]; address: number | null; size: number; position: V3; tone: 'data' | 'code' }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const c = size / 16.6;
  useLayoutEffect(() => {
    const mesh = ref.current!;
    for (let i = 0; i < 256; i += 1) {
      const v = words[i];
      const on = typeof v === 'number' && v !== 0;
      const here = i === address;
      P.set(((i % 16) - 7.5) * c, here ? 0.05 : 0, (Math.floor(i / 16) - 7.5) * c);
      M.compose(P, Q.identity(), S.set(c * 0.74, here ? 0.14 : on ? 0.06 : 0.025, c * 0.74));
      mesh.setMatrixAt(i, M);
      mesh.setColorAt(i, K.copy(here ? HOT : on ? (tone === 'data' ? WARM : COOL) : DARK));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [words, address, c, tone]);
  const row = address === null ? 0 : (Math.floor(address / 16) - 7.5) * c;
  const col = address === null ? 0 : ((address % 16) - 7.5) * c;
  return (
    <group position={[...position]}>
      <mesh material={wellMaterial} position={[0, -0.02, 0]}>
        <boxGeometry args={[size + 0.12, 0.03, size + 0.12]} />
      </mesh>
      <instancedMesh ref={ref} args={[cellGeometry, cellMaterial, 256]} />
      <mesh geometry={cellGeometry} material={lineMaterial} position={[0, 0.03, row]} scale={[size + 0.06, 0.012, c * 0.3]} visible={address !== null} />
      <mesh geometry={cellGeometry} material={lineMaterial} position={[col, 0.03, 0]} scale={[c * 0.3, 0.012, size + 0.06]} visible={address !== null} />
    </group>
  );
}

/* ---------------- the package ---------------- */

export type Casing = 'gate' | 'own' | 'given';
const CASE = {
  gate: { mat: 'plastic', tint: '#171b20', ink: '#b3bbb4' },
  // what the player sealed: a ceramic body under a gilded lid, like an early hand-made part
  own: { mat: 'ceramic', tint: '#d9d0be', ink: '#1d1204' },
  given: { mat: 'plastic', tint: '#26313a', ink: '#aebabb' },
} as const;

const notchGeometry = new THREE.CylinderGeometry(0.1, 0.1, 0.012, 20);
const notchMaterial = new THREE.MeshStandardMaterial({ color: '#050607', roughness: 0.9 });
const picked = new THREE.MeshBasicMaterial({ color: '#7fe3ee', toneMapped: false });
const amiss = new THREE.MeshBasicMaterial({ color: CORAL, toneMapped: false });
const warmed = new THREE.MeshBasicMaterial({ color: '#ffd37a', toneMapped: false });

/** One packaged part lying at the origin, front pins towards +z. Used on the board and in the parts tray. */
export function Package({ name, w, d, casing, plain = false, h = CHIP_H, nameX = 0, nameZ = 0, nameW = w, nameD = d, ink = 0.41, legs = 0 }: { /** Legs along either side, where no board shows them. */ legs?: number; name: string; w: number; d: number; casing: Casing; plain?: boolean; h?: number; nameX?: number; nameZ?: number; nameW?: number; nameD?: number; /** Height a name needs to be read from where the player stands. */ ink?: number }) {
  const c = CASE[casing];
  const lid = casing === 'own';
  // the letters themselves are three quarters of a line high
  const fit = (lines: readonly string[]) => Math.min(Math.max(ink, NAME_H), lines.length > 1 ? nameD / 1.45 : (nameD - 0.03) * 1.4, ...lines.map((l) => (nameW - 0.1) / textWidth(l)));
  // a long name on a narrow body goes on two lines rather than too small to read
  const half = Math.ceil(name.replace(' ', '').length / 2);
  const cut = name.slice(0, half + 1).includes(' ') ? half + 1 : half;
  const pair = name.length > 3 ? [name.slice(0, cut).trim(), name.slice(cut).trim()] : [name];
  const lines = fit([name]) < ink && fit(pair) > fit([name]) ? pair : [name];
  const size = fit(lines);
  return (
    <group>
      <Block mat={c.mat} tint={c.tint} size={[w, h, d]} position={[0, h / 2, 0]} bevel={0.05} />
      {lid ? <Block mat="enamel" tint="#d9ab55" size={[w - 0.2, 0.05, Math.max(0.3, d - 0.2)]} position={[0, h + 0.012, 0]} bevel={0.02} cast={false} /> : null}
      {Array.from({ length: legs * 2 }, (_, i) => {
        const [k, s] = [i % legs, i < legs ? -1 : 1];
        return (
          <group key={`leg${i}`} position={[(k - (legs - 1) / 2) * ((w - 0.3) / Math.max(1, legs - 1)), 0, s * (d / 2 + 0.02)]}>
            <mesh geometry={cellGeometry} material={legMaterial} position={[0, h * 0.5, 0.0]} scale={[0.1, 0.035, 0.14]} />
            <mesh geometry={cellGeometry} material={legMaterial} position={[0, h * 0.18, s * 0.06]} scale={[0.085, h * 0.68, 0.035]} />
          </group>
        );
      })}
      {lid ? null : <mesh geometry={notchGeometry} material={notchMaterial} position={[-w / 2 + 0.02, h - 0.002, 0]} />}
      {plain
        ? null
        : lines.map((l, i) => <Engraving key={i} text={l} height={size} color={c.ink} weight={700} position={[nameX, h + (lid ? 0.042 : 0.006), nameZ + (i - (lines.length - 1) / 2) * size * 0.8 + (lines.length - 1) * size * 0.12]} rotation={[-Math.PI / 2, 0, 0]} />)}
    </group>
  );
}

export interface ChipProps {
  readonly spot: PartSpot;
  readonly casing: Casing;
  readonly value: Signal | undefined;
  readonly bits: number;
  readonly keeps: boolean;
  readonly delay: number;
  readonly fresh: boolean;
  readonly selected: boolean;
  readonly wrong: boolean;
  readonly plain: boolean;
  /** How tall a name has to be to read from the player's side. */
  readonly ink?: number;
  readonly words?: readonly Signal[] | null;
  readonly address?: number | null;
  readonly onPick?: (id: string) => void;
}

/** A part in its socket. A new one drops in from the hand; a register shows its bits as flip dots. */
export const Chip = memo(function Chip({ spot, casing, value, bits, keeps, delay, fresh, selected, wrong, plain, ink, words, address = null, onPick }: ChipProps) {
  const { node, w, d, x, z, name } = spot;
  const { hot, handlers } = useHot(Boolean(onPick));
  const body = useRef<THREE.Group>(null);
  const fall = useRef(fresh && !stageBridge.motionReduced() ? { y: 2.1, v: 0 } : { y: 0, v: 0 });
  const shown = useShown(value, delay);
  useFrame((_, dt) => {
    const f = fall.current;
    if (f.y === 0 && f.v === 0) return;
    f.v -= 30 * Math.min(dt, 0.04);
    f.y += f.v * Math.min(dt, 0.04);
    if (f.y <= 0) {
      f.y = 0;
      if (Math.abs(f.v) > 2.4) {
        if (f.v < -6) sfx('press', { gain: 0.8 });
        f.v *= -0.2;
      } else f.v = 0;
    }
    body.current!.position.y = CHIP_LIFT + f.y;
  });
  const memory = words && Math.min(w, d) > 1.6;
  const dots = keeps && !memory && d > 0.95 && bits <= 16;
  const frame = wrong ? amiss : selected ? picked : warmed;
  // a wide memory carries its name beside the window, a square one under it
  const beside = Boolean(memory) && w - d > 0.7;
  const pane = beside ? d - 0.3 : Math.min(w - 0.3, d - 0.86);
  const nameZ = dots ? d * 0.2 : memory && !beside ? d / 2 - 0.34 : 0;
  return (
    <group position={[x, 0, z]} userData={{ chip: node.id }}>
      <mesh material={frame} visible={wrong || selected || hot} position={[0, 0.03, 0]}>
        <boxGeometry args={[w + 0.16, 0.05, d + 0.16]} />
      </mesh>
      <group
        ref={body}
        position={[0, CHIP_LIFT + fall.current.y, 0]}
        {...handlers}
        onClick={
          onPick
            ? (e: ThreeEvent<MouseEvent>) => {
                e.stopPropagation();
                if (e.delta > 4) return;
                sfx('press', { gain: 0.6 });
                onPick(node.id);
              }
            : undefined
        }
      >
        <Package name={name} w={w} d={d} casing={casing} plain={plain} ink={ink} nameZ={nameZ} nameD={dots || (memory && !beside) ? d * 0.56 : d} {...(beside ? { nameX: (pane + 0.1) / 2, nameW: w - pane - 0.2 } : {})} />
        {dots ? <FlipDots value={shown} bits={bits} width={w - 0.3} size={Math.min(0.36, d * 0.34)} position={[0, CHIP_H + (casing === 'own' ? 0.09 : 0.06), -d * 0.24]} /> : null}
        {memory ? <CellWindow words={words} address={address} size={pane} position={[beside ? (pane - w) / 2 + 0.16 : 0, CHIP_H + 0.02, beside ? 0 : -0.3]} tone={node.type === 'ROM' ? 'code' : 'data'} /> : null}
      </group>
    </group>
  );
});

/* ---------------- legs and pads ---------------- */

const legMaterial = new THREE.MeshStandardMaterial({ color: '#d5dadf', metalness: 0.95, roughness: 0.3 });
const padMaterial = new THREE.MeshBasicMaterial({ toneMapped: false });
const padGeometry = new THREE.CylinderGeometry(0.115, 0.13, 0.05, 18);
const holeGeometry = new THREE.CylinderGeometry(0.055, 0.055, 0.056, 12);
const holeMaterial = new THREE.MeshStandardMaterial({ color: '#0a0c0e', roughness: 1 });
/** Amber: carries a 1. Pale brass: carries a 0. Cyan: a free input. Violet: driven by nothing. */
export const PAD = { hi: new THREE.Color('#ffc257').multiplyScalar(1.5), lo: new THREE.Color('#8d7a56'), open: new THREE.Color('#5fc6d2'), x: new THREE.Color('#9088a6'), aim: new THREE.Color('#9dffb0').multiplyScalar(1.3), no: new THREE.Color('#ff6b78').multiplyScalar(1.2) } as const;
export type PadTone = keyof typeof PAD;

/** Every lead frame and landing on the board, in three draws. */
export function Pins({ parts, pads, tones }: { parts: readonly PartSpot[]; pads: readonly { readonly x: number; readonly z: number }[]; tones: readonly PadTone[] }) {
  const legs = useRef<THREE.InstancedMesh>(null);
  const rings = useRef<THREE.InstancedMesh>(null);
  const holes = useRef<THREE.InstancedMesh>(null);
  const legCount = parts.reduce((s, p) => s + p.pins.length * 2, 0);
  const room = (n: number) => Math.max(32, 2 ** Math.ceil(Math.log2(Math.max(1, n))));
  const [legCap, padCap] = [room(legCount), room(pads.length)];
  useLayoutEffect(() => {
    const mesh = legs.current!;
    let i = 0;
    for (const p of parts) for (const pin of p.pins) {
      const side = Math.sign(pin.z - p.z);
      M.makeScale(0.1, 0.035, 0.16).setPosition(pin.x, CHIP_LIFT + 0.16, p.z + side * (p.d / 2 + 0.02));
      mesh.setMatrixAt(i++, M);
      M.makeScale(0.085, CHIP_LIFT + 0.16, 0.035).setPosition(pin.x, (CHIP_LIFT + 0.16) / 2, p.z + side * (p.d / 2 + 0.085));
      mesh.setMatrixAt(i++, M);
    }
    mesh.count = i;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [parts, legCap]);
  useLayoutEffect(() => {
    for (const [mesh, y] of [[rings.current!, 0.025], [holes.current!, 0.026]] as const) {
      pads.forEach((p, i) => mesh.setMatrixAt(i, M.makeTranslation(p.x, y, p.z)));
      mesh.count = pads.length;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, [pads, padCap]);
  useLayoutEffect(() => {
    tones.forEach((t, i) => rings.current!.setColorAt(i, PAD[t]));
    if (rings.current!.instanceColor) rings.current!.instanceColor.needsUpdate = true;
  }, [tones, padCap]);
  return (
    <group>
      <instancedMesh key={`l${legCap}`} ref={legs} args={[cellGeometry, legMaterial, legCap]} castShadow />
      <instancedMesh key={`p${padCap}`} ref={rings} args={[padGeometry, padMaterial, padCap]} />
      <instancedMesh key={`h${padCap}`} ref={holes} args={[holeGeometry, holeMaterial, padCap]} />
    </group>
  );
}
