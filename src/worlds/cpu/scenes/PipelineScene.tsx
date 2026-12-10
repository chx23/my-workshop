import { useMemo } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { ChipBlock, COLORS, DieFloor, GlowLine, InstancedCells, Label, lerpColor, type CellSpec, type V3 } from '../../../platform/three/primitives.tsx';
import { bubblesInEx, PIPE_STAGES, stageAt, type PipeStage } from '../engine/pipeline.ts';
import { r07Schedule, type R07Action, type R07State } from '../levels/r07Runtime.ts';

/*
 * Stage × clock view. Five lanes (IF ID EX MEM WB) run left to right; every clock cycle is one row,
 * cycle 1 at the front and later cycles further back. Each instruction keeps its colour, so it walks
 * one lane to the right per row — a diagonal. Stalls show the instruction held in place (coral tint),
 * empty EX/MEM/WB slots are hollow bubbles, and forwarding paths are gold arcs between rows.
 */

const DX = 1.5;
const DZ = 0.72;
const laneX = (s: number) => (s - 2) * DX;
const rowZ = (c: number) => 1.2 - (c - 1) * DZ;
const STAGE_INDEX: Record<PipeStage, number> = { IF: 0, ID: 1, EX: 2, MEM: 3, WB: 4 };

export const INSTR_COLORS = [COLORS.cyan, COLORS.violet, COLORS.gold, COLORS.green, COLORS.world.cpu, COLORS.world.algo, COLORS.world.ai, COLORS.world.theory];
export const instrColor = (i: number) => INSTR_COLORS[i % INSTR_COLORS.length];

export function PipelineScene({ state }: LevelViewProps<R07State, R07Action>) {
  const sched = useMemo(() => r07Schedule(state), [state.order, state.forwarding]);
  const now = state.cycle;
  const total = sched.totalCycles;

  const { cells, bubbles } = useMemo(() => {
    const out: CellSpec[] = [];
    const holes: { c: number; s: number }[] = [];
    for (let c = 1; c <= total; c += 1) {
      sched.rows.forEach((row, i) => {
        const st = stageAt(row, c);
        if (!st) return;
        // A stalled instruction sits in ID; one waiting behind it sits in IF.
        const s = st === 'stall' ? (c < row.idStart ? 0 : 1) : STAGE_INDEX[st];
        const past = c <= now;
        const base = instrColor(i);
        const col = st === 'stall' ? lerpColor(base, COLORS.coral, 0.65) : base;
        out.push({
          position: [laneX(s), past ? 0.32 : 0.06, rowZ(c)],
          scale: past ? [1.15, c === now ? 0.72 : 0.5, 0.56] : [1.15, 0.08, 0.56],
          color: past ? col : lerpColor(col, COLORS.oxide, 0.72),
        });
      });
    }
    // Bubbles: a cycle with nothing in EX, which then flows on through MEM and WB.
    for (const c of bubblesInEx(sched)) for (const s of [2, 3, 4]) holes.push({ c: c + s - 2, s });
    return { cells: out, bubbles: holes };
  }, [sched, now, total]);

  const arcs = useMemo(() => {
    const list: { from: V3; to: V3; color: string; dashed: boolean; done: boolean }[] = [];
    sched.rows.forEach((row) => {
      for (const h of row.hazards) {
        const prod = sched.rows[h.producer];
        if (h.via === 'forward-ex') list.push({ from: [laneX(2), 0.75, rowZ(prod.ex)], to: [laneX(2), 0.75, rowZ(row.ex)], color: COLORS.gold, dashed: false, done: row.ex <= now });
        else if (h.via === 'forward-mem') list.push({ from: [laneX(3), 0.75, rowZ(prod.mem)], to: [laneX(2), 0.75, rowZ(row.ex)], color: COLORS.gold, dashed: false, done: row.ex <= now });
        else if (h.stalls > 0) list.push({ from: [laneX(4), 0.75, rowZ(prod.wb)], to: [laneX(1), 0.75, rowZ(row.id)], color: COLORS.coral, dashed: true, done: row.id <= now });
      }
    });
    return list;
  }, [sched, now]);

  const current = now >= 1 ? sched.rows.map((row, i) => ({ i, st: stageAt(row, now), row })).filter((x) => x.st) : [];
  const front = rowZ(1) + 1.1;

  return (
    <group>
      <DieFloor size={40} color={COLORS.world.cpu} />
      {/* lanes */}
      {PIPE_STAGES.map((st, s) => (
        <group key={st}>
          <ChipBlock position={[laneX(s), 0.01, (rowZ(1) + rowZ(total)) / 2]} size={[1.32, 0.02, (total - 1) * DZ + 1]} color={COLORS.oxide2} glow={0.04} />
          <Label position={[laneX(s), 0.2, front]} tone={s === 2 ? 'accent' : 'default'} size="md">
            {st}
          </Label>
        </group>
      ))}
      <InstancedCells cells={cells} size={1} emissive={0.55} />
      {bubbles.map((b) => (
        <ChipBlock key={`${b.c}-${b.s}`} position={[laneX(b.s), 0.3, rowZ(b.c)]} size={[1.0, 0.42, 0.5]} color={COLORS.coral} glow={b.c <= now ? 0.5 : 0.1} opacity={b.c <= now ? 0.18 : 0.06} />
      ))}
      {arcs.map((a, k) => {
        // Quadratic arc lifted above the blocks, bowed sideways so same-lane arcs stay visible.
        const ctrl: V3 = [(a.from[0] + a.to[0]) / 2 + 0.55, 2.1, (a.from[2] + a.to[2]) / 2];
        const pts: V3[] = Array.from({ length: 13 }, (_, j) => {
          const t = j / 12;
          const u = 1 - t;
          return [u * u * a.from[0] + 2 * u * t * ctrl[0] + t * t * a.to[0], u * u * a.from[1] + 2 * u * t * ctrl[1] + t * t * a.to[1], u * u * a.from[2] + 2 * u * t * ctrl[2] + t * t * a.to[2]];
        });
        return <GlowLine key={k} points={pts} color={a.color} width={a.done ? 3 : 1.4} dashed={a.dashed} opacity={a.done ? 1 : 0.35} />;
      })}
      {/* current clock row */}
      {now >= 1 ? (
        <>
          <ChipBlock position={[0, 0.02, rowZ(now)]} size={[5 * DX + 0.4, 0.03, DZ]} color={COLORS.gold} glow={0.6} opacity={0.35} />
          <Label position={[laneX(-0.85), 0.3, rowZ(now)]} tone="gold" size="sm">
            {`第 ${now} 拍`}
          </Label>
          {current.map(({ i, st, row }) => {
            const s = st === 'stall' ? (now < row.idStart ? 0 : 1) : STAGE_INDEX[st as PipeStage];
            return (
              <Label key={i} position={[laneX(s), 1.05, rowZ(now)]} tone={st === 'stall' ? 'coral' : 'default'} size="sm">
                {`${st === 'stall' ? '等 ' : ''}${row.instr.text.split(',')[0].trim()}`}
              </Label>
            );
          })}
        </>
      ) : null}
      <Label position={[laneX(4.9), 0.3, rowZ(total)]} tone="dim" size="sm">
        {`共 ${total} 拍`}
      </Label>
    </group>
  );
}
