import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import * as THREE from 'three';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, glowColor, GlowLine, InstancedCells, Label, PulseRing, type CellSpec, type V3 } from '../../../platform/three/primitives.tsx';
import { useFxFlags } from '../../../platform/three/fxStore.ts';
import { useStageCamera } from '../../../platform/three/Stage.tsx';
import { stageBridge } from '../../../platform/three/stageBridge.ts';
import { allDone, canStep, isBlocked, isDone } from '../engine/interleave.ts';
import { activeRun, cycleOf, FORKS, N, strategyName, strategyVerdict, systemOf, type O07Action, type O07State } from '../levels/O07.runtime.ts';
import { procColor } from './common.tsx';

/*
 * A round table seen from above: five philosophers around a glossy tabletop, a plate in front of
 * each and one chopstick between each pair (the lesson calls them forks). A chopstick is a thin
 * rod that glides into the hand of whoever holds it; a philosopher waiting for one casts a dashed
 * coral request line to it. Hovering a philosopher who can move lights the chopstick his next
 * step will touch; clicking him takes that step. When the resource-allocation graph closes into
 * a cycle, a red ring snaps shut around the table and the camera swoops in. On a pass the five
 * eat in turn: the chopsticks pass round the table and each plate lights in sequence.
 */

const CENTER: V3 = [0, 0, -1.9];
const TABLE_R = 2.5;
const TABLE_Y = 0.32;
const SEAT_R = 3.9;
const ROD_R = 1.55;
const PLATE_R = 1.75;
const ROD_LEN = 1.15;
/** The level's default camera (O07.level.tsx uses it), restored when the round changes. */
export const O07_CAMERA = { position: [2.4, 17.5, 10.5] as V3, target: [2.4, -4.4, -2.9] as V3 };
const HOME_CAM = O07_CAMERA;
/** Seconds each diner eats during the pass show. */
const TURN_S = 1.7;

const angleOf = (i: number) => (i / N) * Math.PI * 2;
function polar(r: number, a: number, y: number): V3 {
  return [CENTER[0] + r * Math.sin(a), y, CENTER[2] - r * Math.cos(a)];
}
/** Fork k lies between philosopher k−1 and k. */
const forkAngle = (k: number) => angleOf(k) - Math.PI / N;

/** Where chopstick k sits: resting on the table between two plates, or in a diner's hand. */
function rodPose(k: number, owner: number): { pos: THREE.Vector3; quat: THREE.Quaternion } {
  if (owner < 0) {
    const a = forkAngle(k);
    const p = polar(ROD_R, a, TABLE_Y + 0.04);
    return { pos: new THREE.Vector3(...p), quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -a, 0, 'YXZ')) };
  }
  // Held: beside the holder's plate on the side it was picked up from, tipped up as if in hand.
  const side = owner === k ? -1 : 1;
  const a = angleOf(owner) + side * 0.2;
  const p = polar(PLATE_R + 0.45, a, TABLE_Y + 0.42);
  return { pos: new THREE.Vector3(...p), quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.5, -angleOf(owner) - side * 0.12, 0, 'YXZ')) };
}

/** A chopstick: a thin glossy rod that damps toward its pose and tints by role. */
function Chopstick({ k, owner, tint }: { k: number; owner: number; tint: 'free' | 'held' | 'cycle' | 'hint' }) {
  const ref = useRef<THREE.Group>(null);
  const mat = useRef<THREE.MeshPhysicalMaterial>(null);
  const goal = useMemo(() => rodPose(k, owner), [k, owner]);
  const colors = useMemo(
    () => ({
      free: new THREE.Color(COLORS.ink2),
      held: new THREE.Color(COLORS.gold),
      cycle: new THREE.Color(COLORS.coral),
      hint: new THREE.Color(COLORS.cyan),
    }),
    []
  );
  const placed = useRef(false);
  const { shadows } = useFxFlags();
  useFrame((_, dt) => {
    const g = ref.current;
    if (!g) return;
    const instant = !placed.current || stageBridge.motionReduced();
    placed.current = true;
    const t = instant ? 1 : 1 - Math.exp(-dt * 7);
    g.position.lerp(goal.pos, t);
    g.quaternion.slerp(goal.quat, t);
    const m = mat.current;
    if (m) {
      m.emissive.lerp(colors[tint], t);
      const want = tint === 'free' ? 0.18 : tint === 'held' ? 0.55 : 1.2;
      m.emissiveIntensity += (want - m.emissiveIntensity) * t;
    }
  });
  return (
    <group ref={ref}>
      <mesh rotation={[Math.PI / 2, 0, 0]} castShadow={shadows}>
        <cylinderGeometry args={[0.03, 0.045, ROD_LEN, 10]} />
        <meshPhysicalMaterial ref={mat} color={COLORS.ink2} metalness={0.4} roughness={0.25} clearcoat={1} clearcoatRoughness={0.1} emissive={COLORS.ink2} emissiveIntensity={0.18} />
      </mesh>
    </group>
  );
}

/** Plates in front of each seat. A plate lights gold while its diner eats (live or in the pass show). */
function Plates({ eating, show }: { eating: readonly boolean[]; show: MutableRefObject<number> }) {
  const rims = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const pools = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const lit = useRef<number[]>(Array.from({ length: N }, () => 0));
  const gold = useMemo(() => new THREE.Color(COLORS.gold), []);
  const dim = useMemo(() => new THREE.Color(COLORS.ink3), []);
  const { shadows } = useFxFlags();
  useFrame((_, dt) => {
    const k = stageBridge.motionReduced() ? 1 : 1 - Math.exp(-dt * 6);
    for (let i = 0; i < N; i += 1) {
      const want = (show.current >= 0 ? show.current === i || show.current === N : eating[i]) ? 1 : 0;
      lit.current[i] += (want - lit.current[i]) * k;
      const v = lit.current[i];
      const rim = rims.current[i];
      if (rim) rim.color.copy(dim).lerp(gold, v).multiplyScalar(0.9 + 1.6 * v);
      const pool = pools.current[i];
      if (pool) pool.opacity = 0.5 * v;
    }
  });
  return (
    <group>
      {Array.from({ length: N }, (_, i) => {
        const a = angleOf(i);
        const p = polar(PLATE_R, a, TABLE_Y);
        return (
          <group key={i} position={[...p]}>
            <mesh position={[0, 0.03, 0]} receiveShadow={shadows}>
              <cylinderGeometry args={[0.46, 0.38, 0.06, 40]} />
              <meshPhysicalMaterial color={COLORS.oxide2} metalness={0.2} roughness={0.18} clearcoat={1} clearcoatRoughness={0.05} />
            </mesh>
            <mesh position={[0, 0.065, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[0.36, 0.43, 40]} />
              <meshBasicMaterial ref={(m) => {
                  rims.current[i] = m;
                }} color={glowColor(COLORS.ink3, 0.9)} toneMapped={false} />
            </mesh>
            <mesh position={[0, 0.07, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <circleGeometry args={[0.34, 32]} />
              <meshBasicMaterial ref={(m) => {
                  pools.current[i] = m;
                }} color={glowColor(COLORS.gold, 1.4)} toneMapped={false} transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

/** The cycle made visible: a red ring that drops in wide, twists and locks around the table. */
function DeadlockRing({ on, trigger }: { on: boolean; trigger: unknown }) {
  const ref = useRef<THREE.Group>(null);
  const mat = useRef<THREE.MeshStandardMaterial>(null);
  const clampMat = useMemo(() => new THREE.MeshStandardMaterial({ color: COLORS.oxide2, emissive: COLORS.coral, emissiveIntensity: 0, metalness: 0.7, roughness: 0.3 }), []);
  useEffect(() => () => clampMat.dispose(), [clampMat]);
  const anim = useRef({ s: 1.6, r: 0.9, e: 0 });
  useEffect(() => {
    if (on && !stageBridge.motionReduced()) anim.current = { s: 1.6, r: 0.9, e: 0 };
  }, [on]);
  useFrame(({ clock }, dt) => {
    const g = ref.current;
    if (!g) return;
    const reduced = stageBridge.motionReduced();
    const a = anim.current;
    const k = reduced ? 1 : 1 - Math.exp(-dt * 5);
    a.s += ((on ? 1 : 1.6) - a.s) * k;
    a.r += ((on ? 0 : 0.9) - a.r) * k;
    a.e += ((on ? 1 : 0) - a.e) * k;
    g.scale.set(a.s, 1, a.s);
    g.rotation.y = a.r;
    g.visible = a.e > 0.01;
    const pulse = reduced ? 1 : 0.8 + 0.25 * Math.sin(clock.elapsedTime * 4);
    if (mat.current) mat.current.emissiveIntensity = 1.5 * a.e * pulse;
    clampMat.emissiveIntensity = 1.1 * a.e;
  });
  const r = SEAT_R - 1.0;
  return (
    <group>
      <group ref={ref} position={[CENTER[0], TABLE_Y + 0.05, CENTER[2]]} visible={false}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <torusGeometry args={[r, 0.07, 12, 120]} />
          <meshStandardMaterial ref={mat} color={COLORS.coral} emissive={COLORS.coral} emissiveIntensity={0} metalness={0.4} roughness={0.35} />
        </mesh>
        {/* five clamps, one at each seat, that lock the ring in place */}
        {Array.from({ length: N }, (_, i) => {
          const a = angleOf(i);
          return (
            <mesh key={i} position={[r * Math.sin(a), 0, -r * Math.cos(a)]} rotation={[0, -a, 0]} material={clampMat}>
              <boxGeometry args={[0.34, 0.22, 0.22]} />
            </mesh>
          );
        })}
      </group>
      {on ? <PulseRing position={[CENTER[0], 0.05, CENTER[2]]} color={COLORS.coral} radius={SEAT_R + 0.6} trigger={trigger} /> : null}
    </group>
  );
}

/** Which forks a philosopher's next step would pick up or put down (for the hover hint). */
function nextForkOf(prog: { code: readonly { op: string; v?: string }[] }, pc: number): string | null {
  const ins = prog.code[pc];
  return ins && (ins.op === 'acquire' || ins.op === 'release') && ins.v ? ins.v : null;
}

/** Two copper tracks per seat terminate at the corresponding left and right resource. */
function SeatSocket({ index, owners, active, blocked, high }: {
  index: number; owners: readonly [number, number]; active: boolean; blocked: boolean; high: boolean;
}) {
  const pads = useMemo(() => {
    const out: CellSpec[] = [];
    for (let side = 0; side < 2; side++) {
      const x = side ? 0.32 : -0.32;
      const color = owners[side] === index ? COLORS.gold : owners[side] < 0 ? COLORS.ink3 : COLORS.oxide2;
      out.push({ position: [x, 0.05, 0.55], scale: [0.09, 0.06, 1.72], color });
      out.push({ position: [x, 0.09, 0.73], scale: [0.32, 0.09, 0.22], color });
      if (high) {
        for (let i = 0; i < 6; i++) {
          out.push({ position: [side ? 0.62 : -0.62, 0.07, (i - 2.5) * 0.16], scale: [0.31, 0.1, 0.06], color: COLORS.ink2 });
        }
      }
    }
    return out;
  }, [index, owners[0], owners[1], high]);
  return (
    <group position={polar(SEAT_R, angleOf(index), 0)} rotation-y={-angleOf(index)}>
      <mesh position-y={0.025}>
        <cylinderGeometry args={[0.84, 0.9, 0.05, 12]} />
        <meshStandardMaterial color={COLORS.oxide2} metalness={0.75} roughness={0.24} />
      </mesh>
      <mesh position-y={0.065} rotation-x={-Math.PI / 2}>
        <torusGeometry args={[0.81, 0.035, 6, high ? 64 : 24]} />
        <meshStandardMaterial color={COLORS.ink2} metalness={0.8} roughness={0.23}
          emissive={blocked ? COLORS.coral : active ? COLORS.gold : COLORS.ink3} emissiveIntensity={blocked || active ? 1.1 : 0.18} />
      </mesh>
      <InstancedCells size={1} cells={pads} emissive={0.5} />
    </group>
  );
}

export function DiningScene({ state, dispatch, autoPlaying, phase, grade }: LevelViewProps<O07State, O07Action>) {
  const { strategy, schedule, run } = activeRun(state);
  const sys = systemOf(strategy);
  const s = run.final;
  const cycle = useMemo(() => cycleOf(strategy, schedule), [strategy, schedule]);
  const inCycle = new Set((cycle ?? []).map((n) => n.id));
  const verdict = state.round === 1 && state.strategy ? strategyVerdict(state.strategy) : null;
  const finished = allDone(sys, s);
  const canAct = !autoPlaying && phase === 'play' && !(state.round === 1 && state.strategy === null);
  const passed = phase === 'result' && grade?.passed === true;
  const [hover, setHover] = useState<number | null>(null);
  const { shadows } = useFxFlags();

  // Pass show: diner `show` eats (N = everyone lit, used under reduced motion); -1 = off.
  const show = useRef(-1);
  const [turn, setTurn] = useState(-1);
  const clock = useRef(0);
  useEffect(() => {
    clock.current = 0;
    show.current = passed ? (stageBridge.motionReduced() ? N : 0) : -1;
    setTurn(passed && !stageBridge.motionReduced() ? 0 : -1);
  }, [passed]);
  useFrame((_, dt) => {
    if (!passed || show.current === N || show.current < 0) return;
    if (stageBridge.motionReduced()) {
      show.current = N;
      setTurn(-1);
      return;
    }
    clock.current += dt;
    if (clock.current >= TURN_S) {
      clock.current -= TURN_S;
      show.current = (show.current + 1) % N;
      setTurn(show.current);
    }
  });

  // Camera: swoop in when the cycle closes; settle back over the table on a round change or a pass.
  const hadCycle = useRef(cycle !== null);
  useEffect(() => {
    const now = cycle !== null;
    // Aim a little in front of the table's centre so it sits above the control dock.
    if (now && !hadCycle.current) useStageCamera.getState().focusPoint([CENTER[0], TABLE_Y, CENTER[2] + 1.6], 12);
    hadCycle.current = now;
  }, [cycle]);
  const lastRound = useRef(state.round);
  useEffect(() => {
    if (lastRound.current === state.round) return;
    lastRound.current = state.round;
    useStageCamera.getState().focus(HOME_CAM.position, HOME_CAM.target);
  }, [state.round]);
  useEffect(() => {
    if (passed) useStageCamera.getState().focus(HOME_CAM.position, HOME_CAM.target);
  }, [passed]);

  const owners = FORKS.map((v, k) => turn >= 0 ? (k === turn || k === (turn + 1) % N ? turn : -1) : s.vars[v] - 1);
  const hoverFork = hover !== null && canAct && canStep(sys, s, hover) && !isDone(sys, s, hover) ? nextForkOf(sys.programs[hover], s.pcs[hover]) : null;
  const eating = sys.programs.map((prog, i) => !isDone(sys, s, i) && prog.code[s.pcs[i]]?.op === 'noop');

  return (
    <group>
      <DieFloor size={40} color={COLORS.world.os} />
      {/* table: glossy top, polished rim, a pedestal */}
      <mesh position={[CENTER[0], TABLE_Y / 2 + 0.01, CENTER[2]]} castShadow={shadows} receiveShadow={shadows}>
        <cylinderGeometry args={[TABLE_R, TABLE_R - 0.05, TABLE_Y - 0.02, 72]} />
        <meshPhysicalMaterial color={COLORS.oxide} emissive={COLORS.world.os} emissiveIntensity={0.03} metalness={0.15} roughness={0.32} clearcoat={0.9} clearcoatRoughness={0.06} />
      </mesh>
      <mesh position={[CENTER[0], TABLE_Y, CENTER[2]]} rotation={[-Math.PI / 2, 0, 0]}>
        <torusGeometry args={[TABLE_R, 0.05, 12, 120]} />
        <meshPhysicalMaterial color={COLORS.ink3} metalness={0.95} roughness={0.2} clearcoat={1} emissive={COLORS.world.os} emissiveIntensity={0.12} />
      </mesh>
      <mesh position={[CENTER[0], TABLE_Y + 0.005, CENTER[2]]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.78, 0.82, 72]} />
        <meshBasicMaterial color={glowColor(finished || passed ? COLORS.gold : COLORS.world.os, 0.9)} toneMapped={false} />
      </mesh>
      <Label position={[CENTER[0], TABLE_Y + 0.15, CENTER[2]]} tone={cycle ? 'coral' : finished || passed ? 'green' : 'dim'}>
        {cycle ? '循环等待：死锁' : turn >= 0 ? '轮流吃饭，没有死锁' : finished ? '大家都吃完了' : state.round === 1 ? strategyName(strategy) : '各拿左手边'}
      </Label>

      <Plates eating={eating} show={show} />

      {sys.programs.map((prog, i) => {
        const a = angleOf(i);
        const pos = polar(SEAT_R, a, 0.45);
        const done = isDone(sys, s, i);
        // During the pass show the table is calm: only the diner whose turn it is eats.
        const blocked = turn < 0 && isBlocked(sys, s, i);
        const ins = done ? null : prog.code[s.pcs[i]];
        const isEating = turn >= 0 ? turn === i : eating[i];
        const color = blocked ? COLORS.coral : isEating ? COLORS.gold : procColor(i);
        const movable = canAct && canStep(sys, s, i);
        return (
          <group key={i}>
            <SeatSocket index={i} owners={[owners[i], owners[(i + 1) % N]]} active={isEating} blocked={blocked} high={shadows} />
            <ChipBlock
              position={pos}
              size={[1.1, 0.9, 1.1]}
              color={color}
              glow={blocked ? 1 : isEating ? 1.2 : done ? 0.08 : hover === i && movable ? 0.85 : 0.4}
              onClick={movable ? () => dispatch({ type: 'step', proc: i }) : undefined}
              onPointerOver={movable ? () => setHover(i) : undefined}
              onPointerOut={movable ? () => setHover((h) => (h === i ? null : h)) : undefined}
            />
            <Label position={polar(SEAT_R + 1.05, a, 0.3)} tone={inCycle.has(prog.name) ? 'coral' : isEating ? 'gold' : 'default'}>
              P{i}
              <span className="mono" style={{ opacity: 0.7, marginLeft: 6 }}>
                {turn === i ? '吃饭' : turn >= 0 ? '等着轮到自己' : done ? '吃饱了' : eating[i] ? '吃饭' : blocked ? `等${ins?.text.replace('拿起叉子 ', '叉 ').replace('请服务员给个座位', '座位')}` : (ins?.text ?? '')}
              </span>
            </Label>
            {eating[i] && turn < 0 ? <PulseRing position={[pos[0], 0.05, pos[2]]} color={COLORS.gold} radius={0.9} loop={1.2} /> : null}
          </group>
        );
      })}
      {/* one gold ripple follows the pass show round the table */}
      <PulseRing position={turn >= 0 ? polar(SEAT_R, angleOf(turn), 0.05) : [0, -5, 0]} color={COLORS.gold} radius={1} trigger={turn} />

      {FORKS.map((v, k) => {
        // During the pass show the eater holds both of his chopsticks; otherwise the real holder.
        const owner = owners[k];
        const held = owner >= 0;
        const a = forkAngle(k);
        const tint = turn >= 0 ? (held ? 'held' : 'free') : inCycle.has(v) ? 'cycle' : hoverFork === v ? 'hint' : held ? 'held' : 'free';
        const reqTo = rodPose(k, s.vars[v] - 1).pos;
        const waiting =
          turn >= 0
            ? []
            : sys.programs
                .map((p, i) => ({ i, ins: p.code[s.pcs[i]] }))
                .filter(({ i, ins }) => ins && ins.op === 'acquire' && ins.v === v && isBlocked(sys, s, i));
        return (
          <group key={v}>
            <Chopstick k={k} owner={owner} tint={tint} />
            {!held ? (
              <Label position={polar(ROD_R - 0.8, a, TABLE_Y + 0.1)} size="sm" tone={hoverFork === v ? 'cyan' : 'dim'}>
                {k}
              </Label>
            ) : null}
            {waiting.map(({ i }) => (
              <GlowLine key={i} points={[polar(SEAT_R - 0.6, angleOf(i), 0.6), [reqTo.x, reqTo.y, reqTo.z]]} color={COLORS.coral} width={2} dashed intensity={1} />
            ))}
          </group>
        );
      })}

      {strategy === 'waiter' ? (
        <group>
          <ChipBlock position={polar(SEAT_R + 1.9, Math.PI * 0.2, 0.35)} size={[0.9, 0.7, 0.9]} color={COLORS.cyan} glow={0.5} />
          <Label position={polar(SEAT_R + 1.9, Math.PI * 0.2, 1.1)} tone="cyan">
            服务员：空座 {s.vars.seats}
          </Label>
        </group>
      ) : null}

      <DeadlockRing on={cycle !== null} trigger={schedule.length} />
      {verdict ? (
        <Label position={[CENTER[0], 0.3, CENTER[2] + SEAT_R + 1.7]} tone={verdict.ok ? 'green' : 'coral'}>
          {verdict.ok ? `穷举 ${verdict.states} 个状态：不会死锁` : `引擎找到死锁：${verdict.deadlock?.length} 步就卡死`}
        </Label>
      ) : null}
    </group>
  );
}
