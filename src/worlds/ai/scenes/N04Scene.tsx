import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, useState } from 'react';
import type * as THREE from 'three';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { COLORS, DieFloor, GlowLine, InstancedCells, Label, PulseRing, type CellSpec, type V3 } from '../../../platform/three/primitives.tsx';
import { prefersReducedMotion } from '../../../platform/three/quality.ts';
import { evaluateMlpPoint } from '../engine/autograd.ts';
import { BOWL_MIN, BOWL_START, lineLoss, type WB } from '../engine/descent.ts';
import { LOGIC_GATE_DATASETS } from '../engine/datasets.ts';
import { fmt } from '../levels/common.ts';
import { BOWL_BUDGET, BOWL_TARGET, MLP_LRS, bowlTrail, trainedNet, type N04Action, type N04LevelState } from '../levels/N04.runtime.ts';
import { Ribbon } from './Ribbon.tsx';
import { Surface3D, mixRgb, rgb } from './Surface3D.tsx';

/* ---------- round 1: the loss bowl ---------- */

const K = 0.92;
const OX = -3;
const W_SPAN = [-2.2, 6.2] as const;
const B_SPAN = [-2.6, 4.6] as const;
const toX = (w: number) => OX + (w - BOWL_MIN.w) * K;
const toZ = (b: number) => -(b - BOWL_MIN.b) * K;
const fromX = (x: number) => (x - OX) / K + BOWL_MIN.w;
const fromZ = (z: number) => -z / K + BOWL_MIN.b;
const LMAX = 22;
const lossY = (l: number) => Math.min(l, LMAX) * 0.17;
const inBowl = (p: WB) => p.w >= W_SPAN[0] && p.w <= W_SPAN[1] && p.b >= B_SPAN[0] && p.b <= B_SPAN[1] && lineLoss(p) <= LMAX;
const at = (p: WB, lift = 0.22): V3 => [toX(p.w), lossY(lineLoss(p)) + lift, toZ(p.b)];

function Ball({ target, color }: { target: V3; color: string }) {
  const ref = useRef<THREE.Mesh>(null);
  const reduced = prefersReducedMotion();
  useFrame((_, dt) => {
    const m = ref.current;
    if (!m) return;
    const k = reduced ? 1 : 1 - Math.exp(-dt * 7);
    m.position.x += (target[0] - m.position.x) * k;
    m.position.y += (target[1] - m.position.y) * k;
    m.position.z += (target[2] - m.position.z) * k;
  });
  return (
    <mesh ref={ref} position={[...target]}>
      <sphereGeometry args={[0.3, 28, 28]} />
      <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.9} />
    </mesh>
  );
}

/** Walks a counter up to `total` one step every ~0.22 s, so a 5-step move plays as 5 hops. */
function useChase(total: number): number {
  const [shown, setShown] = useState(total);
  const acc = useRef(0);
  useFrame((_, dt) => {
    if (shown === total) return;
    if (shown > total || prefersReducedMotion()) {
      setShown(total);
      return;
    }
    acc.current += dt;
    if (acc.current > 0.22) {
      acc.current = 0;
      setShown(shown + 1);
    }
  });
  return Math.min(shown, total);
}

function Bowl({ state, quality }: { state: N04LevelState; quality: LevelViewProps<N04LevelState, N04Action>['quality'] }) {
  const full = useMemo(() => bowlTrail(state), [state.bowlLrs]); // eslint-disable-line react-hooks/exhaustive-deps
  const hop = useChase(full.length - 1);
  const trail = full.slice(0, hop + 1);
  const shown = trail.filter(inBowl);
  const out = shown.length < trail.length;
  const last = trail[trail.length - 1];
  const loss = lineLoss(last);
  const steps = hop;
  const reached = !out && loss < BOWL_TARGET;
  const lo = rgb(COLORS.cyan);
  const mid = rgb(COLORS.world.ai);
  const hi = rgb(COLORS.coral);
  const dots: CellSpec[] = shown.map((p, i) => ({ position: at(p, 0.08), color: i === 0 ? COLORS.ink : COLORS.gold }));
  const ballPos: V3 = out ? (() => { const p = shown[shown.length - 1] ?? BOWL_START; const a = at(p); return [a[0], a[1] + 4.5, a[2]]; })() : at(last);
  return (
    <group>
      <Surface3D
        deps="bowl"
        res={quality === 'low' ? 28 : 56}
        x={[toX(W_SPAN[0]), toX(W_SPAN[1])]}
        z={[toZ(B_SPAN[1]), toZ(B_SPAN[0])]}
        height={(x, z) => lossY(lineLoss({ w: fromX(x), b: fromZ(z) }))}
        color={(y) => {
          const t = y / lossY(LMAX);
          return t < 0.4 ? mixRgb(lo, mid, t / 0.4) : mixRgb(mid, hi, (t - 0.4) / 0.6);
        }}
        opacity={0.72}
        wire
      />
      <mesh position={[toX(BOWL_MIN.w), 0.03, toZ(BOWL_MIN.b)]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.32, 0.42, 40]} />
        <meshBasicMaterial color={COLORS.green} toneMapped={false} />
      </mesh>
      <Label position={[toX(BOWL_MIN.w), -0.5, toZ(BOWL_MIN.b)]} size="sm" tone="green">
        谷底
      </Label>
      {shown.length > 1 ? <GlowLine points={shown.map((p) => at(p, 0.1))} color={out ? COLORS.coral : COLORS.gold} width={2.5} /> : null}
      <InstancedCells cells={dots} size={0.12} emissive={0.8} />
      <Ball target={ballPos} color={out ? COLORS.coral : reached ? COLORS.green : COLORS.gold} />
      {reached ? <PulseRing position={[toX(BOWL_MIN.w), 0.05, toZ(BOWL_MIN.b)]} color={COLORS.green} radius={1.6} trigger={steps} /> : null}
      <Label position={[OX, 5.2, toZ(B_SPAN[1])]} size="lg" tone={out ? 'coral' : reached ? 'green' : 'accent'}>
        {out ? `η = ${state.bowlLrs[state.bowlLrs.length - 1]}：小球冲出了碗` : steps === 0 ? `η = ${state.lr}，小球在起点` : `第 ${steps} 步，损失 ${fmt(loss, 3)}${steps > BOWL_BUDGET ? '（超过 12 步）' : ''}`}
      </Label>
      <Label position={[toX(W_SPAN[1]) + 0.6, 0, toZ(BOWL_MIN.b)]} size="sm" tone="dim">
        斜率 w
      </Label>
      <Label position={[toX(BOWL_MIN.w), 0, toZ(B_SPAN[1]) - 0.6]} size="sm" tone="dim">
        截距 b
      </Label>
    </group>
  );
}

/* ---------- round 2: a real network learning XOR ---------- */

const LR_COLOR: Readonly<Record<number, string>> = { [MLP_LRS[0]]: COLORS.cyan, [MLP_LRS[1]]: COLORS.gold, [MLP_LRS[2]]: COLORS.world.ai };

function Net({ state, quality }: { state: N04LevelState; quality: LevelViewProps<N04LevelState, N04Action>['quality'] }) {
  const net = useMemo(() => trainedNet(state), [state.segments]); // eslint-disable-line react-hooks/exhaustive-deps
  const hist = net.lossHistory;
  const lo = rgb(COLORS.bit0);
  const hi = rgb(COLORS.world.ai);
  const S = 4.4;
  const O: V3 = [-1.2, 0, 0];
  const X0 = -12.4;
  const ribbons: { pts: [number, number][]; lr: number }[] = [];
  let step = 0;
  for (const seg of state.segments) {
    const pts = hist.filter((h) => h.step >= step && h.step <= step + seg.steps).map((h) => [X0 + h.step * 0.055, 0.4 + h.loss * 11] as [number, number]);
    ribbons.push({ pts, lr: seg.lr });
    step += seg.steps;
  }
  const lastLoss = hist[hist.length - 1].loss;
  return (
    <group>
      {/* loss curve wall */}
      <mesh position={[X0 + 4.125, 0.4, -0.4]}>
        <boxGeometry args={[8.25, 0.02, 0.02]} />
        <meshBasicMaterial color={COLORS.ink3} />
      </mesh>
      {ribbons.map((r, i) => (r.pts.length > 1 ? <Ribbon key={i} points={r.pts} z={0} width={0.35} color={LR_COLOR[r.lr]} deps={`${i}-${r.lr}-${r.pts.length}`} /> : null))}
      <Label position={[X0, 3.4, 0]} size="sm" tone="dim">
        损失
      </Label>
      <Label position={[X0 + 8.6, 0.3, 0]} size="sm" tone="dim">
        训练步数
      </Label>
      <Label position={[X0 + 4.1, 4.6, 0]} size="lg" tone={lastLoss < 0.05 ? 'green' : 'accent'}>
        训练 {net.step} 步，损失 {fmt(lastLoss, 4)}
      </Label>
      {/* what the network currently answers */}
      <Surface3D
        deps={`net${net.step}-${state.segments.length}`}
        res={quality === 'low' ? 18 : 32}
        x={[O[0] - S * 0.75, O[0] + S * 0.75]}
        z={[-S * 0.75, S * 0.75]}
        height={(x, z) => (evaluateMlpPoint(net.params, [(x - O[0]) / S + 0.5, 0.5 - z / S], 'tanh').prediction) * 2}
        color={(y) => mixRgb(lo, hi, y / 2)}
        opacity={0.8}
        wire
      />
      {LOGIC_GATE_DATASETS.XOR.points.map((p, i) => (
        <mesh key={i} position={[O[0] + (p.input[0] - 0.5) * S, p.target * 2 + 0.25, (0.5 - p.input[1]) * S]}>
          <sphereGeometry args={[0.22, 20, 20]} />
          <meshStandardMaterial color={p.target ? COLORS.gold : COLORS.bit0} emissive={p.target ? COLORS.gold : COLORS.ink3} emissiveIntensity={0.7} />
        </mesh>
      ))}
      <Label position={[O[0], 3.3, -S * 0.75]} size="sm" tone="dim">
        网络对异或四个点的回答
      </Label>
    </group>
  );
}

export function N04Scene({ state, quality }: LevelViewProps<N04LevelState, N04Action>) {
  return (
    <group>
      <DieFloor size={48} y={-0.6} color={COLORS.world.ai} />
      {state.round === 0 ? <Bowl state={state} quality={quality} /> : <Net state={state} quality={quality} />}
    </group>
  );
}
