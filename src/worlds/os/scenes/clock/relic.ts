import type { Relic } from '../../../../platform/journey.ts';
import { POLICY_NAMES } from '../../engine/scheduler.ts';
import { createO04State, raceOf, WORKLOADS, type O04State, type RaceKind } from '../../levels/O04.runtime.ts';

/** The lane the player last looked into, else the policy they bet on. */
export function takenPolicy(s: O04State): RaceKind {
  return s.inspect?.policy ?? s.picks[s.round] ?? s.picks.filter((p) => p !== null).at(-1) ?? 'sjf';
}

export function timetableRelic(acts: readonly unknown[]): Relic {
  const s = (acts[1] as O04State | undefined) ?? createO04State();
  const kind = takenPolicy(s);
  const run = raceOf(WORKLOADS[s.round])[kind];
  const slots = run.segments.flatMap((g) => (g.kind === 'run' && g.pid ? [{ task: g.pid, from: g.start, to: g.end }] : []));
  return { kind: 'timetable', data: { policy: POLICY_NAMES[kind], slots }, caption: `按「${POLICY_NAMES[kind]}」排的班，${slots.length} 段，共 ${run.makespan} 格` };
}
