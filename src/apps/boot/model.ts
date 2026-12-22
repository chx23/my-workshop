import type { GradeResult } from '../../platform/contracts.ts';
import { hex, isRom, mostFrom, PLACES_TO_PUT, start, whatWentWrong, type BootRun, type Haul } from './engine/load.ts';
import { lineAt } from './engine/listing.ts';
import { KEY_NAMES, LIMIT_BEATS, runPlan, SLICES, USED, WAYS, type Plan, type PlanRun } from './engine/plan.ts';
import { laneOf } from './engine/race.ts';
import { answers, JOBS, SWAP_REGS, SWAP_SOURCE, takeTurns, type SwapRun } from './engine/swap.ts';
import { EVERY_REGISTER, PC, ROUTINE, type Saved } from './engine/system.ts';

export const PROBES = ['mover', 'swap'] as const;
export type Probe = (typeof PROBES)[number];
export const PROBE_NAME: Readonly<Record<Probe, string>> = { mover: '谁来搬', swap: '漏存一个' };
/** What a guess about beats can be set to. */
export const BEAT_CHOICES = [20, 50, 100, 200, 400, 800] as const;
export const HARMS = ['none', 'stop', 'wrong'] as const;
export type Harm = (typeof HARMS)[number];
export const HARM_NAME: Readonly<Record<Harm, string>> = { none: '都还对', stop: '报错停下', wrong: '照常跑完，但算错' };

/** Things that take time. The scene shows them; `tick` ends them. */
export type Busy = 'waking' | 'moving' | 'jumping' | 'racing' | 'turning' | 'trying';
export const SECONDS: Readonly<Record<Busy, number>> = { waking: 3.6, moving: 1.5, jumping: 1.9, racing: 9.5, turning: 3.4, trying: 3.2 };

export interface BootState {
  readonly act: string;
  readonly busy: Busy | null;
  /** Grows with everything that takes time, so that the same thing can start twice in a row. */
  readonly n: number;

  readonly on: boolean;
  /** Sector under the head. */
  readonly sector: number;
  readonly to: number | null;
  readonly first: number;
  readonly moved: number;
  readonly boot: BootRun | null;

  readonly probe: Probe;
  readonly guess: { readonly hand: number | null; readonly dma: number | null; readonly harm: Harm | null };
  readonly shown: { readonly mover: boolean; readonly swap: boolean };
  /** Beat both cards are stopped at once the race is over. */
  readonly beat: number;
  readonly saved: readonly Saved[];
  readonly loaded: readonly Saved[];
  /** The change was done by hand and both programs came out right. */
  readonly whole: boolean;
  readonly leave: Saved | null;
  /** Registers left out so far. */
  readonly tried: readonly Saved[];
  /** The run on show: the register it left out, or that it left out none. */
  readonly ran: Saved | 'none' | null;

  readonly plan: Plan;
  readonly trial: boolean;
}

export type BootAction =
  | { type: 'power' }
  | { type: 'spin'; sector: number }
  | { type: 'aim'; to: number }
  | { type: 'pull' }
  | { type: 'jump' }
  | { type: 'tick' }
  | { type: 'probe'; probe: Probe }
  | { type: 'guess'; patch: Partial<BootState['guess']> }
  | { type: 'reveal' }
  | { type: 'beat'; beat: number }
  | { type: 'clash' }
  | { type: 'save'; reg: Saved }
  | { type: 'load'; reg: Saved }
  | { type: 'rest' }
  | { type: 'run' }
  | { type: 'leave'; reg: Saved }
  | { type: 'plan'; patch: Partial<Plan> }
  | { type: 'keep'; reg: Saved }
  | { type: 'trial' };

export const RACE_BEATS = laneOf('poll').total;
const fresh: BootState = {
  act: 'play',
  busy: null,
  n: 0,
  on: false,
  sector: 0,
  to: null,
  first: 0,
  moved: 0,
  boot: null,
  probe: 'mover',
  guess: { hand: null, dma: null, harm: null },
  shown: { mover: false, swap: false },
  beat: RACE_BEATS,
  saved: [],
  loaded: [],
  whole: false,
  leave: null,
  tried: [],
  ran: null,
  plan: { disk: 'poll', keys: 'poll', slice: 480, saves: [PC] },
  trial: false,
};

export const regName = (r: Saved) => (r === PC ? 'PC' : `R${r}`);
export const haulOf = (s: BootState): Haul | null => (s.to === null || s.moved === 0 ? null : { first: s.first, count: s.moved, to: s.to });
/** The run of the two programs that is on show. */
export const swapOf = (s: BootState): SwapRun | null => (s.ran === null ? null : takeTurns(s.ran === 'none' ? SWAP_REGS : SWAP_REGS.filter((r) => r !== s.ran)));
export const listOf = (leave: Saved | null) => (leave === null ? SWAP_REGS : SWAP_REGS.filter((r) => r !== leave));

/* ---------------- reducer ---------------- */

const begin = (s: BootState, busy: Busy): BootState => ({ ...s, busy, n: s.n + 1 });

function done(s: BootState): BootState {
  const next = { ...s, busy: null };
  switch (s.busy) {
    case 'waking':
      return { ...next, on: true };
    case 'moving': {
      const moved = s.moved + 1;
      // a chip that cannot be written stops the machine at the first block
      const boot = isRom(s.to!) ? start({ first: s.first, count: moved, to: s.to! }) : null;
      return { ...next, moved, boot, sector: Math.min(s.first + moved, s.first + mostFrom(s.first) - 1) };
    }
    case 'jumping':
      return { ...next, boot: start(haulOf(s)!) };
    case 'racing':
      return { ...next, shown: { ...s.shown, mover: true }, beat: RACE_BEATS };
    case 'turning': {
      if (s.leave === null) return { ...next, whole: true, ran: 'none' };
      const tried = s.tried.includes(s.leave) ? s.tried : [...s.tried, s.leave];
      const broke = !takeTurns(listOf(s.leave)).right.every(Boolean);
      return { ...next, tried, ran: s.leave, shown: { ...s.shown, swap: s.shown.swap || broke } };
    }
    case 'trying':
      return { ...next, trial: true };
    default:
      return s;
  }
}

export function reduce(s: BootState, a: BootAction): BootState {
  if (a.type === 'tick') return done(s);
  if (s.busy) return s;
  switch (a.type) {
    case 'power':
      // memory forgets everything the moment the power goes
      return begin({ ...s, on: false, moved: 0, boot: null, sector: s.moved ? s.first : s.sector }, 'waking');
    case 'spin':
      return s.moved || s.boot || s.sector === a.sector ? s : { ...s, sector: a.sector };
    case 'aim':
      return s.moved || s.boot || s.to === a.to ? s : { ...s, to: a.to };
    case 'pull': {
      if (!s.on || s.to === null || s.boot || (s.moved && s.moved >= mostFrom(s.first))) return s;
      return begin(s.moved ? s : { ...s, first: s.sector }, 'moving');
    }
    case 'jump':
      return s.on && s.moved && !s.boot ? begin(s, 'jumping') : s;

    case 'probe':
      return s.probe === a.probe ? s : { ...s, probe: a.probe };
    case 'guess':
      if ((s.shown.mover && !('harm' in a.patch)) || ('harm' in a.patch && (!s.whole || s.tried.length > 0))) return s;
      return { ...s, guess: { ...s.guess, ...a.patch } };
    case 'reveal':
      return s.guess.hand === null || s.guess.dma === null ? s : begin(s, 'racing');
    case 'beat':
      return s.shown.mover ? { ...s, beat: Math.max(1, Math.min(RACE_BEATS, Math.round(a.beat))) } : s;
    case 'clash': {
      if (!s.shown.mover) return s;
      const { waits } = laneOf('dma').run;
      let t = waits.findIndex((w, i) => w === 1 && i > s.beat);
      if (t < 0) t = waits.indexOf(1);
      return { ...s, beat: t };
    }
    case 'save':
      return s.whole || s.saved.includes(a.reg) ? s : { ...s, saved: [...s.saved, a.reg] };
    case 'load':
      return s.whole || !s.saved.includes(a.reg) || s.loaded.includes(a.reg) ? s : { ...s, loaded: [...s.loaded, a.reg] };
    case 'rest':
      return s.whole || !s.loaded.length ? s : { ...s, saved: SWAP_REGS, loaded: SWAP_REGS };
    case 'run':
      if (!s.whole) return s.loaded.length === SWAP_REGS.length ? begin(s, 'turning') : s;
      return s.leave === null ? s : begin(s, 'turning');
    case 'leave':
      return s.whole && s.guess.harm ? { ...s, leave: a.reg, ran: s.ran === a.reg ? s.ran : 'none' } : s;

    case 'plan':
      return { ...s, plan: { ...s.plan, ...a.patch }, trial: false };
    case 'keep': {
      const on = s.plan.saves.includes(a.reg);
      return { ...s, trial: false, plan: { ...s.plan, saves: EVERY_REGISTER.filter((r) => (r === a.reg ? !on : s.plan.saves.includes(r))) } };
    }
    case 'trial':
      return begin({ ...s, trial: false }, 'trying');
  }
}

/** Walking to another place stops the machines, not the work. */
export const enter = (s: BootState, act: string): BootState => (s.busy || s.act !== act ? { ...s, act, busy: null } : s);

/* ---------------- verdicts ---------------- */

export const thousands = (n: number) => Math.round(n).toLocaleString('en-US');

function playVerdict(s: BootState): GradeResult | null {
  if (s.busy || !s.boot?.ok) return null;
  return {
    passed: true,
    summary: '空内存里装进了内核，机器自己跑起来了',
    checks: [],
    metrics: [
      { label: '搬了', value: `${s.moved} 块，${s.boot.copies.length * 4} 个字` },
      { label: '放在', value: hex(s.to!) },
      { label: '屏幕上', value: s.boot.output },
    ],
  };
}

function inspectVerdict(s: BootState): GradeResult | null {
  if (s.busy || !s.shown.mover || !s.shown.swap) return null;
  return {
    passed: true,
    summary: '搬运和切换都亲手拆开看过了',
    checks: [],
    metrics: [
      { label: '自己搬，CPU 花', value: `${laneOf('poll').spent} 拍` },
      { label: '交给 DMA，CPU 花', value: `${laneOf('dma').spent} 拍` },
      { label: '漏存过', value: s.tried.map(regName).join('、') },
    ],
  };
}

/** The first instruction that worked with somebody else's value, in words. */
export function culprit(r: SwapRun): { readonly job: number; readonly line: string; readonly text: string } | null {
  const f = r.run.foreign;
  if (!f) return null;
  const line = lineAt(SWAP_SOURCE, f.pc)?.text ?? hex(f.pc);
  if (f.reg === PC) return { job: f.job, line, text: `轮到${JOBS[f.job].name}了，PC 却还指着${JOBS[f.owner].name}的第 ${hex(f.got)} 格，它就接着跑${JOBS[f.owner].name}的程序。` };
  return { job: f.job, line, text: `${JOBS[f.job].name}执行 ${line} 时，${regName(f.reg)} 里是${JOBS[f.owner].name}留下的 ${f.got}，本来该是 ${f.want}。` };
}
/** What came of leaving one register out. */
export function outcome(s: BootState): { readonly ok: boolean; readonly text: string } | null {
  const r = swapOf(s);
  if (!r || s.ran === null) return null;
  if (s.ran === 'none') return { ok: true, text: `甲得 ${r.results[0]}，乙得 ${thousands(r.results[1]!)}，和各自单独跑一模一样。` };
  if (r.right.every(Boolean)) return { ok: true, text: `漏存 ${regName(s.ran)} 没出错：这两个程序都没用到它。可是操作系统不知道，只好每个都存。${s.shown.swap ? '' : '再漏存一个用到的试试。'}` };
  const wrong = JOBS.map((j, i) => (r.right[i] ? null : `${j.name}得 ${r.results[i] === null ? '不出结果' : thousands(r.results[i]!)}，该是 ${thousands(answers()[i])}`)).filter(Boolean).join('；');
  return { ok: false, text: `${wrong}。没有任何报错。${culprit(r)?.text ?? ''}` };
}

const JOB_NAMES = ['读硬盘', '算总数', '显示打字'] as const;
export interface Finding {
  readonly id: 'sum' | 'disk' | 'keys' | 'beats';
  readonly label: string;
  readonly passed: boolean;
  readonly detail: string;
  readonly why: string;
}
/** The four checks of the third act. Every number comes from the run itself. */
export function findings(r: PlanRun): readonly Finding[] {
  const { run, plan, checks } = r, f = run.foreign;
  const owner = (n: number) => (n === ROUTINE ? '中断程序' : `「${JOB_NAMES[n]}」`);
  const mixed = f ? (f.reg === PC ? `PC 没存，切换以后不知道从哪一条接着做，跑到了别人的程序里` : `${regName(f.reg)} 没存，「${JOB_NAMES[f.job]}」用到它时，里面是${owner(f.owner)}留下的 ${f.got}`) : null;
  const ports = run.keys.filter((k) => k.lost === 'port').length, full = run.keys.filter((k) => k.lost === 'ring').length;
  const keyWhy = plan.keys === 'dma' ? `键盘走 DMA，要凑满 8 个键才通知一次，最后 ${r.lost} 个键一直等不到通知` : ports ? `时间片太长，还没轮到「显示打字」，接口里的键就被下一个盖掉了，丢了 ${ports} 个` : full ? `中断把键收进来了，可是时间片太长，4 格的小队列放不下，丢了 ${full} 个` : `时间到了还有 ${r.lost} 个键没显示`;
  const costs = [
    { n: r.overhead, text: `光是存取寄存器就用掉 ${thousands(r.overhead)} 拍，切换了 ${run.changes.length} 次，每次存 ${plan.saves.length} 个` },
    { n: plan.disk === 'irq' ? r.routine + run.interrupts.filter((i) => i.kind === 'word').length * 6 * plan.saves.length : 0, text: `硬盘每来一个字就打断一次，一共 ${run.interrupts.filter((i) => i.kind === 'word').length} 次` },
    { n: plan.disk === 'poll' ? r.asking : 0, text: `「读硬盘」一直在问字来了没有，自己花了 ${thousands(r.asking)} 拍` },
  ].sort((a, b) => b.n - a.n);
  return [
    { id: 'sum', label: '总数算对', passed: checks.sum, detail: r.sum === null ? '没有算完' : `得到 ${thousands(r.sum)}`, why: mixed ?? '时间到了还没有算完' },
    { id: 'disk', label: '硬盘读全', passed: checks.disk, detail: `${r.loaded} / 48 个字到位`, why: mixed ?? '时间到了还没有读完' },
    { id: 'keys', label: '打字不丢', passed: checks.keys, detail: r.lost ? `丢了 ${r.lost} 个键` : checks.keys ? `${KEY_NAMES.length} 个键都显示了` : '显示的字不对', why: r.lost ? keyWhy : (mixed ?? '显示的字和按下的不一样') },
    { id: 'beats', label: `不超过 ${thousands(LIMIT_BEATS)} 拍`, passed: checks.beats, detail: run.end === 'done' ? `用了 ${thousands(r.beats)} 拍` : run.end === 'starved' ? '一直在等按键' : '到最后也没做完', why: run.end === 'starved' ? keyWhy : costs[0].text },
  ];
}

export function gradeBuild(s: BootState): GradeResult {
  const r = runPlan(s.plan), all = findings(r);
  const failed = all.find((c) => !c.passed);
  return {
    passed: !failed,
    summary: failed ? failed.why : '三件事都做完了，没有算错，也没有丢字',
    checks: all.map(({ label, passed, detail }) => ({ label, passed, detail })),
    metrics: [
      { label: '总拍数', value: thousands(r.beats) },
      { label: '花在切换上', value: `${thousands(r.overhead)} 拍` },
      { label: '时间片', value: `${thousands(s.plan.slice)} 拍` },
    ],
  };
}
export const verdict = (s: BootState, act: string) => (act === 'play' ? playVerdict(s) : act === 'inspect' ? inspectVerdict(s) : gradeBuild(s));

/* ---------------- drafts ---------------- */

export const serialize = (s: BootState) => ({ v: 1, on: s.on, sector: s.sector, to: s.to, first: s.first, moved: s.moved, ended: s.boot !== null, probe: s.probe, guess: s.guess, shown: s.shown, saved: s.saved, loaded: s.loaded, whole: s.whole, tried: s.tried, plan: s.plan });

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const oneOf = <T,>(list: readonly T[], x: unknown, otherwise: T): T => list.find((v) => v === x) ?? otherwise;
const some = <T,>(list: readonly T[], x: unknown): T[] => (Array.isArray(x) ? list.filter((v) => x.includes(v)) : []);
const whole = (x: unknown, lo: number, hi: number) => (typeof x === 'number' && Number.isInteger(x) && x >= lo && x <= hi ? x : lo);

/** Reads what it can and starts afresh with the rest. */
export function restore(draft?: unknown): BootState {
  if (!isObject(draft) || draft.v !== 1) return fresh;
  const part = (k: string) => (isObject(draft[k]) ? (draft[k] as Record<string, unknown>) : {});
  const g = part('guess'), k = part('shown'), p = part('plan');
  const on = draft.on === true, to = oneOf<number | null>(PLACES_TO_PUT, draft.to, null);
  const first = whole(draft.first, 0, 7), moved = on && to !== null ? whole(draft.moved, 0, mostFrom(first)) : 0;
  const haul = moved ? { first, count: moved, to: to! } : null;
  const guess = { hand: oneOf<number | null>(BEAT_CHOICES, g.hand, null), dma: oneOf<number | null>(BEAT_CHOICES, g.dma, null), harm: oneOf<Harm | null>(HARMS, g.harm, null) };
  const loadedAll = draft.whole === true, saved = loadedAll ? [...SWAP_REGS] : some(SWAP_REGS, draft.saved);
  const tried = loadedAll && guess.harm ? some(SWAP_REGS, draft.tried) : [];
  return {
    ...fresh,
    on,
    to,
    first,
    moved,
    sector: moved ? Math.min(first + moved, 7) : whole(draft.sector, 0, 7),
    boot: haul && (draft.ended === true || isRom(haul.to)) ? start(haul) : null,
    probe: oneOf(PROBES, draft.probe, 'mover'),
    guess,
    shown: { mover: k.mover === true && guess.hand !== null && guess.dma !== null, swap: tried.some((r) => !takeTurns(listOf(r)).right.every(Boolean)) },
    saved,
    loaded: loadedAll ? [...SWAP_REGS] : some(saved, draft.loaded),
    whole: loadedAll,
    tried,
    ran: loadedAll ? 'none' : null,
    plan: { disk: oneOf(WAYS, p.disk, 'poll'), keys: oneOf(WAYS, p.keys, 'poll'), slice: oneOf<number>(SLICES, p.slice, 480), saves: Array.isArray(p.saves) ? some(EVERY_REGISTER, p.saves) : [PC] },
  };
}
export { USED, whatWentWrong };
