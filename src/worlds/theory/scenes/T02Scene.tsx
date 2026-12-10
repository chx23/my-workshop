import { useMemo } from 'react';
import type { LevelViewProps } from '../../../platform/contracts.ts';
import { COLORS, ChipBlock, DieFloor, InstancedCells, Label, PulseRing, lerpColor, type CellSpec } from '../../../platform/three/primitives.tsx';
import { T02_TASKS, currentOp, parseCached, viewRun, type T02Action, type T02State } from '../levels/T02.runtime.ts';

const DISC_H = 0.2;
/** Discs drawn per stack before it is capped with a "+n" label. */
const CAP = 18;

/** Each variable is a stack of counters: incr adds one on top, decr takes one off, clear empties it. */
export function T02Scene({ state }: LevelViewProps<T02State, T02Action>) {
  const task = T02_TASKS[state.task];
  const parsed = parseCached(state.sources[state.task]);
  const run = viewRun(state);
  const frame = run?.frames ? run.frames[Math.min(state.step, run.frames.length - 1)] : null;
  const op = currentOp(state);
  const init = task.publicCases[state.caseIndex].init;
  const names = useMemo(() => {
    const out = [...task.shown];
    if (parsed.ok) for (const n of parsed.program.vars) if (!out.includes(n)) out.push(n);
    return out.slice(0, 6);
  }, [task, parsed]);
  const values = names.map((n) => (frame ? Number(frame.vars[n] ?? 0n) : (init[n] ?? 0)));
  const COL = names.length > 4 ? 1.35 : 1.6;
  const x0 = -((names.length - 1) * COL) / 2;
  const target = op && op.kind !== 'end' ? op.name : null;
  const tone = op?.kind === 'incr' ? COLORS.green : op?.kind === 'decr' ? COLORS.coral : op?.kind === 'clear' ? COLORS.gold : COLORS.cyan;
  const finished = frame !== null && frame.line === null;

  const cells = useMemo<CellSpec[]>(() => {
    const out: CellSpec[] = [];
    names.forEach((n, i) => {
      const count = Math.min(CAP, values[i]);
      const base = n === target ? tone : COLORS.gold;
      for (let k = 0; k < count; k += 1) {
        const top = k === count - 1 && n === target;
        out.push({ position: [x0 + i * COL, 0.32 + DISC_H / 2 + k * (DISC_H + 0.03), 0], scale: [1.05, DISC_H, 1.05], color: top ? base : lerpColor(base, COLORS.oxide2, 0.25 + (k % 2) * 0.08) });
      }
    });
    return out;
  }, [names, values.join(','), target, tone, x0, COL]);

  const statement = !parsed.ok
    ? `第 ${parsed.errors[0].line} 行有错：${parsed.errors[0].message}`
    : !frame
      ? '程序还是空的'
      : finished
        ? `停机，共执行 ${run?.steps ?? 0} 条语句`
        : run?.status === 'limit' && state.step === (run.frames?.length ?? 1) - 1
          ? '跑了很多步还没停'
          : `第 ${frame.line} 行：${describeOp(op)}`;

  return (
    <group>
      <DieFloor size={30} color={COLORS.world.theory} />
      <Label position={[0, 5.4, 0]} tone={!parsed.ok ? 'coral' : finished ? 'green' : 'default'} size="lg">
        {statement}
      </Label>
      <InstancedCells cells={cells} size={1} emissive={0.5} />
      {names.map((n, i) => {
        const x = x0 + i * COL;
        const hot = n === target;
        return (
          <group key={n}>
            <ChipBlock position={[x, 0.14, 0]} size={[1.35, 0.28, 1.35]} color={hot ? tone : COLORS.world.theory} glow={hot ? 0.9 : 0.15} />
            <Label position={[x, -0.45, 0.9]} tone={hot ? 'cyan' : 'default'} size="lg">
              <span className="mono">
                {n} = {values[i]}
              </span>
            </Label>
            {values[i] > CAP ? (
              <Label position={[x, 0.55 + CAP * (DISC_H + 0.03), 0]} tone="gold" size="sm">
                +{values[i] - CAP}
              </Label>
            ) : null}
            {hot && op?.kind === 'while' ? <PulseRing position={[x, 0.3, 0]} color={COLORS.cyan} radius={1.1} trigger={state.tick} /> : null}
          </group>
        );
      })}
    </group>
  );
}

function describeOp(op: ReturnType<typeof currentOp>): string {
  if (!op) return '';
  switch (op.kind) {
    case 'clear':
      return `clear ${op.name}：清空这一摞`;
    case 'incr':
      return `incr ${op.name}：放上一枚`;
    case 'decr':
      return `decr ${op.name}：拿走一枚（空了就不动）`;
    case 'while':
      return `while ${op.name} not 0：看这一摞空没空`;
    case 'end':
      return 'end：回到对应的 while 再检查一次';
  }
}
