import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../../platform/audio/sfx.ts';
import { PushButton, useHot, useSpring } from '../../../../platform/three/kit/controls.tsx';
import { Block } from '../../../../platform/three/kit/displays.tsx';
import { material } from '../../../../platform/three/kit/materials.ts';
import type { V3 } from '../../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../../platform/three/stageBridge.ts';
import { useBenchDrag } from '../../../../platform/three/useBenchDrag.ts';
import { ADD_ONE_MACHINE, BLANK, readAt, rightStar, runTm, tapeFromString } from '../../engine/turing.ts';
import { TUBE_MAX } from '../../levels/T02.runtime.ts';
import { Plate, Print } from '../kit.tsx';
import { INK } from './TapeMachine.tsx';

const D = 0.33;
const R = 0.21;
const BASE = 1.16;
const TOP = BASE + D * (TUBE_MAX + 0.6);
const ball = new THREE.SphereGeometry(D / 2 - 0.004, 24, 16);
const tube = new THREE.CylinderGeometry(R, R, TOP - BASE, 32, 1, true);
const ringGeometry = new THREE.TorusGeometry(R + 0.07, 0.05, 12, 40).rotateX(Math.PI / 2);
const collar = new THREE.CylinderGeometry(R + 0.09, R + 0.13, 0.16, 32);
const glassTube = new THREE.MeshPhysicalMaterial({ color: '#cfe3ee', roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.17, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.7 });

/** Where ball `i` of `n` stands while the column is still settling by `slip` balls and the last one is falling. */
export function ballHeight(i: number, n: number, slip: number, fall: number): number {
  const rest = i + slip;
  return i === n - 1 ? rest + fall * (TUBE_MAX + 1.6 - rest) : rest;
}

/** One counter: balls in a glass tube, a ring to bet with, and the same number written on tape. */
export function Tube({ x, name, value, working, bet, settled, live, onBet }: {
  x: number;
  name: string;
  value: bigint;
  /** This counter is what the machine is busy with. */
  working: boolean;
  bet: number | null;
  /** The program has halted: the bet can be compared. */
  settled: boolean;
  live: boolean;
  onBet: ((v: number) => void) | null;
}) {
  const n = Number(value > BigInt(TUBE_MAX) ? BigInt(TUBE_MAX) : value);
  const balls = useRef<THREE.InstancedMesh>(null);
  const fly = useRef({ slip: 0, fall: 0, v: 0 });
  const seen = useRef(n);
  if (seen.current !== n) {
    const d = n - seen.current;
    seen.current = n;
    if (!stageBridge.motionReduced()) {
      if (d > 0) fly.current = { slip: 0, fall: 1, v: 0 };
      else fly.current = { slip: Math.min(-d, 4), fall: 0, v: 0 };
    }
  }
  const m = useMemo(() => new THREE.Matrix4(), []);
  useFrame((_, raw) => {
    const f = fly.current;
    const dt = Math.min(raw, 0.04);
    if (f.fall > 0) {
      f.v += dt * 26;
      f.fall = Math.max(0, f.fall - f.v * dt);
    }
    f.slip = f.slip > 0.004 ? f.slip * Math.exp(-dt * 13) : 0;
    const mesh = balls.current!;
    for (let i = 0; i < n; i += 1) mesh.setMatrixAt(i, m.makeTranslation(0, BASE + D * (0.52 + ballHeight(i, n, f.slip, f.fall)), 0));
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
  });
  const bits = value > 999n ? '' : value.toString(2);
  const right = settled && bet !== null ? BigInt(bet) === value : null;
  return (
    <group position={[x, 0, 0]}>
      <Block mat="iron" size={[1.02, 0.5, 1.0]} position={[0, 0.24, 0.06]} bevel={0.07} />
      <Block mat="brass" tint={working ? '#ffd587' : undefined} size={[0.76, 0.66, 0.7]} position={[0, 0.78, 0]} bevel={0.07} />
      <Block mat="enamel" tint={working ? '#3a2408' : '#14201f'} size={[0.62, 0.54, 0.05]} position={[0, 0.79, 0.35]} bevel={0.04} cast={false} />
      <Print text={name.slice(0, 5)} mono weight={700} height={name.length > 1 ? 0.3 : 0.58} glow color={working ? '#ffd27a' : '#f3e0b4'} position={[0, 0.79, 0.38]} />
      <mesh geometry={collar} material={material('brass')} position={[0, BASE - 0.02, 0]} castShadow />
      <mesh geometry={collar} material={material('brass')} position={[0, TOP, 0]} rotation={[Math.PI, 0, 0]} />
      <instancedMesh ref={balls} args={[ball, material('steel', '#e6ebf2'), TUBE_MAX]} castShadow frustumCulled={false} />
      <mesh geometry={tube} material={glassTube} position={[0, (TOP + BASE) / 2, 0]} renderOrder={3} />
      {[5, 10].map((k) => (
        <group key={k} position={[-R - 0.16, BASE + D * k, 0]}>
          <Block mat="brass" size={[0.14, 0.025, 0.04]} cast={false} />
        </group>
      ))}
      <group position={[0, 0.27, 0.6]} rotation={[-0.35, 0, 0]}>
        <Block mat="blackSteel" size={[0.98, 0.5, 0.08]} bevel={0.04} cast={false} />
        <Print text={value > 999n ? '太多' : String(value)} mono={value <= 999n} weight={700} height={value > 99n ? 0.34 : 0.46} glow color={value > BigInt(TUBE_MAX) ? '#ff8a6c' : '#ffd587'} position={[0, 0, 0.046]} />
      </group>
      {/* the same number the way the tape machine writes it */}
      <group position={[0, 0.08, 1.3]} rotation={[-Math.PI / 2 + 0.18, 0, 0]}>
        <Block mat="paper" tint="#c9bd9f" size={[1.24, 0.52, 0.02]} bevel={0.008} cast={false} />
        <Print text={bits ? `*${bits}*` : '放不下'} mono={Boolean(bits)} weight={700} height={0.5} color="#40301a" position={[0, 0, 0.013]} />
      </group>
      {onBet ? <BetRing value={bet} right={right} live={live} onBet={onBet} /> : null}
    </group>
  );
}

const ringMaterials = {
  idle: new THREE.MeshPhysicalMaterial({ color: '#7fd6e6', emissive: '#2d93a8', emissiveIntensity: 0.5, roughness: 0.3, clearcoat: 1 }),
  good: new THREE.MeshPhysicalMaterial({ color: '#7bf0a6', emissive: '#22b866', emissiveIntensity: 1, roughness: 0.3, clearcoat: 1 }),
  bad: new THREE.MeshPhysicalMaterial({ color: '#ff9a80', emissive: '#d8401c', emissiveIntensity: 1, roughness: 0.3, clearcoat: 1 }),
};

/** A ring that slides on the tube: "it will stop here". Drag it, or touch the tube where it should go. */
function BetRing({ value, right, live, onBet }: { value: number | null; right: boolean | null; live: boolean; onBet: (v: number) => void }) {
  const root = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Group>(null);
  const { hot, handlers } = useHot(live, 'ns-resize');
  const start = useBenchDrag(live);
  const y = useSpring(BASE + D * (value ?? TUBE_MAX + 0.9), 320, 26);
  useFrame(() => {
    ring.current!.position.y = y.current;
  });
  const down = (e: ThreeEvent<PointerEvent>) => {
    const g = root.current!;
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -g.getWorldPosition(new THREE.Vector3()).z);
    let sent = value;
    start(e, {
      plane,
      move(p) {
        const v = THREE.MathUtils.clamp(Math.round((p.y - BASE) / D), 0, TUBE_MAX);
        if (v === sent) return;
        sent = v;
        sfx('tick', { gain: 0.6 });
        onBet(v);
      },
      finish() {},
    });
  };
  const mat = right === null ? ringMaterials.idle : right ? ringMaterials.good : ringMaterials.bad;
  return (
    <group ref={root}>
      <group ref={ring}>
        <mesh geometry={ringGeometry} material={mat} scale={hot ? 1.14 : 1} castShadow />
        <mesh material={mat} position={[R + 0.17, 0, 0]}>
          <boxGeometry args={[0.18, 0.08, 0.1]} />
        </mesh>
        <group position={[R + 0.44, 0, 0.02]}>
          <Block mat="enamel" tint="#0e2a30" size={[0.4, 0.34, 0.05]} bevel={0.03} cast={false} />
          <Print text={value === null ? '猜' : String(value)} height={0.32} glow weight={700} color={right === null ? '#a9ecf7' : right ? '#8df0b4' : '#ffb09a'} position={[0, 0, 0.03]} />
        </group>
      </group>
      <mesh visible={false} position={[0.1, (BASE + TOP) / 2 + 0.1, 0]} {...handlers} onPointerDown={live ? down : undefined}>
        <boxGeometry args={[0.9, TOP - BASE + 0.8, 0.6]} />
      </mesh>
    </group>
  );
}

/** A trolley on the rail above the tubes: it goes to the counter that is wanted next. */
export function Trolley({ x, x0, x1, busy }: { x: number; x0: number; x1: number; busy: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const at = useSpring(x, 190, 20);
  const dip = useSpring(busy ? 1 : 0, 260, 18);
  useFrame(() => {
    ref.current!.position.x = at.current;
    ref.current!.position.y = TOP + 0.62 - dip.current * 0.12;
  });
  return (
    <group>
      <mesh rotation={[0, 0, Math.PI / 2]} position={[(x0 + x1) / 2, TOP + 0.72, 0]} material={material('steel')} castShadow>
        <cylinderGeometry args={[0.05, 0.05, x1 - x0, 14]} />
      </mesh>
      {[x0, x1].map((p) => (
        <group key={p}>
          <Block mat="brass" size={[0.16, TOP + 0.9, 0.2]} position={[p, (TOP + 0.9) / 2, 0]} bevel={0.04} />
          <Block mat="iron" size={[0.5, 0.18, 0.8]} position={[p, 0.09, 0]} bevel={0.05} />
        </group>
      ))}
      <group ref={ref}>
        <Block mat="walnut" tint="#c49a72" size={[0.72, 0.36, 0.42]} position={[0, 0.12, 0]} bevel={0.06} />
        <Block mat="brass" size={[0.76, 0.06, 0.46]} position={[0, 0.31, 0]} bevel={0.02} />
        <mesh material={material('brass')} position={[0, -0.16, 0]} castShadow>
          <cylinderGeometry args={[0.12, R * 0.9, 0.22, 28]} />
        </mesh>
      </group>
    </group>
  );
}

const STEP_MS = 330;

/** Two machines, one errand: the tape machine and the counter both add one to the same number. */
export function SideBySide({ position, rotation, live }: { position: V3; rotation?: V3; live: boolean }) {
  const [n, setN] = useState(5);
  const [k, setK] = useState<number | null>(null);
  const text = `*${n.toString(2)}*`;
  const run = useMemo(() => runTm(ADD_ONE_MACHINE, tapeFromString(text), rightStar(text)), [text]);
  useEffect(() => {
    if (k === null || k >= run.steps) return;
    const id = window.setTimeout(() => {
      setK(k + 1);
      sfx(k + 1 === run.steps ? 'success' : 'tick', { gain: 0.5 });
    }, stageBridge.motionReduced() ? 0 : STEP_MS);
    return () => window.clearTimeout(id);
  }, [k, run]);
  const done = k !== null && k >= run.steps;
  const frame = run.frames[k ?? 0];
  const count = n + (k !== null && k > 0 ? 1 : 0);
  const start = () => {
    if (done) {
      const next = n >= TUBE_MAX - 1 ? 1 : n + 1;
      setN(next);
      setK(null);
      return;
    }
    if (k === null) setK(0);
  };
  const cells = 6;
  const from = text.length - cells;
  return (
    <group position={[...position]} rotation={rotation ? [...rotation] : undefined}>
      <Block mat="walnut" tint="#a07e62" size={[3.7, 4.2, 0.2]} position={[0, 2.1, -0.14]} bevel={0.06} />
      <Block mat="brass" size={[3.76, 0.08, 0.26]} position={[0, 4.2, -0.12]} bevel={0.02} />
      <Plate text={done ? '一样的结果' : '同一件事：加一'} position={[0, 3.82, 0.02]} width={3.3} height={0.5} size={0.42} color={done ? '#8df0b4' : undefined} />
      <Print text={`图灵机：${ADD_ONE_MACHINE.rules.length} 张牌，${k === null ? '几步？' : `${Math.min(k, run.steps)} 步`}`} height={0.36} glow color="#f0dcb4" position={[0, 3.26, 0.0]} />
      <group position={[-(cells - 1) * 0.26, 2.7, 0.02]}>
        {Array.from({ length: cells }, (_, i) => {
          const at = from + i;
          const s = readAt(frame.tape, at);
          return (
            <group key={i} position={[i * 0.52, 0, 0]}>
              <Block mat="paper" tint={at === frame.head ? '#ffe2a0' : '#c9bd9f'} size={[0.5, 0.56, 0.04]} bevel={0.01} cast={false} />
              {s === BLANK ? null : <Print text={s} mono weight={700} height={0.5} color={INK[s] ?? '#241608'} position={[0, 0, 0.024]} />}
              {at === frame.head ? <Block mat="copper" tint="#ff9a4d" size={[0.16, 0.12, 0.08]} position={[0, -0.36, 0.02]} bevel={0.03} cast={false} /> : null}
            </group>
          );
        })}
      </group>
      <Print text={`玻璃管：1 块牌，${k === null ? '几步？' : `${Math.min(k, 1)} 步`}`} height={0.36} glow color="#f0dcb4" position={[0, 1.96, 0]} />
      <group position={[-(TUBE_MAX - 1) * 0.16, 1.5, 0.06]}>
        {Array.from({ length: TUBE_MAX }, (_, i) => (
          <mesh key={i} geometry={ball} material={i < count ? material('steel', '#e6ebf2') : material('blackSteel')} position={[i * 0.32, 0, 0]} scale={i < count ? 0.94 : 0.4} />
        ))}
      </group>
      <PushButton position={[-1.1, 0.72, 0.1]} rotation={[Math.PI / 2, 0, 0]} radius={0.28} lit={k === null || done} disabled={!live || (k !== null && !done)} onPress={start} />
      <Print text={done ? '换下一个数' : '一起加一'} height={0.38} glow color="#ffe0a3" position={[0.35, 0.72, 0]} />
    </group>
  );
}
