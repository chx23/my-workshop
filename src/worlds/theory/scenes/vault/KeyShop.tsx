import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { gcd } from '../../engine/rsa.ts';
import { E_CHOICES, MOD, P, Q, type T05Action, type T05State } from '../../levels/T05.runtime.ts';
import { Plate, Press, Print, Reel, useGeometry } from '../kit.tsx';
import { gear } from '../paper.ts';

/** The key cutter's board: two wheels that make the dial, blanks for the public key, a small dial that finds the private one. */

const TURN = Math.PI * 2;
const DIGITS = Array.from({ length: 10 }, (_, i) => ({ value: String(i), text: String(i) }));

/** A two-digit number on two drums. Anything longer typed below shows as blank drums. */
export function Digits({ text, position, live, onChange }: { text: string; position: V3; live: boolean; onChange: (text: string) => void }) {
  const shown = /^\d{1,2}$/.test(text) ? text.padStart(2, '0') : '';
  const set = (i: number, digit: string) => {
    const now = (shown || '00').split('');
    now[i] = digit;
    onChange(String(Number(now.join(''))));
  };
  return (
    <group position={[...position]}>
      {[0, 1].map((i) => (
        <Reel key={i} position={[(i - 0.5) * 0.78, 0, 0.1]} options={DIGITS} value={shown[i] ?? ''} width={0.5} size={0.52} mono disabled={!live} onChange={(v) => set(i, v)} />
      ))}
    </group>
  );
}

const dot = new THREE.SphereGeometry(0.075, 16, 12);
const dotMaterial = new THREE.MeshStandardMaterial({ color: '#ff6a3d', emissive: '#ff4a1c', emissiveIntensity: 1.1, roughness: 0.4 });

/** Radius for every tooth, so that the larger wheel still fits between the edge of the board and the plate below. */
const TOOTH = 0.048;
/** A wheel of P teeth against one of Q: the two red marks meet again only after every one of n cells. */
function Wheels({ cells, live, onLap }: { cells: RefObject<number>; live: boolean; onLap: () => void }) {
  const a = useRef<THREE.Group>(null);
  const b = useRef<THREE.Group>(null);
  const ra = TOOTH * P, rb = TOOTH * Q;
  // P is too small a wheel for spokes. A tooth of one stands in a gap of the other: tooth middles are 0.325 of a step round, gaps 0.825
  const small = useGeometry(() => gear(P, ra - 0.03, 0.11, 0.16, 0).rotateZ((-0.325 / P) * TURN), []);
  const big = useGeometry(() => gear(Q, rb - 0.03, 0.11, 0.16, 5).rotateZ((-0.825 / Q) * TURN), []);
  useFrame(() => {
    a.current!.rotation.z = -((cells.current / P) % 1) * TURN;
    b.current!.rotation.z = ((cells.current / Q) % 1) * TURN;
  });
  const gap = ra + rb + 0.06;
  return (
    <Press onPress={onLap} disabled={!live} sound="relay" reach={[2.9, 2.1, 0.4]} reachAt={[gap / 2, 0, 0.1]}>
      {(hot) => (
        <>
          <group ref={a}>
            <mesh geometry={small} material={material('copper', hot ? '#ffb184' : '#e58352')} castShadow />
            <mesh geometry={dot} material={dotMaterial} position={[ra, 0, 0.13]} />
          </group>
          <Print text={String(P)} height={0.4} weight={700} glow color="#fff0d6" position={[0, 0, 0.18]} />
          <group position={[gap, 0, 0]}>
            <group ref={b}>
              <group rotation={[0, 0, Math.PI]}>
                <mesh geometry={big} material={material('brass', hot ? '#ffd98f' : '#f2b34a')} castShadow />
                <mesh geometry={dot} material={dotMaterial} position={[rb - 0.13, 0, 0.16]} />
              </group>
            </group>
            <mesh material={material('brass')} position={[0, 0, 0.12]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.32, 0.32, 0.1, 32]} />
            </mesh>
            <Print text={String(Q)} height={0.46} weight={700} glow color="#fff0d6" position={[0, 0, 0.18]} />
          </group>
        </>
      )}
    </Press>
  );
}

const bow = new THREE.TorusGeometry(0.21, 0.07, 14, 32);
const bowPlate = new THREE.CircleGeometry(0.2, 30);
const stem = new THREE.CylinderGeometry(0.055, 0.055, 0.95, 14).translate(0, -0.7, 0);

function Blank({ e, on, bad, live, onPick }: { e: number; on: boolean; bad: boolean; live: boolean; onPick: () => void }) {
  const ref = useRef<THREE.Group>(null);
  const k = useSpring(on ? 1 : 0, 190, 15);
  useFrame(({ clock }) => {
    ref.current!.position.set(0, k.current * 0.12, k.current * 0.24);
    // a key that will not turn rattles in its lock
    ref.current!.rotation.z = on && bad ? Math.sin(clock.elapsedTime * 16) * 0.05 * Math.max(0, Math.sin(clock.elapsedTime * 1.6)) : 0;
  });
  return (
    <Press onPress={onPick} disabled={!live} sound="relay" reach={[0.6, 1.6, 0.4]} reachAt={[0, -0.45, 0.1]}>
      {(hot) => {
        const mat = on ? (bad ? material('iron', '#c98a7a') : material('brass', '#ffd27a')) : material('steel', hot ? '#e6f0ff' : '#aab6c6');
        return (
          <group ref={ref}>
            <mesh geometry={bow} material={mat} castShadow />
            <mesh geometry={bowPlate} material={enamel} position={[0, 0, 0.03]} />
            <mesh geometry={stem} material={mat} castShadow />
            {Array.from({ length: 3 }, (_, i) => (
              <mesh key={i} material={mat} position={[0.1, -0.82 - i * 0.14, 0]} castShadow>
                <boxGeometry args={[0.12 + ((e >> i) & 1) * 0.1, 0.09, 0.08]} />
              </mesh>
            ))}
            <Print text={String(e)} height={0.44} weight={700} glow color={on ? (bad ? '#ff9a7c' : '#ffd27a') : '#dbe7f7'} position={[0, 0, 0.05]} />
          </group>
        );
      }}
    </Press>
  );
}

const face = new THREE.CircleGeometry(1.12, 72);
const rim = new THREE.TorusGeometry(1.14, 0.05, 12, 72);
const enamel = new THREE.MeshStandardMaterial({ color: '#141d28', roughness: 0.55, metalness: 0.15, envMapIntensity: 0.5 });
const cellMaterial = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
const cell = new THREE.PlaneGeometry(0.06, 0.2);
const needle = new THREE.BoxGeometry(0.05, 0.86, 0.04).translate(0, 0.4, 0);
const MAX_CELLS = 160;
const REACHED = new THREE.Color('#5a8fc4'), DARK = new THREE.Color('#223040'), GOAL = new THREE.Color('#43d17c'), LOST = new THREE.Color('#ff5a3d');

/**
 * φ cells, and a hand that goes e of them for every one that d counts. The cells it can ever stand on
 * are lit; a blank that shares a factor with φ leaves cell 1 dark, and then no d will do.
 */
function PhiDial({ phi, e, d }: { phi: number | null; e: number | null; d: number | null }) {
  const cells = useRef<THREE.InstancedMesh>(null);
  const hand = useRef<THREE.Group>(null);
  const n = phi !== null && phi >= 2 && phi <= MAX_CELLS ? phi : 0;
  const step = n && e !== null ? Number(gcd(BigInt(e), BigInt(n))) : 0;
  useLayoutEffect(() => {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), axis = new THREE.Vector3(0, 0, 1);
    const mesh = cells.current!;
    mesh.count = n;
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * TURN;
      mesh.setMatrixAt(i, m.compose(p.set(Math.sin(a) * 0.97, Math.cos(a) * 0.97, 0.012), q.setFromAxisAngle(axis, -a), one));
      const reach = step > 0 && i % step === 0;
      mesh.setColorAt(i, i === 1 ? (step === 0 || reach ? GOAL : LOST) : reach ? REACHED : DARK);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [n, step]);
  const run = n && e !== null && d !== null ? Math.min(400, (e * d) / n - Math.floor((e * d) / n) + Math.min(6, Math.floor((e * d) / n))) : 0;
  const a = useSpring(run * TURN, 46, 13);
  useFrame(() => {
    hand.current!.rotation.z = -a.current;
  });
  const rest = n && e !== null && d !== null ? (e * d) % n : null;
  return (
    <group>
      <mesh geometry={face} material={enamel} />
      <mesh geometry={rim} material={material('brass')} />
      <instancedMesh ref={cells} args={[cell, cellMaterial, MAX_CELLS]} frustumCulled={false} />
      <group ref={hand} position={[0, 0, 0.06]}>
        <mesh geometry={needle} material={material('copper', '#ffb27a')} castShadow />
      </group>
      <mesh material={material('blackSteel')} position={[0, 0, 0.1]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.36, 0.38, 0.1, 40]} />
      </mesh>
      <Print text={rest === null ? '?' : String(rest)} height={0.5} weight={700} glow color={rest === 1 ? '#8df0b4' : '#ffd27a'} position={[0, 0, 0.16]} />
    </group>
  );
}

const num = (t: string) => (/^\d{1,6}$/.test(t) ? Number(t) : null);

export function KeyShop({ state, dispatch, live, cells, lapped, onLap }: { state: T05State; dispatch: (a: T05Action) => void; live: boolean; cells: RefObject<number>; lapped: boolean; onLap: () => void }) {
  const phi = num(state.phi), d = num(state.d);
  const { e } = state;
  const shares = useMemo(() => (phi !== null && phi > 0 && e !== null ? Number(gcd(BigInt(e), BigInt(phi))) : 1), [phi, e]);
  const field = (name: 'n' | 'phi' | 'd') => (text: string) => dispatch({ type: 'field', field: name, text });
  return (
    <group position={[-3.95, 0.2, 0.6]} rotation={[-0.2, 0, 0]} scale={1.18}>
      <Block mat="iron" size={[7.7, 5.5, 0.3]} position={[0, 2.4, -0.22]} bevel={0.1} />
      <Block mat="walnut" tint="#7f6450" size={[7.4, 5.2, 0.1]} position={[0, 2.4, -0.09]} bevel={0.05} />
      <Block mat="brass" size={[7.4, 0.05, 0.14]} position={[0, 2.46, -0.06]} cast={false} />

      <group position={[-2.94, 3.98, 0.06]}>
        <Wheels cells={cells} live={live} onLap={onLap} />
      </group>
      <Plate text={lapped ? `走了 ${MOD} 格，两个红点才又碰上` : '点轮子，看红点几格后再碰上'} position={[-1.75, 2.78, 0.02]} width={3.6} height={0.38} size={0.35} color={lapped ? '#8df0b4' : undefined} />
      <Print text="表盘的格数 n" height={0.36} glow align="left" color="#ffe2a8" position={[0.38, 4.42, 0]} />
      <Print text={`${P} × ${Q}，公开`} height={0.34} glow align="left" color="#c9d6e8" position={[0.38, 4.06, 0]} />
      <Digits text={state.n} position={[2.95, 4.22, 0]} live={live} onChange={field('n')} />
      <Print text="藏起来的数 φ" height={0.36} glow align="left" color="#ffe2a8" position={[0.38, 3.32, 0]} />
      <Print text={`(${P}−1) × (${Q}−1)`} height={0.34} glow align="left" color="#c9d6e8" position={[0.38, 2.96, 0]} />
      <Digits text={state.phi} position={[2.95, 3.12, 0]} live={live} onChange={field('phi')} />

      <Print text="公钥 e：挑一把钥匙坯" height={0.36} glow align="left" color="#ffe2a8" position={[-3.55, 2.14, 0]} />
      <Block mat="brass" size={[3.4, 0.07, 0.16]} position={[-1.9, 1.86, 0]} bevel={0.02} />
      {E_CHOICES.map((x, i) => (
        <group key={x} position={[-3.2 + i * 0.66, 1.56, 0.12]}>
          <Blank e={x} on={e === x} bad={e === x && shares > 1} live={live} onPick={() => dispatch({ type: 'pickE', e: x })} />
        </group>
      ))}
      <Plate text={e === null ? '还没挑' : phi === null ? `挑了 ${e}` : shares > 1 ? `${e} 和 ${phi} 都能被 ${shares} 整除，卡住` : `${e} 和 ${phi} 没有公因数`} position={[-1.85, 0.06, 0.02]} width={3.5} height={0.38} size={0.34} color={e === null ? undefined : shares > 1 ? '#ff9a7c' : phi === null ? undefined : '#8df0b4'} />

      <group position={[0.98, 1.36, 0.04]} scale={0.88}>
        <PhiDial phi={phi} e={e} d={d} />
      </group>
      <Print text="私钥 d" height={0.36} glow color="#ffe2a8" position={[2.95, 2.14, 0]} />
      <Digits text={state.d} position={[2.95, 1.34, 0]} live={live} onChange={field('d')} />
      <Plate
        text={e !== null && d !== null && phi !== null && phi > 0 ? `${e}×${d}=${e * d}，余 ${(e * d) % phi}` : '让小指针停在 1'}
        position={[1.92, 0.06, 0.02]}
        width={3.3}
        height={0.38}
        size={0.35}
        color={e !== null && d !== null && phi !== null && phi > 0 && (e * d) % phi === 1 ? '#8df0b4' : undefined}
      />
    </group>
  );
}
