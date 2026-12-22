import type { Relic } from '../../../../platform/journey.ts';
import { PSTATE_NAMES } from '../../engine/process.ts';
import { O02_NAMES, O02_PIDS, createO02State, type O02State } from '../../levels/O02.runtime.ts';
import { lifeOf } from './pcMath.ts';

/** The process the player last pointed at, with every state it really went through. */
export function processRelic(acts: readonly unknown[]): Relic {
  const s = (acts[1] as O02State | undefined) ?? createO02State();
  const pid = s.selected ?? O02_PIDS[0];
  const states = lifeOf(s.log, pid).map((x) => PSTATE_NAMES[x]);
  const n = O02_PIDS.indexOf(pid) + 1;
  return { kind: 'process', data: { pid: n, name: O02_NAMES[pid], states }, caption: `${n} 号进程「${O02_NAMES[pid]}」，走过 ${states.length} 个状态` };
}
