import type { ExecState, System } from '../engine/interleave.ts';
import { isBlocked } from '../engine/interleave.ts';

/** A process's code as a list, with its next step highlighted (coral when it is blocked). */
export function CodeTrack({ sys, state, proc, testId, name }: { sys: System; state: ExecState; proc: number; testId: string; name?: string }) {
  const prog = sys.programs[proc];
  const blocked = isBlocked(sys, state, proc);
  return (
    <ol className="os-code" data-testid={testId}>
      <li className="os-code__title">
        {name ?? prog.name}
        {state.pcs[proc] >= prog.code.length ? '（做完了）' : blocked ? '（被挡住）' : ''}
      </li>
      {prog.code.map((ins, k) => (
        <li key={k} data-pc={state.pcs[proc] === k} data-blocked={state.pcs[proc] === k && blocked}>
          {ins.text}
        </li>
      ))}
    </ol>
  );
}

/** Coloured chips for a schedule (which process took each step). */
export function Trail({ schedule, names, colors }: { schedule: readonly number[]; names: readonly string[]; colors: readonly string[] }) {
  return (
    <div className="os-trail" data-testid="os-trail">
      {schedule.length === 0 ? <span className="faint">还没走一步</span> : null}
      {schedule.map((p, k) => (
        <span key={k} className="os-trail__step" style={{ background: colors[p % colors.length] }}>
          {names[p]}
        </span>
      ))}
    </div>
  );
}
