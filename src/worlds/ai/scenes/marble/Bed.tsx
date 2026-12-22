import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import { marble } from '../observatory/marble.ts';
import { Tag } from '../observatory/parts.tsx';
import { MARGIN, PITCH, spot } from './layout.ts';

/** The board that travels along the bench: a soft sheet in a walnut frame, and the same four balls on it. */
export interface Ball {
  readonly x1: number;
  readonly x2: number;
  readonly target: 0 | 1;
  /** What the machine says; null while nobody asked. */
  readonly says: 0 | 1 | null;
  readonly tag?: string;
}

const RES = 44;
const SPAN = PITCH * (1 + 2 * MARGIN);
const skin = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.55, clearcoat: 0.35, clearcoatRoughness: 0.4, side: THREE.DoubleSide });
const LOW = new THREE.Color('#2b4a78');
const HIGH = new THREE.Color('#e0a23c');
const lampOn = new THREE.MeshBasicMaterial({ color: '#ffd27a', toneMapped: false });
const lampOff = new THREE.MeshStandardMaterial({ color: '#30353f', roughness: 0.6 });
const lampBad = new THREE.MeshBasicMaterial({ color: '#ff6b57', toneMapped: false });
const RADIUS = 0.42;

export function Bed({ surface, version, balls, cloth, children }: {
  /** Height in scene units and tone 0…1 of the sheet over an input point. */
  surface: (x1: number, x2: number) => readonly [height: number, tone: number];
  /** Changes whenever `surface` does. */
  version: string;
  balls: readonly Ball[];
  /** false: the sheet lies on its stone and cannot bend. */
  cloth: boolean;
  children?: ReactNode;
}) {
  const work = useMemo(() => {
    const g = new THREE.PlaneGeometry(SPAN, SPAN, RES, RES).rotateX(-Math.PI / 2);
    const n = g.attributes.position.count;
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    return { g, h: new Float32Array(n), t: new Float32Array(n), wantH: new Float32Array(n), wantT: new Float32Array(n), first: true };
  }, []);
  useEffect(() => () => work.g.dispose(), [work]);
  const awake = useRef(true);
  const ballGoal = useMemo(() => balls.map((b) => surface(b.x1, b.x2)[0]), [balls, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const ballRefs = useRef<(THREE.Group | null)[]>([]);
  useMemo(() => {
    const p = work.g.attributes.position;
    for (let i = 0; i < p.count; i += 1) {
      const [h, t] = surface(p.getX(i) / PITCH + 0.5, 0.5 - p.getZ(i) / PITCH);
      work.wantH[i] = h;
      work.wantT[i] = Math.min(1, Math.max(0, t));
    }
    awake.current = true;
    // the surface belongs to its version
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, work]);
  useFrame((_, raw) => {
    const k = stageBridge.motionReduced() || work.first ? 1 : 1 - Math.exp(-7 * Math.min(raw, 0.05));
    ballRefs.current.forEach((g, i) => {
      if (g) g.position.y += (ballGoal[i] + RADIUS + 0.06 - g.position.y) * k;
    });
    if (!awake.current) return;
    work.first = false;
    const p = work.g.attributes.position as THREE.BufferAttribute;
    const c = work.g.attributes.color as THREE.BufferAttribute;
    let moving = false;
    for (let i = 0; i < p.count; i += 1) {
      const dh = work.wantH[i] - work.h[i];
      const dt = work.wantT[i] - work.t[i];
      if (Math.abs(dh) > 1e-3 || Math.abs(dt) > 3e-3) moving = true;
      work.h[i] += dh * k;
      work.t[i] += dt * k;
      p.setY(i, work.h[i]);
      const t = work.t[i];
      c.setXYZ(i, LOW.r + (HIGH.r - LOW.r) * t, LOW.g + (HIGH.g - LOW.g) * t, LOW.b + (HIGH.b - LOW.b) * t);
    }
    p.needsUpdate = true;
    c.needsUpdate = true;
    work.g.computeVertexNormals();
    awake.current = moving;
  });
  const edge = SPAN / 2 + 0.16;
  return (
    <group>
      <mesh material={marble('#c9cdd4')} position={[0, 0.14, 0]} receiveShadow castShadow>
        <boxGeometry args={[SPAN + 0.1, 0.28, SPAN + 0.1]} />
      </mesh>
      {[1, -1].map((s) => (
        <group key={s}>
          <Block mat="walnut" tint="#a07a57" size={[SPAN + 0.62, 0.44, 0.3]} position={[0, 0.2, s * edge]} bevel={0.05} />
          <Block mat="walnut" tint="#a07a57" size={[0.3, 0.44, SPAN + 0.1]} position={[s * edge, 0.2, 0]} bevel={0.05} />
          {[1, -1].map((t) => (
            <mesh key={t} position={[s * edge, 0.44, t * edge]} material={material('brass')} castShadow>
              <cylinderGeometry args={[0.13, 0.15, 0.1, 24]} />
            </mesh>
          ))}
        </group>
      ))}
      <group position={[0, cloth ? 0.42 : 0.3, 0]}>
        <mesh geometry={work.g} material={skin} castShadow receiveShadow />
        {balls.map((b, i) => {
          const [x, z] = spot(b.x1, b.x2);
          const wrong = b.says !== null && b.says !== b.target;
          return (
            <group key={i} position={[x, 0, z]}>
              <group ref={(g) => void (ballRefs.current[i] = g)} position={[0, RADIUS + 0.06, 0]}>
                <mesh castShadow material={material('ceramic', b.target ? '#f0b13a' : '#27406b')}>
                  <sphereGeometry args={[RADIUS, 36, 24]} />
                </mesh>
                <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, -RADIUS + 0.02, 0]} material={wrong ? lampBad : b.says ? lampOn : lampOff}>
                  <torusGeometry args={[RADIUS * 1.22, 0.05, 10, 40]} />
                </mesh>
                {b.tag ? <Tag position={[0, 0.02, RADIUS + 0.32]} text={b.tag} bad={wrong} /> : null}
              </group>
            </group>
          );
        })}
      </group>
      {([0, 1] as const).map((v) => (
        <group key={v}>
          <Tag position={[spot(v, 0)[0], 0.56, edge + 0.06]} text={`x₁ = ${v}`} height={0.31} />
          <Tag position={[-edge - 0.5, 0.56, spot(0, v)[1]]} text={`x₂ = ${v}`} height={0.31} />
        </group>
      ))}
      {children}
    </group>
  );
}
