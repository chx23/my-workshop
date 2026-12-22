import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, type MutableRefObject, type ReactNode } from 'react';
import * as THREE from 'three';
import { material } from '../../../../platform/three/kit/materials.ts';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';

/** What a doll is doing, 0…1 each. Whoever moves the doll writes it; the doll eases towards it. */
export interface Pose {
  walk: number;
  /** Bend forward to look at something. */
  lean: number;
  /** Raise the right arm. */
  reach: number;
  /** Raise the left arm as well. */
  both: number;
  /** Corners of the mouth down, head down. */
  sad: number;
  /** Chews and rocks a little. */
  eat: number;
}
export const rest = (): Pose => ({ walk: 0, lean: 0, reach: 0, both: 0, sad: 0, eat: 0 });

export type Hair = 'mop' | 'bun' | 'bob' | 'curly' | 'cap' | 'helmet';
export interface Look {
  readonly coat: string;
  readonly base: string;
  readonly hair: Hair;
  readonly hairTint: string;
  readonly glasses?: boolean;
  readonly scarf?: string;
  readonly tall?: number;
}

/** Everyone in the flat: two at the fridge, one waiting for dinner, five friends at the table. */
export const LOOKS: readonly Look[] = [
  { coat: '#d8952f', base: '#3b4a63', hair: 'mop', hairTint: '#3a2a20', glasses: true, tall: 1.06 },
  { coat: '#3d86ad', base: '#e6dccb', hair: 'bun', hairTint: '#6b3a22', scarf: '#d86a5a', tall: 0.96 },
  { coat: '#5f9d58', base: '#5a4636', hair: 'cap', hairTint: '#355c36', tall: 1 },
  { coat: '#b9583c', base: '#2f3a44', hair: 'curly', hairTint: '#1f1a1a', tall: 1.02 },
  { coat: '#8a6fae', base: '#d9cbb0', hair: 'bob', hairTint: '#c08a45', glasses: true, tall: 0.94 },
  { coat: '#2f8f87', base: '#e3d3b4', hair: 'bun', hairTint: '#b9b4ab', glasses: true, scarf: '#e8dcc0', tall: 0.92 },
  { coat: '#c9a02f', base: '#4a3a2c', hair: 'mop', hairTint: '#a8512c', tall: 1.0 },
  { coat: '#4a68a8', base: '#cfc4ad', hair: 'cap', hairTint: '#27365e', scarf: '#c9553a', tall: 1.04 },
];
export const DINERS = LOOKS.slice(3);
export const COURIER: Look = { coat: '#e0a63c', base: '#30363f', hair: 'helmet', hairTint: '#f0c04a', scarf: '#30363f', tall: 1.02 };

const bell = new THREE.LatheGeometry([[0, 0], [0.4, 0], [0.43, 0.05], [0.42, 0.2], [0.36, 0.62], [0.3, 0.92], [0.24, 1.06], [0.12, 1.13], [0, 1.14]].map(([x, y]) => new THREE.Vector2(x, y)), 40);
const hem = new THREE.LatheGeometry([[0.4, 0], [0.437, 0.04], [0.432, 0.3], [0.402, 0.44], [0.39, 0.44]].map(([x, y]) => new THREE.Vector2(x, y)), 40);
const ball = new THREE.SphereGeometry(1, 36, 26);
const dome = new THREE.SphereGeometry(1, 36, 18, 0, Math.PI * 2, 0, Math.PI * 0.52);
const limb = new THREE.CapsuleGeometry(0.075, 0.34, 6, 16);
const smile = new THREE.TorusGeometry(0.085, 0.014, 8, 20, Math.PI * 0.8);
const lens = new THREE.TorusGeometry(0.088, 0.013, 8, 26);
const brim = new THREE.CylinderGeometry(0.3, 0.3, 0.03, 32, 1, false, -0.95, 1.9);
const ink = new THREE.MeshStandardMaterial({ color: '#1c130d', roughness: 0.3 });
const blush = new THREE.MeshStandardMaterial({ color: '#dd8468', roughness: 0.9 });
const SKIN = '#e8c29b';

function HairPiece({ look }: { look: Look }) {
  const m = material('plastic', look.hairTint);
  const at = (x: number, y: number, z: number, s: number | [number, number, number]) => <mesh key={`${x},${y},${z}`} geometry={ball} material={m} position={[x, y, z]} scale={s} castShadow />;
  switch (look.hair) {
    case 'mop':
      return (
        <group>
          <mesh geometry={dome} material={m} position={[0, 0.05, -0.03]} rotation={[-0.32, 0, 0]} scale={[0.395, 0.39, 0.4]} castShadow />
          {at(-0.16, 0.31, 0.2, [0.15, 0.09, 0.12])}
          {at(0.05, 0.35, 0.21, [0.16, 0.1, 0.12])}
          {at(0.2, 0.28, 0.16, [0.12, 0.09, 0.12])}
          {at(0.02, 0.43, 0, [0.12, 0.1, 0.12])}
        </group>
      );
    case 'bun':
      return (
        <group>
          <mesh geometry={dome} material={m} position={[0, 0.03, -0.035]} rotation={[-0.4, 0, 0]} scale={[0.39, 0.385, 0.4]} castShadow />
          {at(0, 0.44, -0.12, 0.17)}
          <mesh material={material('plastic', '#d86a5a')} position={[0, 0.35, -0.09]} rotation={[Math.PI / 2 - 0.4, 0, 0]}>
            <torusGeometry args={[0.12, 0.03, 10, 26]} />
          </mesh>
        </group>
      );
    case 'bob':
      return (
        <group>
          <mesh geometry={dome} material={m} position={[0, 0.03, -0.03]} rotation={[-0.3, 0, 0]} scale={[0.4, 0.39, 0.4]} castShadow />
          {[-1, 1].map((s) => at(s * 0.33, -0.07, -0.06, [0.1, 0.26, 0.2]))}
          {at(0, -0.06, -0.25, [0.3, 0.26, 0.15])}
        </group>
      );
    case 'curly':
      return (
        <group>
          {[[-0.27, 0.2, 0.05], [0.27, 0.2, 0.05], [-0.13, 0.34, 0.12], [0.13, 0.35, 0.12], [0, 0.4, -0.05], [-0.25, 0.27, -0.16], [0.25, 0.27, -0.16], [0, 0.26, -0.28], [-0.2, 0.05, -0.27], [0.2, 0.05, -0.27]].map(([x, y, z]) => at(x, y, z, 0.165))}
        </group>
      );
    default: {
      const helmet = look.hair === 'helmet';
      return (
        <group>
          <mesh geometry={dome} material={material('enamel', look.hairTint)} position={[0, 0.06, -0.01]} rotation={[-0.12, 0, 0]} scale={helmet ? [0.43, 0.42, 0.44] : [0.395, 0.36, 0.4]} castShadow />
          <mesh geometry={brim} material={material('enamel', helmet ? '#30363f' : look.hairTint)} position={[0, 0.12, 0.2]} rotation={[0.1, 0, 0]} scale={helmet ? [1.05, 1.2, 0.8] : [0.95, 1, 1.05]} castShadow />
          {helmet ? <mesh material={material('enamel', '#30363f')} position={[0, 0.3, -0.01]} rotation={[0, 0, 0]}><boxGeometry args={[0.1, 0.28, 0.62]} /></mesh> : at(0, 0.41, -0.05, 0.04)}
        </group>
      );
    }
  }
}

/** A turned wooden figure with a painted coat. It faces +z and stands on y = 0, about 2.1 tall. */
export function Doll({ look, pose, held, front, seed = 0, lefty = false }: { look: Look; pose: MutableRefObject<Pose>; held?: ReactNode; /** Carried before the body with both hands. */ front?: ReactNode; seed?: number; /** Works with the hand the viewer can see. */ lefty?: boolean }) {
  const body = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const [armL, armR] = [useRef<THREE.Group>(null), useRef<THREE.Group>(null)];
  const [footL, footR] = [useRef<THREE.Group>(null), useRef<THREE.Group>(null)];
  const eyes = useRef<THREE.Group>(null);
  const mouth = useRef<THREE.Mesh>(null);
  const now = useMemo(rest, []);
  const t = useRef(seed * 2.3);
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05);
    const still = stageBridge.motionReduced();
    if (!still) t.current += dt;
    const s = t.current;
    const k = still ? 1 : 1 - Math.exp(-11 * dt);
    for (const key of Object.keys(now) as (keyof Pose)[]) now[key] += (pose.current[key] - now[key]) * k;
    const step = still ? 0 : Math.sin(s * 13) * now.walk;
    const g = body.current!;
    g.position.y = 0.16 + Math.abs(step) * 0.09 + (still ? 0 : Math.sin(s * 7) * 0.02 * now.eat);
    g.rotation.set(now.lean * 0.42 + now.walk * 0.07, 0, step * 0.1);
    // breathing
    const b = still ? 0 : Math.sin(s * 1.9 + seed) * 0.008;
    g.scale.set(1 - b, 1 + b, 1 - b);
    head.current!.rotation.set(now.sad * 0.3 + now.lean * 0.1 + (still ? 0 : Math.sin(s * 9) * 0.07 * now.eat), still ? 0 : Math.sin(s * 0.7 + seed) * 0.13 * (1 - now.walk) * (1 - now.eat), step * -0.06);
    armR.current!.rotation.x = -now.reach * 2.35 - now.both * 1.25 - step * 0.7 * (1 - now.both) - now.eat * (0.9 + (still ? 0 : Math.max(0, Math.sin(s * 4.5)) * 0.9));
    armL.current!.rotation.x = -now.both * 1.25 + step * 0.7 * (1 - now.both);
    footL.current!.position.set(-0.17, 0.07 + Math.max(0, step) * 0.12, 0.05 + step * 0.16);
    footR.current!.position.set(0.17, 0.07 + Math.max(0, -step) * 0.12, 0.05 - step * 0.16);
    eyes.current!.scale.y = !still && (s + seed) % 3.7 < 0.12 ? 0.15 : 1;
    // the arc turns over when things go wrong
    const m = mouth.current!;
    m.rotation.z = now.sad > 0.5 ? Math.PI * 0.1 : Math.PI * 1.1;
    m.position.y = now.sad > 0.5 ? -0.19 : -0.1;
  });
  const skin = material('plastic', SKIN);
  const coat = material('enamel', look.coat);
  return (
    <group scale={look.tall ?? 1}>
      {[footL, footR].map((r, i) => (
        <group key={i} ref={r}>
          <mesh geometry={ball} material={material('plastic', '#2a211b')} scale={[0.13, 0.085, 0.21]} castShadow />
        </group>
      ))}
      <group ref={body}>
        <mesh geometry={bell} material={coat} castShadow receiveShadow />
        <mesh geometry={hem} material={material('enamel', look.base)} castShadow />
        {[0.62, 0.8].map((y) => (
          <mesh key={y} geometry={ball} material={material('brass')} position={[0, y, 0.36 - (y - 0.62) * 0.33]} scale={0.032} />
        ))}
        {look.scarf ? (
          <group>
            <mesh material={material('felt', look.scarf)} position={[0, 1.05, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
              <torusGeometry args={[0.21, 0.08, 12, 34]} />
            </mesh>
            <mesh material={material('felt', look.scarf)} position={[0.12, 0.86, 0.3]} rotation={[-0.25, 0, 0.14]} castShadow>
              <boxGeometry args={[0.14, 0.34, 0.05]} />
            </mesh>
          </group>
        ) : null}
        {[-1, 1].map((s) => (
          <group key={s} ref={s < 0 !== lefty ? armL : armR} position={[s * 0.36, 0.92, 0]} rotation={[0, 0, 0]}>
            <group rotation={[0, 0, s * 0.24]}>
              <mesh geometry={limb} material={coat} position={[0, -0.2, 0]} castShadow />
              <mesh geometry={ball} material={skin} position={[0, -0.44, 0]} scale={0.095} castShadow />
              {s > 0 !== lefty && held ? <group position={[0, -0.5, 0.1]}>{held}</group> : null}
            </group>
          </group>
        ))}
        {front ? <group position={[0, 0.62, 0.62]}>{front}</group> : null}
        <group ref={head} position={[0, 1.44, 0]}>
          <mesh geometry={ball} material={skin} scale={[0.37, 0.36, 0.36]} castShadow receiveShadow />
          <group ref={eyes} position={[0, 0.03, 0]}>
            {[-1, 1].map((s) => (
              <mesh key={s} geometry={ball} material={ink} position={[s * 0.125, 0, 0.335]} scale={[0.036, 0.046, 0.026]} />
            ))}
          </group>
          {[-1, 1].map((s) => (
            <mesh key={s} geometry={ball} material={blush} position={[s * 0.215, -0.085, 0.284]} scale={[0.05, 0.032, 0.016]} rotation={[0, s * 0.62, 0]} />
          ))}
          <mesh ref={mouth} geometry={smile} material={ink} position={[0, -0.1, 0.335]} />
          <mesh geometry={ball} material={material('plastic', '#dfae82')} position={[0, -0.03, 0.365]} scale={[0.035, 0.032, 0.035]} />
          {look.glasses ? (
            <group position={[0, 0.03, 0.365]}>
              {[-1, 1].map((s) => (
                <mesh key={s} geometry={lens} material={material('blackSteel')} position={[s * 0.125, 0, 0]} />
              ))}
              <mesh material={material('blackSteel')} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.01, 0.01, 0.08, 8]} />
              </mesh>
            </group>
          ) : null}
          <HairPiece look={look} />
        </group>
      </group>
    </group>
  );
}
