import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { fraction, longestTurnGap, simulate, sliceUtilisation, slotsPerPeriod, type Fraction, type ProcSpec, type SimResult } from '../engine/scheduler.ts';
import { arrayOf, gradeRounds, isIntIn, isRecord, nullOr, pct, setAt } from './common.ts';

/**
 * O03 时间片与利用率 (flagship). Brookshear §3.3 Q4–Q5, with the textbook's own numbers:
 * 50 ms time slices, a context switch of at most 1 µs. How many slots fit in a second; what
 * fraction of time does real work when every process uses its whole slice; and when each one
 * asks for I/O after only 1 µs. Then pick a quantum that meets a utilisation target without
 * making processes wait too long for their next turn. Every number comes from the scheduler.
 */

export const SLICE_US = 50_000;
export const SWITCH_US = 1;
export const IO_AFTER_US = 1;
export const SECOND_US = 1_000_000;

/** Four CPU-bound processes, each needing five full slices (Q4/Q5 part one). */
export const FULL_WORKLOAD: readonly ProcSpec[] = Array.from({ length: 4 }, (_, i) => ({ id: `P${i + 1}`, arrival: 0, bursts: [SLICE_US * 5] }));
/** Three processes that run 1 µs, then wait 4 µs for the disk, three times over (Q5 part two). */
export const IO_WORKLOAD: readonly ProcSpec[] = Array.from({ length: 3 }, (_, i) => ({ id: `P${i + 1}`, arrival: 0, bursts: [1, 4, 1, 4, 1, 4, 1] }));

export const TUNE = { procs: 3, cpu: 450, switchCost: 5, targetU: 0.9, maxGap: 120, min: 5, max: 100, step: 5 } as const;
export const TUNE_WORKLOAD: readonly ProcSpec[] = Array.from({ length: TUNE.procs }, (_, i) => ({ id: `P${i + 1}`, arrival: 0, bursts: [TUNE.cpu] }));

export const SIM_FULL: SimResult = simulate(FULL_WORKLOAD, { kind: 'rr', quantum: SLICE_US }, { switchCost: SWITCH_US });
export const SIM_IO: SimResult = simulate(IO_WORKLOAD, { kind: 'rr', quantum: SLICE_US }, { switchCost: SWITCH_US });

export function simTune(quantum: number): SimResult {
  return simulate(TUNE_WORKLOAD, { kind: 'rr', quantum }, { switchCost: TUNE.switchCost });
}

export function tuneVerdict(quantum: number): { u: number; gap: number; okU: boolean; okGap: boolean } {
  const r = simTune(quantum);
  const gap = Math.max(...Object.values(longestTurnGap(r)));
  return { u: r.utilisation, gap, okU: r.utilisation >= TUNE.targetU - 1e-12, okGap: gap <= TUNE.maxGap };
}

export const O03_ROUNDS = [{ label: '每秒几片' }, { label: '整片用满' }, { label: '1 µs 就读盘' }, { label: '挑时间片' }] as const;

export interface UtilOption {
  readonly id: string;
  readonly value: Fraction;
  readonly note: string;
}

const val = (f: Fraction) => f.num / f.den;

/** Answer cards for round 1 (full slices) and round 2 (I/O after 1 µs), built from formulas. */
export const OPTIONS: Readonly<Record<1 | 2, readonly UtilOption[]>> = {
  1: [
    { id: 'a', value: fraction(1, 1), note: '切换不算时间' },
    { id: 'b', value: sliceUtilisation(SLICE_US, SWITCH_US), note: '50 ms ÷ (50 ms + 1 µs)' },
    { id: 'c', value: sliceUtilisation(SLICE_US, SWITCH_US * 1000), note: '把 1 µs 当成 1 ms' },
    { id: 'd', value: fraction(1, 2), note: '运行和切换各一半' },
  ],
  2: [
    { id: 'a', value: sliceUtilisation(SLICE_US, SWITCH_US), note: '读盘不影响' },
    { id: 'b', value: fraction(IO_AFTER_US, SLICE_US + SWITCH_US), note: '只用了时间片的一小段' },
    { id: 'c', value: sliceUtilisation(SLICE_US, SWITCH_US, IO_AFTER_US), note: '1 µs ÷ (1 µs + 1 µs)' },
    { id: 'd', value: fraction(IO_AFTER_US, IO_AFTER_US + 2 * SWITCH_US), note: '每次读盘切换两次' },
  ],
};

export function formatFraction(f: Fraction): string {
  const x = val(f);
  if (f.den === 1) return '100%';
  return x > 0.999 || x < 0.001 ? `${(x * 100).toFixed(3)}%` : pct(x, 1);
}

export interface O03State {
  readonly round: number;
  readonly slotsText: string;
  /** Chosen card per question round (index 1 and 2 used). */
  readonly picks: readonly (string | null)[];
  /** First committed answer per question round 0–2 (for stars). */
  readonly first: readonly (string | null)[];
  readonly quantum: number;
}

export type O03Action =
  | { readonly type: 'selectRound'; readonly index: number }
  | { readonly type: 'setSlots'; readonly text: string }
  | { readonly type: 'commitSlots' }
  | { readonly type: 'pick'; readonly round: 1 | 2; readonly id: string }
  | { readonly type: 'setQuantum'; readonly quantum: number };

const N = O03_ROUNDS.length;
const isQuantum = (q: unknown): q is number => isIntIn(q, TUNE.min, TUNE.max) && (q as number) % TUNE.step === 0;
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length <= 20;

export function createO03State(draft?: unknown): O03State {
  const base: O03State = { round: 0, slotsText: '', picks: [null, null, null], first: [null, null, null], quantum: 20 };
  if (!isRecord(draft)) return base;
  const picks = arrayOf(draft.picks, 3, nullOr(isStr));
  const first = arrayOf(draft.first, 3, nullOr(isStr));
  if (!isIntIn(draft.round, 0, N - 1) || !isStr(draft.slotsText) || !picks || !first || !isQuantum(draft.quantum)) return base;
  return { round: draft.round, slotsText: draft.slotsText, picks, first, quantum: draft.quantum };
}

export function serializeO03(s: O03State): unknown {
  return { round: s.round, slotsText: s.slotsText, picks: s.picks, first: s.first, quantum: s.quantum };
}

export function parseSlots(text: string): number | null {
  const t = text.replace(/[\s,，约≈]/g, '');
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
}

/** Whether a question round has been answered (and its meter may be revealed). */
export function revealed(s: O03State, round: number): boolean {
  return round === 3 || s.first[round] !== null;
}

export function reduceO03(s: O03State, a: O03Action): O03State {
  switch (a.type) {
    case 'selectRound':
      return isIntIn(a.index, 0, N - 1) ? { ...s, round: a.index } : s;
    case 'setSlots':
      return { ...s, slotsText: a.text.slice(0, 20) };
    case 'commitSlots':
      if (parseSlots(s.slotsText) === null) return s;
      return { ...s, first: s.first[0] === null ? setAt(s.first, 0, s.slotsText) : s.first };
    case 'pick': {
      if ((a.round !== 1 && a.round !== 2) || !OPTIONS[a.round].some((o) => o.id === a.id)) return s;
      return { ...s, picks: setAt(s.picks, a.round, a.id), first: s.first[a.round] === null ? setAt(s.first, a.round, a.id) : s.first };
    }
    case 'setQuantum':
      return isQuantum(a.quantum) ? { ...s, quantum: a.quantum } : s;
    default:
      return s;
  }
}

function slotsOk(text: string | null): boolean {
  const n = text === null ? null : parseSlots(text);
  return n !== null && Math.abs(n - slotsPerPeriod(SLICE_US, SWITCH_US, SECOND_US)) < 1;
}

function pickOk(round: 1 | 2, id: string | null, sim: SimResult): boolean {
  const o = OPTIONS[round].find((x) => x.id === id);
  return o !== undefined && Math.abs(val(o.value) - sim.utilisation) < 1e-9;
}

export function gradeO03(s: O03State): GradeResult {
  const exact = slotsPerPeriod(SLICE_US, SWITCH_US, SECOND_US);
  const n = parseSlots(s.slotsText);
  const v = tuneVerdict(s.quantum);
  const pickDetail = (round: 1 | 2, sim: SimResult) => {
    const o = OPTIONS[round].find((x) => x.id === s.picks[round]);
    if (!o) return '还没选';
    return pickOk(round, o.id, sim) ? `模拟算出 ${formatFraction(fraction(sim.busy, sim.makespan))}，和你选的一样` : `你选了 ${formatFraction(o.value)}（${o.note}），模拟算出 ${formatFraction(fraction(sim.busy, sim.makespan))}`;
  };
  const firstMisses = [slotsOk(s.first[0]), pickOk(1, s.first[1], SIM_FULL), pickOk(2, s.first[2], SIM_IO)].filter((ok) => !ok).length;
  const g = gradeRounds([
    {
      round: 0,
      label: '每秒能给多少个进程一个完整的 50 ms 时间片',
      passed: slotsOk(s.slotsText),
      detail: n === null ? '填一个数' : `1 s ÷ (50 ms + 1 µs) = ${exact.toFixed(4)}，约 20 个；你填的是 ${n}`,
    },
    { round: 1, label: '每个进程都用满时间片时的 CPU 利用率', passed: pickOk(1, s.picks[1], SIM_FULL), detail: pickDetail(1, SIM_FULL) },
    { round: 2, label: '每个进程运行 1 µs 就读盘时的 CPU 利用率', passed: pickOk(2, s.picks[2], SIM_IO), detail: pickDetail(2, SIM_IO) },
    {
      round: 3,
      label: `时间片 ${s.quantum} ms：利用率 ≥ ${pct(TUNE.targetU, 0)} 且每次轮到间隔 ≤ ${TUNE.maxGap} ms`,
      passed: v.okU && v.okGap,
      detail: `利用率 ${pct(v.u, 2)}${v.okU ? '' : '（不够）'}，最长要等 ${v.gap} ms${v.okGap ? '' : '（太久）'}`,
    },
  ]);
  return {
    ...g,
    stars: g.passed ? Math.max(1, 3 - firstMisses) : undefined,
    metrics: [
      { label: '时间片', value: `${s.quantum} ms` },
      { label: '利用率', value: pct(v.u, 1) },
      { label: '首答错', value: String(firstMisses) },
    ],
  };
}

export function autoSolveO03(start: O03State): TimedAction<O03Action>[] {
  const out: TimedAction<O03Action>[] = [];
  let s = start;
  const push = (action: O03Action, delayMs: number, caption: string) => {
    out.push({ action, delayMs, caption });
    s = reduceO03(s, action);
  };
  const exact = slotsPerPeriod(SLICE_US, SWITCH_US, SECOND_US);
  push({ type: 'selectRound', index: 0 }, 500, '钟面是 1 秒。每一格 = 一次 1 µs 的切换 + 一个 50 ms 的时间片。');
  push({ type: 'setSlots', text: String(Math.round(exact)) }, 2600, `1 000 000 µs ÷ 50 001 µs = ${exact.toFixed(4)}：差一点点就是 20 个。`);
  push({ type: 'commitSlots' }, 1200, '揭晓：钟面上正好排了将近 20 格。');
  push({ type: 'selectRound', index: 1 }, 1800, '每个进程都把 50 ms 用满，然后切换 1 µs 给下一个。');
  const b = OPTIONS[1].find((o) => pickOk(1, o.id, SIM_FULL)) as UtilOption;
  push({ type: 'pick', round: 1, id: b.id }, 2800, `利用率 = 有效运行 ÷（有效运行 + 切换）= 50 000 ÷ 50 001 ≈ ${formatFraction(b.value)}。切换细得几乎看不见。`);
  push({ type: 'selectRound', index: 2 }, 2200, '现在每个进程只跑 1 µs 就去读盘，时间片提前结束，马上又要切换。');
  const c = OPTIONS[2].find((o) => pickOk(2, o.id, SIM_IO)) as UtilOption;
  push({ type: 'pick', round: 2, id: c.id }, 2800, `每 1 µs 的工作配一次 1 µs 的切换：1 ÷ (1 + 1) = ${formatFraction(c.value)}，一半时间花在切换上。`);
  push({ type: 'selectRound', index: 3 }, 2200, `切换要 ${TUNE.switchCost} ms。时间片越大，切换占比越小，但别人要等得越久。`);
  let q = s.quantum;
  const target = (() => {
    for (let x = TUNE.min; x <= TUNE.max; x += TUNE.step) {
      const v = tuneVerdict(x);
      if (v.okU && v.okGap) return x;
    }
    return q;
  })();
  const stepDir = target > q ? TUNE.step * 2 : -TUNE.step * 2;
  while ((stepDir > 0 && q + stepDir < target) || (stepDir < 0 && q + stepDir > target)) {
    q += stepDir;
    const v = tuneVerdict(q);
    push({ type: 'setQuantum', quantum: q }, 1000, `时间片 ${q} ms：利用率 ${pct(v.u, 1)}，最长等 ${v.gap} ms。`);
  }
  const v = tuneVerdict(target);
  push({ type: 'setQuantum', quantum: target }, 1600, `时间片 ${target} ms：利用率 ${pct(v.u, 1)} ≥ 90%，最长等 ${v.gap} ms ≤ ${TUNE.maxGap} ms，两头都满足。`);
  return out;
}
