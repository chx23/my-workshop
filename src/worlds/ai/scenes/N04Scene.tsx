import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { sfx } from '../../../platform/audio/sfx.ts';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { COLORS, DieFloor, GlowLine, InstancedCells, Label, PulseRing, glowColor, type CellSpec, type V3 } from '../../../platform/three/primitives.tsx';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { evaluateMlpPoint } from '../engine/autograd.ts';
import { BOWL_MIN, BOWL_START, lineLoss, type WB } from '../engine/descent.ts';
import { LOGIC_GATE_DATASETS } from '../engine/datasets.ts';
import { fmt } from '../levels/common.ts';
import { BOWL_BUDGET, BOWL_TARGET, MAX_TRAIL, MLP_LRS, bowlTrail, trainedNet, type N04Action, type N04LevelState } from '../levels/N04.runtime.ts';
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

const TRAIL_LIFE = 1.3;

/**
 * The parameter ball: glossy, eased toward its target, dragging a comet trail of small glowing
 * beads that fade with age (so a long jump leaves a visible streak, then the slope is clean again).
 */
function Ball({ target, color, trail }: { target: V3; color: string; trail: number }) {
  const ref = useRef<THREE.Mesh>(null);
  const beads = useRef<THREE.InstancedMesh>(null);
  const mem = useMemo(() => ({ pos: new Float32Array(trail * 3), born: new Float32Array(trail).fill(-1e9), head: 0, last: new THREE.Vector3(1e9, 0, 0), m: new THREE.Matrix4(), q: new THREE.Quaternion(), v: new THREE.Vector3(), s: new THREE.Vector3(), live: false }), [trail]);
  // instance matrices start as identity (unit spheres at the origin): collapse them until used
  useLayoutEffect(() => {
    const b = beads.current;
    if (!b) return;
    mem.s.setScalar(1e-4);
    mem.v.set(0, 0, 0);
    for (let i = 0; i < trail; i += 1) b.setMatrixAt(i, mem.m.compose(mem.v, mem.q, mem.s));
    b.instanceMatrix.needsUpdate = true;
  }, [mem, trail]);
  useFrame(({ clock }, dt) => {
    const m = ref.current;
    if (!m) return;
    const reduced = stageBridge.motionReduced();
    const k = reduced ? 1 : 1 - Math.exp(-dt * 7);
    m.position.x += (target[0] - m.position.x) * k;
    m.position.y += (target[1] - m.position.y) * k;
    m.position.z += (target[2] - m.position.z) * k;
    const b = beads.current;
    if (!b) return;
    b.visible = !reduced;
    if (reduced) return;
    const now = clock.elapsedTime;
    if (mem.last.x > 1e8) mem.last.copy(m.position);
    if (m.position.distanceToSquared(mem.last) > 0.012) {
      mem.last.copy(m.position);
      const i = mem.head;
      mem.pos[i * 3] = m.position.x;
      mem.pos[i * 3 + 1] = m.position.y;
      mem.pos[i * 3 + 2] = m.position.z;
      mem.born[i] = now;
      mem.head = (i + 1) % trail;
      mem.live = true;
    }
    if (!mem.live) return;
    let any = false;
    for (let i = 0; i < trail; i += 1) {
      const life = 1 - (now - mem.born[i]) / TRAIL_LIFE;
      const sc = life > 0 ? 0.2 * life : 0;
      if (life > 0) any = true;
      mem.v.set(mem.pos[i * 3], mem.pos[i * 3 + 1], mem.pos[i * 3 + 2]);
      mem.s.setScalar(Math.max(1e-4, sc));
      b.setMatrixAt(i, mem.m.compose(mem.v, mem.q, mem.s));
    }
    b.instanceMatrix.needsUpdate = true;
    mem.live = any;
  });
  return (
    <group>
      <mesh ref={ref} position={[...target]}>
        <sphereGeometry args={[0.3, 32, 32]} />
        <meshPhysicalMaterial color={color} emissive={color} emissiveIntensity={0.75} metalness={0.25} roughness={0.16} clearcoat={1} clearcoatRoughness={0.08} />
      </mesh>
      <instancedMesh ref={beads} args={[undefined, undefined, trail]} frustumCulled={false}>
        <sphereGeometry args={[1, 10, 10]} />
        <meshBasicMaterial color={glowColor(color, 1.6)} transparent opacity={0.7} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </instancedMesh>
    </group>
  );
}

/** Walks a counter up to `total` one step every ~0.22 s, so a 5-step move plays as 5 hops. */
function useChase(total: number): number {
  const [shown, setShown] = useState(total);
  const acc = useRef(0);
  useFrame((_, dt) => {
    if (shown === total) return;
    if (shown > total || stageBridge.motionReduced()) {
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

/** Loss values that get a contour line on the bowl (denser near the bottom, where the ball settles). */
const CONTOUR_LOSSES = [0.25, 0.75, 1.5, 2.75, 4.5, 7, 10, 14, 18.5];
const CONTOURS = { levels: CONTOUR_LOSSES.map(lossY), color: glowColor(COLORS.ink, 0.9), opacity: 0.5 } as const;

/**
 * Where the next step would land, shown while the pointer is over the bowl: a ghost bead and a
 * ring, faded in and out (always mounted, so hovering never compiles a material).
 */
function NextStepGhost({ at: p, show, color }: { at: V3; show: boolean; color: string }) {
  const g = useRef<THREE.Group>(null);
  const mats = useRef<THREE.MeshBasicMaterial[]>([]);
  const a = useRef(0);
  useFrame((_, dt) => {
    const target = show ? 1 : 0;
    a.current += (target - a.current) * (stageBridge.motionReduced() ? 1 : 1 - Math.exp(-dt * 10));
    if (g.current) g.current.visible = a.current > 0.01;
    mats.current[0] && (mats.current[0].opacity = a.current * 0.45);
    mats.current[1] && (mats.current[1].opacity = a.current * 0.9);
  });
  return (
    <group ref={g} position={[...p]} visible={false}>
      <mesh>
        <sphereGeometry args={[0.24, 20, 20]} />
        <meshBasicMaterial ref={(m) => void (m && (mats.current[0] = m))} color={glowColor(color, 1.2)} transparent opacity={0} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh position={[0, -0.18, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.34, 0.42, 40]} />
        <meshBasicMaterial ref={(m) => void (m && (mats.current[1] = m))} color={glowColor(color, 1.8)} transparent opacity={0} depthWrite={false} toneMapped={false} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

/** The readout on the near and right verniers tracks the same (w,b) as the rolling ball. */
function Verniers({ point, high, alarm }: { point: WB; high: boolean; alarm: boolean }) {
  const x0 = toX(W_SPAN[0]), x1 = toX(W_SPAN[1]);
  const z0 = toZ(B_SPAN[1]), z1 = toZ(B_SPAN[0]);
  const ticks = useMemo(() => {
    const parts: CellSpec[] = [];
    const n = high ? 10 : 2;
    for (let i = Math.ceil(W_SPAN[0] * n); i <= W_SPAN[1] * n; i++) {
      parts.push({ position: [toX(i / n), -0.08, z1 + 0.29], scale: [0.025, 0.035, i % n ? 0.11 : 0.29], color: i % n ? COLORS.ink3 : COLORS.ink });
    }
    for (let i = Math.ceil(B_SPAN[0] * n); i <= B_SPAN[1] * n; i++) {
      parts.push({ position: [x1 + 0.29, -0.08, toZ(i / n)], scale: [i % n ? 0.11 : 0.29, 0.035, 0.025], color: i % n ? COLORS.ink3 : COLORS.ink });
    }
    return parts;
  }, [high, x1, z1]);
  return (
    <group>
      <mesh position={[(x0 + x1) / 2, -0.35, (z0 + z1) / 2]}>
        <boxGeometry args={[x1 - x0 + 1, 0.5, z1 - z0 + 1]} />
        <meshStandardMaterial color={COLORS.ink3} metalness={0.78} roughness={0.33} />
      </mesh>
      <InstancedCells size={1} cells={ticks} emissive={0.42} />
      <group position={[toX(point.w), 0.03, z1 + 0.31]}>
        <mesh>
          <boxGeometry args={[0.15, 0.24, 0.58]} />
          <meshStandardMaterial color={COLORS.gold} emissive={alarm ? COLORS.coral : COLORS.gold} emissiveIntensity={0.5} metalness={0.6} />
        </mesh>
        <Label position={[0, 0, 0.6]} tone={alarm ? 'coral' : 'gold'} size="sm">{alarm ? '越界前' : ''}斜率 w = {fmt(point.w, 2)}</Label>
      </group>
      <group position={[x1 + 0.31, 0.03, toZ(point.b)]}>
        <mesh>
          <boxGeometry args={[0.58, 0.24, 0.15]} />
          <meshStandardMaterial color={COLORS.cyan} emissive={alarm ? COLORS.coral : COLORS.cyan} emissiveIntensity={0.5} metalness={0.6} />
        </mesh>
        <Label position={[0.86, 0, 0]} tone={alarm ? 'coral' : 'cyan'} size="sm">{alarm ? '越界前' : ''}截距 b = {fmt(point.b, 2)}</Label>
      </group>
    </group>
  );
}

function Bowl({ state, quality, dispatch, autoPlaying }: { state: N04LevelState; quality: LevelViewProps<N04LevelState, N04Action>['quality']; dispatch: LevelViewProps<N04LevelState, N04Action>['dispatch']; autoPlaying: boolean }) {
  const full = useMemo(() => bowlTrail(state), [state.bowlLrs]); // eslint-disable-line react-hooks/exhaustive-deps
  const [hover, setHover] = useState(false);
  // Clicking the bowl is the panel's 「走一步」: one step of size η along the downhill gradient.
  const canStep = !autoPlaying && state.bowlLrs.length < MAX_TRAIL;
  const next = useMemo(() => bowlTrail({ ...state, bowlLrs: [...state.bowlLrs, state.lr] }).at(-1) as WB, [state.bowlLrs, state.lr]); // eslint-disable-line react-hooks/exhaustive-deps
  const nextIn = inBowl(next);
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
      <Verniers point={shown.at(-1) ?? BOWL_START} high={quality === 'high'} alarm={out} />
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
        finish="satin"
        contours={CONTOURS}
        onClick={
          canStep
            ? (e) => {
                if (e.delta > 6) return; // an orbit drag, not a click
                e.stopPropagation();
                sfx('tick', { pitch: 1.2 });
                dispatch({ type: 'step', count: 1 });
              }
            : undefined
        }
        onPointerOver={(e) => {
          if (!canStep) return;
          e.stopPropagation();
          setHover(true);
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          setHover(false);
          document.body.style.cursor = '';
        }}
      />
      <NextStepGhost at={nextIn ? at(next, 0.22) : at(BOWL_START, 0.22)} show={hover && canStep && nextIn && !out} color={COLORS.ink} />
      {hover && canStep ? (
        <Label position={[ballPos[0], ballPos[1] + 0.9, ballPos[2]]} size="sm" tone={nextIn && !out ? 'default' : 'coral'}>
          {out ? '小球已飞出碗外，可以「放回起点」' : nextIn ? `点击碗面：按 η = ${state.lr} 走一步` : '再走一步就会冲出碗'}
        </Label>
      ) : null}
      <mesh position={[toX(BOWL_MIN.w), 0.03, toZ(BOWL_MIN.b)]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.32, 0.42, 40]} />
        <meshBasicMaterial color={COLORS.green} toneMapped={false} />
      </mesh>
      <Label position={[toX(BOWL_MIN.w), -0.5, toZ(BOWL_MIN.b)]} size="sm" tone="green">
        谷底
      </Label>
      {shown.length > 1 ? <GlowLine points={shown.map((p) => at(p, 0.1))} color={out ? COLORS.coral : COLORS.gold} width={2.5} /> : null}
      <InstancedCells cells={dots} size={0.12} emissive={0.8} />
      <Ball target={ballPos} color={out ? COLORS.coral : reached ? COLORS.green : COLORS.gold} trail={quality === 'low' ? 14 : 36} />
      {reached ? <PulseRing position={[toX(BOWL_MIN.w), 0.05, toZ(BOWL_MIN.b)]} color={COLORS.green} radius={1.6} trigger={steps} /> : null}
      <Label position={[OX, 5.2, toZ(B_SPAN[1])]} size="lg" tone={out ? 'coral' : reached ? 'green' : 'accent'}>
        {out ? `η = ${state.bowlLrs[state.bowlLrs.length - 1]}：小球冲出了碗` : steps === 0 ? `η = ${state.lr}，小球在起点` : `第 ${steps} 步，损失 ${fmt(loss, 3)}${steps > BOWL_BUDGET ? '（超过 12 步）' : ''}`}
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

export function N04Scene({ state, quality, dispatch, autoPlaying }: LevelViewProps<N04LevelState, N04Action>) {
  return (
    <group>
      <DieFloor size={48} y={-0.6} color={COLORS.world.ai} />
      {state.round === 0 ? <Bowl state={state} quality={quality} dispatch={dispatch} autoPlaying={autoPlaying} /> : <Net state={state} quality={quality} />}
    </group>
  );
}
