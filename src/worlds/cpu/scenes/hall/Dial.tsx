import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { Engraving } from '../../../../platform/three/kit/Engraving.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { codeFont, Painting, uiFont } from '../../../../platform/three/kit/Painting.tsx';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { dialAngle, dialSpan } from './motion.ts';

const R = 1.62;
const PIPS = 128;
const pipGeometry = new THREE.BoxGeometry(0.05, 0.17, 0.05);
const pipMaterial = new THREE.MeshBasicMaterial({ toneMapped: false });
const ballGeometry = new THREE.SphereGeometry(0.17, 28, 20);
const ballMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff1c9').multiplyScalar(1.5), toneMapped: false });
const pinGeometry = new THREE.ConeGeometry(0.12, 0.26, 3);
const TONE = {
  plus: new THREE.Color('#2f4a42'),
  minus: new THREE.Color('#4a3530'),
  walk: new THREE.Color('#ffc65a').multiplyScalar(1.4),
  over: new THREE.Color('#ff5a45').multiplyScalar(1.5),
};

/**
 * All the numbers of a two's-complement word bent into a ring, 0 on top and clockwise upwards.
 * A subtraction is a walk along it; the seam at the bottom is where the sign turns over.
 */
export function Dial({ position, half, marks, from, pin, walk, lines }: {
  position: V3;
  /** 128 for a byte, 32768 for a 16-bit word. */
  half: number;
  marks: readonly number[];
  /** Where the ball rests while nothing has been subtracted. */
  from: number;
  /** The other number, a pin on the rim. */
  pin: number;
  walk: { readonly from: number; readonly by: number } | null;
  lines: readonly { readonly text: string; readonly color: string }[];
}) {
  const pips = useRef<THREE.InstancedMesh>(null);
  const ball = useRef<THREE.Mesh>(null);
  const seam = useRef<THREE.Group>(null);
  const start = walk ? walk.from : from;
  const to = walk ? walk.from + walk.by : from;
  const key = walk ? `${walk.from}:${walk.by}` : `at:${from}`;
  const seen = useRef(key);
  const t = useRef(1);
  const crossed = useRef(true);
  if (seen.current !== key) {
    seen.current = key;
    t.current = walk && !stageBridge.motionReduced() ? 0 : 1;
    crossed.current = t.current === 1;
  }
  const drawn = useRef('');
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const axis = new THREE.Vector3(0, 0, 1);
    const one = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < PIPS; i += 1) {
      const a = ((i + 0.5) / PIPS) * Math.PI * 2;
      pips.current!.setMatrixAt(i, m.compose(new THREE.Vector3(Math.sin(a) * R, Math.cos(a) * R, 0.05), q.setFromAxisAngle(axis, -a), one));
      pips.current!.setColorAt(i, TONE.plus);
    }
    pips.current!.instanceMatrix.needsUpdate = true;
    pips.current!.computeBoundingSphere();
    drawn.current = '';
  }, []);
  useFrame((_, dt) => {
    if (t.current < 1) t.current = Math.min(1, t.current + dt / (0.5 + (Math.abs(to - start) / half) * 1.1));
    const e = t.current < 0.5 ? 2 * t.current ** 2 : 1 - (2 - 2 * t.current) ** 2 / 2;
    const v = start + (to - start) * e;
    const a = dialAngle(v, half);
    ball.current!.position.set(Math.sin(a) * R, Math.cos(a) * R, 0.2);
    const past = v >= half || v < -half;
    if (!crossed.current && past) {
      crossed.current = true;
      sfx('error');
    }
    seam.current!.scale.x = past ? 2.2 : 1;
    // repaint only when the walk has reached another pip
    const [lo, hi] = dialSpan(start, v, half, PIPS);
    const stamp = `${walk ? 1 : 0}:${lo}:${hi}`;
    if (stamp === drawn.current) return;
    drawn.current = stamp;
    for (let i = 0; i < PIPS; i += 1) pips.current!.setColorAt(i, i < PIPS / 2 ? TONE.plus : TONE.minus);
    if (walk) for (let i = lo; i <= hi; i += 1) pips.current!.setColorAt(((i % PIPS) + PIPS) % PIPS, i >= PIPS / 2 || i < -PIPS / 2 ? TONE.over : TONE.walk);
    pips.current!.instanceColor!.needsUpdate = true;
  });
  const a = dialAngle(pin, half);
  const lost = walk !== null && (to >= half || to < -half);
  const shown = useMemo(() => lines.map((l, i) => ({ ...l, y: 0.12 - i * 0.44, size: Math.min(0.36, 3.9 / Math.max(1, [...l.text].reduce((s, ch) => s + (ch.charCodeAt(0) > 0x2fff ? 1 : 0.6), 0))) })), [lines]);
  return (
    <group position={[...position]}>
      <mesh material={material('brass')} rotation={[Math.PI / 2, 0, 0]} position={[0, 0, -0.06]} castShadow receiveShadow>
        <cylinderGeometry args={[R + 0.42, R + 0.48, 0.14, 80]} />
      </mesh>
      <Painting
        width={(R + 0.36) * 2}
        height={(R + 0.36) * 2}
        px={170}
        transparent
        position={[0, 0, 0.02]}
        text="正数负数符号位"
        deps={[half, marks]}
        draw={(c, w) => {
          const k = w / ((R + 0.36) * 2);
          const m = w / 2;
          for (const [a0, a1, fill] of [
            [-Math.PI / 2, Math.PI / 2, '#16352c'],
            [Math.PI / 2, Math.PI * 1.5, '#371f1b'],
          ] as const) {
            c.beginPath();
            c.moveTo(m, m);
            c.arc(m, m, m, a0, a1);
            c.closePath();
            c.fillStyle = fill;
            c.fill();
          }
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.font = uiFont(0.27 * k);
          for (const [s, name, fill] of [[1, '正数', '#a9dcbd'], [-1, '负数', '#f0b3a2']] as const) {
            c.fillStyle = fill;
            c.fillText(name, m + s * 0.84 * k, m - 0.72 * k);
            c.fillText(`符号位 ${s > 0 ? 0 : 1}`, m + s * 0.78 * k, m - 0.42 * k);
          }
          c.font = codeFont(0.25 * k);
          c.fillStyle = '#efe3c0';
          const wide = half > 999;
          for (const v of marks) {
            const at = dialAngle(v, half);
            // the two numbers at the seam are printed beside it, not on top of each other
            const edge = Math.abs(v) > half * 0.9 ? (v > 0 ? -0.32 : 0.32) * (wide ? 1.35 : 1) : 0;
            c.fillText(String(v).replace('-', '−'), m + Math.sin(at + edge) * 1.25 * k, m - Math.cos(at + edge) * 1.25 * k);
          }
        }}
      />
      <instancedMesh ref={pips} args={[pipGeometry, pipMaterial, PIPS]} />
      <group ref={seam} position={[0, -R, 0.07]}>
        <Block mat="copper" tint={lost ? '#ff5a45' : undefined} size={[0.06, 0.62, 0.08]} bevel={0.02} cast={false} />
      </group>
      <group position={[Math.sin(a) * (R + 0.33), Math.cos(a) * (R + 0.33), 0.16]} rotation={[0, 0, -a + Math.PI]}>
        <mesh geometry={pinGeometry} material={material('enamel', '#8fd8e8')} castShadow />
      </group>
      <mesh ref={ball} geometry={ballGeometry} material={ballMaterial} />
      <group position={[0, -0.3, 0.12]}>
        {shown.map((l, i) => (
          <Engraving key={i} glow text={l.text} height={l.size} color={l.color} position={[0, l.y, 0]} />
        ))}
      </group>
    </group>
  );
}
