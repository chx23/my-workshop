import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import type * as THREE from 'three';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, GlowLine, Label, PulseRing, type V3 } from '../../../platform/three/primitives.tsx';
import { prefersReducedMotion } from '../../../platform/three/quality.ts';
import { allDone, canStep, isBlocked, isDone } from '../engine/interleave.ts';
import { activeRun, cycleOf, FORKS, N, strategyName, strategyVerdict, systemOf, type O07Action, type O07State } from '../levels/O07.runtime.ts';
import { Glide, procColor } from './common.tsx';

/*
 * A round table seen from above: five philosophers around it and a fork between each pair. A
 * fork glides into the hand of whoever holds it; a philosopher waiting for a fork casts a dashed
 * coral request line to it. When the resource-allocation graph closes into a cycle, a red ring
 * lights up around the table. Click a philosopher to let them take their next step.
 */

const CENTER: V3 = [0, 0, -1.9];
const TABLE_R = 2.5;
const SEAT_R = 3.9;
const FORK_R = 1.75;

const angleOf = (i: number) => (i / N) * Math.PI * 2;
function polar(r: number, a: number, y: number): V3 {
  return [CENTER[0] + r * Math.sin(a), y, CENTER[2] - r * Math.cos(a)];
}
/** Fork k lies between philosopher k−1 and k. */
const forkAngle = (k: number) => angleOf(k) - Math.PI / N;

function DeadlockRing({ on, trigger }: { on: boolean; trigger: unknown }) {
  const ref = useRef<THREE.Mesh>(null);
  const reduced = prefersReducedMotion();
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m) return;
    const mat = m.material as THREE.MeshStandardMaterial;
    mat.emissiveIntensity = on ? (reduced ? 1.6 : 1.3 + 0.6 * Math.sin(clock.elapsedTime * 4)) : 0;
    m.visible = on;
  });
  return (
    <group>
      <mesh ref={ref} position={[CENTER[0], 0.35, CENTER[2]]} rotation={[-Math.PI / 2, 0, 0]}>
        <torusGeometry args={[SEAT_R - 0.95, 0.07, 12, 96]} />
        <meshStandardMaterial color={COLORS.coral} emissive={COLORS.coral} emissiveIntensity={0} />
      </mesh>
      {on ? <PulseRing position={[CENTER[0], 0.05, CENTER[2]]} color={COLORS.coral} radius={SEAT_R + 0.6} trigger={trigger} /> : null}
    </group>
  );
}

export function DiningScene({ state, dispatch, autoPlaying }: LevelViewProps<O07State, O07Action>) {
  const { strategy, schedule, run } = activeRun(state);
  const sys = systemOf(strategy);
  const s = run.final;
  const cycle = useMemo(() => cycleOf(strategy, schedule), [strategy, schedule]);
  const inCycle = new Set((cycle ?? []).map((n) => n.id));
  const verdict = state.round === 1 && state.strategy ? strategyVerdict(state.strategy) : null;
  const finished = allDone(sys, s);
  const canAct = !autoPlaying && !(state.round === 1 && state.strategy === null);

  return (
    <group>
      <DieFloor size={40} color={COLORS.world.os} />
      {/* table */}
      <mesh position={[CENTER[0], 0.15, CENTER[2]]}>
        <cylinderGeometry args={[TABLE_R, TABLE_R, 0.3, 64]} />
        <meshStandardMaterial color={COLORS.oxide2} emissive={COLORS.world.os} emissiveIntensity={0.05} metalness={0.4} roughness={0.6} />
      </mesh>
      <Label position={[CENTER[0], 0.45, CENTER[2]]} tone={cycle ? 'coral' : finished ? 'green' : 'dim'}>
        {cycle ? '循环等待：死锁' : finished ? '大家都吃完了' : state.round === 1 ? strategyName(strategy) : '各拿左手边'}
      </Label>

      {sys.programs.map((prog, i) => {
        const a = angleOf(i);
        const pos = polar(SEAT_R, a, 0.45);
        const done = isDone(sys, s, i);
        const blocked = isBlocked(sys, s, i);
        const ins = done ? null : prog.code[s.pcs[i]];
        const eating = ins?.op === 'noop';
        const color = blocked ? COLORS.coral : eating ? COLORS.gold : procColor(i);
        const movable = canAct && canStep(sys, s, i);
        return (
          <group key={i}>
            <ChipBlock
              position={pos}
              size={[1.1, 0.9, 1.1]}
              color={color}
              glow={blocked ? 1 : eating ? 1.2 : done ? 0.08 : 0.4}
              onClick={movable ? () => dispatch({ type: 'step', proc: i }) : undefined}
            />
            <Label position={polar(SEAT_R + 1.05, a, 0.3)} tone={inCycle.has(prog.name) ? 'coral' : eating ? 'gold' : 'default'}>
              P{i}
              <span className="mono" style={{ opacity: 0.7, marginLeft: 6 }}>
                {done ? '吃饱了' : eating ? '吃饭' : blocked ? `等${ins?.text.replace('拿起叉子 ', '叉 ').replace('请服务员给个座位', '座位')}` : (ins?.text ?? '')}
              </span>
            </Label>
            {eating ? <PulseRing position={[pos[0], 0.05, pos[2]]} color={COLORS.gold} radius={0.9} loop={1.2} /> : null}
          </group>
        );
      })}

      {FORKS.map((v, k) => {
        const owner = s.vars[v] - 1;
        const a = forkAngle(k);
        const held = owner >= 0;
        // A held fork moves next to its holder, on the side it was picked up from.
        const side = held ? (owner === k ? -1 : 1) : 0;
        const pos: V3 = held ? polar(SEAT_R - 1.05, angleOf(owner) + side * 0.24, 0.55) : polar(FORK_R, a, 0.36);
        const rot = held ? angleOf(owner) : a;
        const waiting = sys.programs
          .map((p, i) => ({ i, ins: p.code[s.pcs[i]] }))
          .filter(({ i, ins }) => ins && ins.op === 'acquire' && ins.v === v && isBlocked(sys, s, i));
        return (
          <group key={v}>
            <Glide position={pos}>
              <group rotation={[0, -rot, 0]}>
                <ChipBlock position={[0, 0, 0]} size={[0.16, 0.12, 1.1]} color={inCycle.has(v) ? COLORS.coral : COLORS.ink} glow={inCycle.has(v) ? 1 : 0.3} />
              </group>
            </Glide>
            {!held ? (
              <Label position={polar(FORK_R - 0.55, a, 0.4)} size="sm" tone="dim">
                {k}
              </Label>
            ) : null}
            {waiting.map(({ i }) => (
              <GlowLine key={i} points={[polar(SEAT_R - 0.6, angleOf(i), 0.6), pos]} color={COLORS.coral} width={2} dashed intensity={1} />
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
