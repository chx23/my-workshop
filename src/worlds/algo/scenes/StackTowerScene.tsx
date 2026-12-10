import { useMemo } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, GlowLine, Label, Packet, PulseRing, type V3 } from '../../../platform/three/primitives.tsx';
import { stackAt } from '../engine/recursion.ts';
import { programOf, replayUnlocked, traceOf, type RecAction, type RecState } from '../levels/recursionRuntime.ts';
import { Glide } from './common.tsx';

/*
 * The call stack as a tower: every activation is a slab stacked on the one that called it.
 * Calls drop a new slab on top, returns lift the top slab off. Each print shoots a glowing
 * packet from the slab that printed to the next slot of the output tape on the right, so
 * Test1 (print, then call) fills the tape on the way up and Test2 (call, then print) only on
 * the way down.
 */

const SLAB: V3 = [3.0, 0.5, 1.5];
const GAP = 0.62;
const TOWER_X = -1.6;
const TAPE_X0 = 1.2;
const TAPE_Y = 0.32;
const TAPE_Z = 0.9;
const SLOT = 0.62;

export const slabY = (depth: number) => 0.35 + depth * GAP;
const tapeSlot = (k: number): V3 => [TAPE_X0 + k * SLOT, TAPE_Y + 0.25, TAPE_Z];

export function StackTowerScene({ state, quality }: LevelViewProps<RecState, RecAction>) {
  const program = programOf(state.program);
  const trace = traceOf(state.program);
  const unlocked = replayUnlocked(state);
  const cursor = unlocked ? state.cursor : 0;
  const frames = useMemo(() => stackAt(trace.events, cursor), [trace, cursor]);
  const ev = cursor > 0 ? trace.events[cursor - 1] : null;
  const prints = trace.events.slice(0, cursor).filter((e) => e.kind === 'print');
  const total = trace.result.output.length;
  const param = program.procs[program.entry].param;
  const finished = cursor >= trace.events.length;
  const popped = ev?.kind === 'return' ? ev : null;
  const top = frames.length - 1;

  return (
    <group>
      <DieFloor size={30} color={COLORS.world.algo} />
      {/* base plate of the stack */}
      <ChipBlock position={[TOWER_X, 0.04, 0]} size={[SLAB[0] + 0.5, 0.08, SLAB[2] + 0.4]} color={COLORS.world.algo} glow={0.15} />
      <Label position={[TOWER_X, -0.18, SLAB[2] / 2 + 0.5]} size="sm" tone="dim">
        调用栈
      </Label>

      {frames.map((f, depth) => {
        const active = depth === top;
        return (
          <Glide key={f.frame} to={[TOWER_X, slabY(depth), 0]}>
            <ChipBlock position={[0, 0, 0]} size={SLAB} color={active ? COLORS.gold : COLORS.world.algo} glow={active ? 0.85 : 0.25} />
            <Label position={[0, 0.02, SLAB[2] / 2 + 0.05]} size="md" tone={active ? 'gold' : 'default'}>
              <span className="mono">
                {f.proc}({param} = {f.arg})
              </span>
              {active ? null : <span className="faint">　等上面做完</span>}
            </Label>
          </Glide>
        );
      })}
      {popped ? (
        <Glide key={`pop-${popped.frame}`} to={[TOWER_X, slabY(popped.depth) + 0.9, 0]} scale={0.9}>
          <ChipBlock position={[0, 0, 0]} size={SLAB} color={COLORS.green} glow={0.6} opacity={0.35} />
          <Label position={[0, 0.02, SLAB[2] / 2 + 0.05]} size="sm" tone="green">
            {popped.value === null ? '做完，弹出' : `返回 ${popped.value}`}
          </Label>
        </Glide>
      ) : null}
      {popped && popped.value !== null && popped.depth > 0 ? (
        <Packet from={[TOWER_X + 1.1, slabY(popped.depth), 0.4]} to={[TOWER_X + 1.1, slabY(popped.depth - 1), 0.4]} trigger={cursor} color={COLORS.green} arc={0.3} />
      ) : null}

      {/* output tape */}
      <ChipBlock position={[TAPE_X0 + ((Math.max(total, 4) - 1) * SLOT) / 2, TAPE_Y - 0.08, TAPE_Z]} size={[Math.max(total, 4) * SLOT + 0.3, 0.1, 0.7]} color={COLORS.oxide2} />
      <Label position={[TAPE_X0 - 0.75, TAPE_Y + 0.15, TAPE_Z]} size="sm" tone="dim">
        输出
      </Label>
      {Array.from({ length: Math.max(total, 4) }, (_, k) => {
        const p = prints[k];
        return (
          <group key={k}>
            <ChipBlock position={tapeSlot(k)} size={[0.48, 0.36, 0.48]} color={p ? COLORS.cyan : COLORS.bit0} glow={p && k === prints.length - 1 && ev?.kind === 'print' ? 1 : p ? 0.35 : 0} opacity={p ? 1 : 0.5} />
            {p && p.kind === 'print' ? (
              <Label position={[tapeSlot(k)[0], tapeSlot(k)[1] + 0.02, TAPE_Z + 0.3]} size="md" tone="cyan">
                <span className="mono">{p.value}</span>
              </Label>
            ) : null}
          </group>
        );
      })}
      {ev?.kind === 'print' ? (
        <group>
          <Packet from={[TOWER_X + 1.2, slabY(ev.depth), 0.5]} to={tapeSlot(prints.length - 1)} trigger={cursor} color={COLORS.cyan} arc={0.8} duration={0.55} />
          <GlowLine points={[[TOWER_X + SLAB[0] / 2, slabY(ev.depth), 0], [tapeSlot(prints.length - 1)[0], tapeSlot(prints.length - 1)[1], TAPE_Z]]} color={COLORS.cyan} width={1} intensity={0.4} opacity={0.35} dashed />
        </group>
      ) : null}
      {ev?.kind === 'call' ? <PulseRing position={[TOWER_X, slabY(ev.depth) - 0.24, 0]} color={COLORS.gold} radius={1.4} trigger={cursor} /> : null}

      <Label position={[TOWER_X, slabY(Math.max(frames.length, 1)) + 0.55, 0]} size="lg" tone={finished ? 'green' : 'default'}>
        {!unlocked
          ? `先预测 ${program.title} 的结果，再看它运行`
          : cursor === 0
            ? `${program.title}(${program.arg}) 准备开始`
            : finished
              ? trace.result.value !== null
                ? `结果 ${trace.result.value}，栈已清空`
                : '运行结束，栈已清空'
              : `栈高 ${frames.length} 层`}
      </Label>
      {quality === 'high' && frames.length > 0 ? (
        <pointLight position={[TOWER_X, slabY(top) + 0.6, 1.2]} intensity={6} distance={4} color={COLORS.gold} />
      ) : null}
    </group>
  );
}
