import { useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import { Block } from '../../../platform/three/kit/displays.tsx';
import { Painting, uiFont } from '../../../platform/three/kit/Painting.tsx';
import type { V3 } from '../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { SLATE } from './layout.ts';

export interface SlateLine {
  readonly text: string;
  /** Right half of the line, set in the bright colour. */
  readonly value?: string;
  readonly tone?: string;
  readonly big?: boolean;
}

const W = SLATE.w, H = 2.55, STICK = 0.42;
function stripes(c: CanvasRenderingContext2D, w: number, h: number) {
  c.fillStyle = '#b9bdb8';
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#14181b';
  const s = w / 7;
  for (let i = -1; i < 8; i += 1) {
    c.beginPath();
    c.moveTo(i * s, h);
    c.lineTo(i * s + s / 2, h);
    c.lineTo(i * s + s / 2 + h * 0.8, 0);
    c.lineTo(i * s + h * 0.8, 0);
    c.fill();
  }
}

/** The clapperboard: it says what is on the screen, and claps when the film starts. */
export function Slate({ position = SLATE.at, rotation = SLATE.turn, head, lines, runs }: { position?: V3; rotation?: V3; head: string; lines: readonly SlateLine[]; /** Claps when this grows. */ runs: number }) {
  const arm = useRef<THREE.Group>(null), t = useRef(9), seen = useRef(runs);
  useEffect(() => {
    if (runs === seen.current) return;
    seen.current = runs;
    t.current = 0;
  }, [runs]);
  useFrame((_, raw) => {
    const before = t.current;
    t.current += Math.min(raw, 0.05);
    const x = t.current;
    if (before < 0.16 && x >= 0.16) sfx('relay', { gain: 0.8 });
    // up, then shut at once, then back to rest a little open
    const open = stageBridge.motionReduced() ? 0.14 : x < 0.1 ? 0.14 + x * 4 : x < 0.16 ? 0.54 * (1 - (x - 0.1) / 0.06) : 0.14 * Math.min(1, Math.max(0, (x - 0.5) / 0.4));
    arm.current!.rotation.z = open;
  });
  const words = head + lines.map((l) => l.text + (l.value ?? '')).join('');
  return (
    <group position={[...position]} rotation={[...rotation]}>
      <Block mat="blackSteel" tint="#20262a" size={[W, H, 0.12]} bevel={0.05} />
      <Painting
        width={W - 0.12}
        height={H - 0.12}
        px={150}
        position={[0, 0, 0.066]}
        lit
        text={words}
        deps={[head, JSON.stringify(lines)]}
        draw={(c, w, h) => {
          c.fillStyle = '#12181b';
          c.fillRect(0, 0, w, h);
          const u = 150, left = 0.17 * u, right = w - left;
          c.textBaseline = 'middle';
          c.fillStyle = '#e8bf6e';
          c.font = uiFont(0.34 * u, 700);
          c.textAlign = 'left';
          c.fillText(head, left, 0.32 * u, right - left);
          c.fillStyle = '#5c6a70';
          c.fillRect(left, 0.6 * u, right - left, 2);
          const free = h - 0.66 * u, each = free / Math.max(3, lines.length);
          lines.forEach((l, i) => {
            const y = 0.66 * u + (i + 0.5) * each;
            c.font = uiFont((l.big ? 0.36 : 0.29) * u, l.big ? 700 : 600);
            c.textAlign = 'left';
            c.fillStyle = l.value ? '#9caab0' : (l.tone ?? '#c3cccf');
            const wide = l.value ? right - left - c.measureText(l.value).width - 0.12 * u : right - left;
            c.fillText(l.text, left, y, wide);
            if (l.value) {
              c.textAlign = 'right';
              c.fillStyle = l.tone ?? '#d5dcdc';
              c.fillText(l.value, right, y);
            }
          });
        }}
      />
      <group position={[-W / 2 + 0.05, H / 2 + 0.06, 0]}>
        <Stick y={STICK / 2} />
        <group ref={arm} position={[0, STICK + 0.02, 0]}>
          <Stick y={STICK / 2} />
        </group>
        <mesh position={[0.12, STICK, 0.08]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.07, 0.07, 0.06, 20]} />
          <meshBasicMaterial color="#c9a364" />
        </mesh>
      </group>
    </group>
  );
}
function Stick({ y }: { y: number }) {
  return (
    <group position={[W / 2 - 0.05, y, 0]}>
      <Block mat="blackSteel" size={[W, STICK, 0.12]} bevel={0.03} />
      <Painting width={W - 0.04} height={STICK - 0.04} px={64} position={[0, 0, 0.066]} draw={stripes} deps={[]} />
    </group>
  );
}
