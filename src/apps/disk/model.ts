import type { GradeResult } from '../../platform/contracts.ts';
import { access, billOf, BLOCKS, blockAt, endOf, hundred, MS, SECTORS, sectorOf, toMs, TRACKS, trackOf, type Bill, type Op } from './engine/drive.ts';
import { build, find, findRange, homeOf, INDEXES, mount, open, ORGS, scattered, type Cell, type File, type IndexKind, type Org, type Plan } from './engine/files.ts';
import { ASKED, BUCKETS, LOG_TRACK, work, type Report } from './engine/job.ts';
import { between, personOf } from './engine/people.ts';
import { survey } from './engine/survey.ts';

export const PROBES = ['find', 'range', 'buckets'] as const;
export type Probe = (typeof PROBES)[number];
export const PROBE_NAME: Readonly<Record<Probe, string>> = { find: '查一个人', range: '查一段', buckets: '分桶' };

/** The three people of the first act. The second lies on the same track as the first. */
export const WANTED = [1265, 1760, 1365] as const;
/** Looked for one after another in the second act. */
export const SOUGHT = [1725, 1290, 1565, 1080, 1510] as const;
export const SPAN = [1400, 1595] as const;
/** The whole job of the last act has to fit into this much time of the disk. */
export const LIMIT = 1000 * MS;

/** Operations that belong together: one search, on one arrangement of the disk. */
export interface Part {
  readonly org: Org | null;
  readonly ops: readonly Op[];
}
export interface Run {
  /** Grows with every run. */
  readonly n: number;
  readonly what: 'seek' | 'hundred' | 'reveal' | 'again' | 'trial';
  readonly parts: readonly Part[];
}
/** One line of the time account in the first act. */
export interface Line {
  readonly id: number;
  readonly right: boolean;
  readonly op: Op;
}
type Bills = Readonly<Partial<Record<Org, Bill>>>;

export interface DiskState {
  readonly act: string;
  readonly run: Run | null;
  readonly runs: number;

  /** Where the arm rests and what the clock says after the last operation of the first act. */
  readonly track: number;
  readonly clock: number;
  /** Track the player has set the arm to, before it is sent there. */
  readonly aim: number | null;
  readonly found: number;
  readonly lines: readonly Line[];
  /** Where the hundred requests began; the rest follows from that. */
  readonly hundred: { readonly from: number; readonly start: number } | null;

  readonly probe: Probe;
  /** What lies on the disk now. */
  readonly org: Org;
  /** Which one the player thinks reads least, null until one has been picked. */
  readonly guess: Readonly<Record<'find' | 'range', Org | null>>;
  readonly shown: Readonly<Record<Probe, boolean>>;
  readonly bills: Readonly<Record<'find' | 'range', Bills>>;
  readonly index: IndexKind;
  /** The index has been read and the power has been on since. */
  readonly loaded: boolean;
  readonly sought: number;
  readonly last: { readonly org: Org; readonly id: number; readonly bill: Bill; readonly fromDisk: boolean } | null;
  readonly buckets: number;
  /** The player has seen a search crawl along an overflow chain. */
  readonly broke: boolean;

  readonly plan: Plan;
  readonly report: Report | null;
}

export type DiskAction =
  /** `now`: how far the disk's clock has come while the player was thinking. */
  | { type: 'seek'; track: number; sector?: number; now?: number }
  | { type: 'aim'; track: number }
  | { type: 'hundred'; now?: number }
  | { type: 'tick' }
  | { type: 'probe'; probe: Probe }
  | { type: 'org'; org: Org }
  | { type: 'reveal' }
  | { type: 'index'; kind: IndexKind }
  | { type: 'again' }
  | { type: 'power' }
  | { type: 'buckets'; value: number }
  | { type: 'choose'; patch: Partial<Plan> }
  | { type: 'trial' };

const fresh: DiskState = {
  act: 'play',
  run: null,
  runs: 0,
  track: 0,
  clock: 0,
  aim: null,
  found: 0,
  lines: [],
  hundred: null,
  probe: 'find',
  org: 'sequence',
  guess: { find: null, range: null },
  shown: { find: false, range: false, buckets: false },
  bills: { find: {}, range: {} },
  index: 'partial',
  loaded: false,
  sought: 0,
  last: null,
  buckets: 41,
  broke: false,
  // as the last administrator left it
  plan: { org: 'sequence', main: 11, index: 'dense', indexTrack: 0, buckets: 40 },
  report: null,
};

/* ---------------- what lies on the disk ---------------- */

export const wantedOf = (s: DiskState) => personOf(WANTED[s.found % WANTED.length])!;
export const soughtOf = (s: DiskState) => personOf(SOUGHT[s.sought % SOUGHT.length])!;

const PIECES = scattered();
const kept = new Map<string, File>();
/** The same plan gives the same object, so a picture is only redrawn when the disk changes. */
export function fileOf(plan: Plan): File {
  const key = [plan.org, plan.main, plan.index, plan.indexTrack, plan.buckets].join();
  let file = kept.get(key);
  if (!file) {
    if (kept.size > 40) kept.clear();
    kept.set(key, (file = build(plan)));
  }
  return file;
}
/** The three are compared with the index of the slides; a finer one can be tried on single searches. */
export const planOf = (s: DiskState, org: Org = s.org): Plan => ({ org, main: 6, index: s.probe === 'find' && s.shown.find ? s.index : 'partial', indexTrack: 2, buckets: s.probe === 'buckets' ? s.buckets : 41 });
/** The arrangement to draw. While several are run in turn, `org` says which one it is. */
export function cellsOf(s: DiskState, org?: Org | null): readonly (Cell | null)[] {
  if (s.act === 'play') return PIECES;
  return fileOf(s.act === 'build' ? s.plan : planOf(s, org ?? s.org)).cells;
}
/** Tracks a file takes, its overflow blocks included. */
export const tracksOf = (plan: Plan): number => {
  const f = fileOf({ ...plan, main: 0, indexTrack: TRACKS - 1 });
  return Math.ceil((f.main.count + f.overflow.count) / SECTORS);
};
/** Blocks two things lay claim to. */
export function clashes(plan: Plan): readonly number[] {
  const f = fileOf(plan);
  const log = f.cells.flatMap((c, b) => (c && trackOf(b) === LOG_TRACK ? [b] : []));
  return [...new Set([...f.clash, ...log])];
}
export const peopleAt = (cells: readonly (Cell | null)[], block: number) => {
  const c = cells[block];
  return c && 'people' in c ? c.people : null;
};

/** How many people each bucket got, its overflow blocks included. */
export function loads(file: File): readonly number[] {
  const out = Array.from({ length: file.plan.buckets }, () => 0);
  for (const c of file.cells) if (c?.kind === 'bucket' || c?.kind === 'overflow') out[c.no] += c.people.length;
  return out;
}
/** Blocks that hold somebody with one of these numbers. */
export const blocksWith = (cells: readonly (Cell | null)[], lo: number, hi = lo): readonly number[] =>
  cells.flatMap((c, b) => (c && 'people' in c && c.people.some((p) => p.id >= lo && p.id <= hi) ? [b] : []));

export const hundredBill = (s: DiskState): Bill | null => s.hundred && billOf(hundred(s.hundred.from, s.hundred.start));

/* ---------------- reducer ---------------- */

const start = (s: DiskState, what: Run['what'], parts: readonly Part[]): DiskState => ({ ...s, runs: s.runs + 1, run: { n: s.runs + 1, what, parts } });

function search(s: DiskState, org: Org, id: number, cold: boolean): { ops: readonly Op[]; fromDisk: boolean } {
  const file = build(planOf(s, org)), drive = mount(file);
  // what is in memory was read from this very file
  const memory = org === 'index' && !cold && s.loaded ? open(mount(file), file) : open(drive, file);
  const fromDisk = drive.ops.length > 0;
  if (find(drive, file, id, memory)?.id !== id) throw new Error(`${id} is on the disk and was not found`);
  return { ops: drive.ops, fromDisk };
}
function span(s: DiskState, org: Org): readonly Op[] {
  const file = build(planOf(s, org)), drive = mount(file);
  const got = findRange(drive, file, SPAN[0], SPAN[1], open(drive, file));
  if (got.length !== between(...SPAN).length) throw new Error('the range came back incomplete');
  return drive.ops;
}

function tick(s: DiskState): DiskState {
  const { run } = s;
  if (!run) return s;
  const next: DiskState = { ...s, run: null };
  const ops = run.parts[run.parts.length - 1].ops;
  switch (run.what) {
    case 'seek': {
      const op = ops[0], want = wantedOf(s);
      const right = (peopleAt(PIECES, op.block) ?? []).some((p) => p.id === want.id);
      return { ...next, track: trackOf(op.block), clock: endOf(op), found: s.found + (right ? 1 : 0), lines: [...s.lines, { id: want.id, right, op }].slice(-4) };
    }
    case 'hundred':
      return { ...next, track: trackOf(ops[ops.length - 1].block), clock: endOf(ops[ops.length - 1]), hundred: { from: ops[0].from, start: ops[0].start } };
    case 'reveal': {
      const probe = s.probe as 'find' | 'range';
      const bills = Object.fromEntries(run.parts.map((p) => [p.org, billOf(p.ops)])) as Bills;
      return { ...next, loaded: true, shown: { ...s.shown, [probe]: true }, bills: { ...s.bills, [probe]: bills }, sought: s.sought + (probe === 'find' ? 1 : 0), last: null };
    }
    case 'again': {
      const bill = billOf(ops), org = run.parts[0].org!;
      if (s.probe === 'buckets') {
        const id = survey(planOf(s)).worst;
        const mended = s.broke && bill.reads === 1;
        return { ...next, last: { org, id, bill, fromDisk: false }, broke: s.broke || bill.reads > 2, shown: { ...s.shown, buckets: s.shown.buckets || mended } };
      }
      return { ...next, loaded: s.loaded || org === 'index', last: { org, id: soughtOf(s).id, bill, fromDisk: ops.some((o) => o.what === 'index') }, sought: s.sought + 1 };
    }
    case 'trial':
      return { ...next, report: work(s.plan) };
  }
}

/** The arm and the platter do one thing at a time. */
export function reduce(s: DiskState, a: DiskAction): DiskState {
  if (a.type === 'tick') return tick(s);
  if (s.run) {
    // a trial is given up as soon as something is changed
    if (s.run.what === 'trial' && (a.type === 'choose' || a.type === 'trial')) return reduce({ ...s, run: null }, a);
    return s;
  }
  switch (a.type) {
    case 'seek': {
      if (a.track < 0 || a.track >= TRACKS) return s;
      const block = blockAt(a.track, a.sector ?? sectorOf(homeOf(wantedOf(s).id)));
      return start({ ...s, aim: null }, 'seek', [{ org: null, ops: [access(s.track, Math.max(s.clock, a.now ?? 0), block, peopleAt(PIECES, block) ? 'data' : 'other')] }]);
    }
    case 'aim':
      return a.track === (s.aim ?? s.track) || a.track < 0 || a.track >= TRACKS ? s : { ...s, aim: a.track === s.track ? null : a.track };
    case 'hundred':
      return s.found ? start({ ...s, aim: null }, 'hundred', [{ org: null, ops: hundred(s.track, Math.max(s.clock, a.now ?? 0)) }]) : s;

    case 'probe':
      // a finer index is another file: it has to be opened again
      return a.probe === s.probe ? s : { ...s, probe: a.probe, loaded: s.loaded && s.index === 'partial', last: null, org: a.probe === 'buckets' ? 'hash' : ((!s.shown[a.probe] && s.guess[a.probe]) || s.org) };
    case 'org':
      if (s.probe === 'buckets') return s;
      // before the answer this is the guess; the one that already lies there has to be picked as well
      if (!s.shown[s.probe]) return s.guess[s.probe] === a.org ? s : { ...s, org: a.org, guess: { ...s.guess, [s.probe]: a.org }, last: null };
      return a.org === s.org ? s : { ...s, org: a.org, last: null };
    case 'reveal': {
      const { probe } = s;
      if (probe === 'buckets' || s.shown[probe] || s.guess[probe] === null) return s;
      const parts = ORGS.map((org) => ({ org, ops: probe === 'find' ? search(s, org, soughtOf(s).id, true).ops : span(s, org) }));
      return start({ ...s, last: null }, 'reveal', parts);
    }
    case 'index':
      return s.index === a.kind ? s : { ...s, index: a.kind, loaded: false, last: null };
    case 'again': {
      if (s.probe === 'buckets') return start({ ...s, last: null }, 'again', [{ org: 'hash', ops: search(s, 'hash', survey(planOf(s)).worst, true).ops }]);
      if (s.probe !== 'find' || !s.shown.find) return s;
      return start({ ...s, last: null }, 'again', [{ org: s.org, ops: search(s, s.org, soughtOf(s).id, false).ops }]);
    }
    case 'power':
      return s.loaded ? { ...s, loaded: false, last: null } : s;
    case 'buckets':
      return a.value === s.buckets ? s : { ...s, buckets: a.value, last: null };

    case 'choose': {
      const plan = { ...s.plan, ...a.patch };
      const main = Math.max(0, Math.min(plan.main, TRACKS - tracksOf(plan)));
      return { ...s, plan: { ...plan, main }, report: null };
    }
    case 'trial':
      return start({ ...s, report: null }, 'trial', [{ org: s.plan.org, ops: work(s.plan).ops }]);
  }
}

/* ---------------- verdicts ---------------- */

export const ms = (units: number, digits = 1) => toMs(units).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const percent = (part: number, whole: number) => `${Math.round((part / whole) * 100)}%`;

function playVerdict(s: DiskState): GradeResult | null {
  if (s.run || s.found < WANTED.length || !s.hundred) return null;
  const h = hundredBill(s)!;
  return {
    passed: true,
    summary: '人找到了，时间花在哪里也看清了',
    checks: [],
    metrics: [
      { label: '平均读一块', value: `${ms(h.total / 100)} 毫秒` },
      { label: '其中寻道', value: percent(h.seek, h.total) },
      { label: '等盘片转', value: percent(h.wait, h.total) },
      { label: '真正在读', value: percent(h.transfer, h.total) },
    ],
  };
}
function inspectVerdict(s: DiskState): GradeResult | null {
  if (s.run || !PROBES.every((p) => s.shown[p])) return null;
  const { find: one, range } = s.bills;
  return {
    passed: true,
    summary: '三种放法都查过了',
    checks: [],
    metrics: [
      { label: '查一个人，哈希读', value: `${one.hash?.reads} 块` },
      { label: '查一段，哈希读', value: `${range.hash?.reads} 块` },
      { label: '查一段，索引读', value: `${range.index?.reads} 块` },
    ],
  };
}

const list = (tracks: readonly number[]) => [...new Set(tracks)].sort((a, b) => a - b).join('、');
/** What the two checks of the last act say about a plan that was tried. */
export function findings(r: Report) {
  const wrong = r.wrong.single + r.wrong.range + r.wrong.batch, asked = r.marks.length;
  return [
    { label: '每一次都查对', passed: wrong === 0 && !r.file.spill, detail: wrong ? `${asked} 次里错了 ${wrong} 次` : `${asked} 次全对` },
    { label: `总时间不超过 ${ms(LIMIT, 0)} 毫秒`, passed: r.bill.total <= LIMIT, detail: `用了 ${ms(r.bill.total)} 毫秒` },
  ] as const;
}
export function why(r: Report): string {
  const { plan } = r.file;
  const hit = clashes(plan);
  if (r.wrong.single + r.wrong.range + r.wrong.batch) {
    const onLog = hit.some((b) => trackOf(b) === LOG_TRACK);
    return onLog
      ? `第 ${LOG_TRACK} 道要写日志，文件不能压在上面：日志把记录盖掉了`
      : `索引和主文件抢了第 ${list(hit.map(trackOf))} 道，后写的盖掉了先写的`;
  }
  if (plan.org === 'sequence') return `${ASKED.length} 次单查用了 ${ms(r.spent.single, 0)} 毫秒：每次都从文件开头读起`;
  const look = survey(plan);
  if (plan.org === 'hash' && look.reads > 1.5) return `除以 ${plan.buckets}，全班只落进 ${look.used} 个桶，平均要读 ${look.reads.toFixed(1)} 块才找到人`;
  return `磁头每次都要回第 ${LOG_TRACK} 道写日志。寻道一共用了 ${ms(r.bill.seek, 0)} 毫秒，把文件${plan.org === 'index' ? '和索引' : ''}放近一些`;
}
export async function gradeBuild(s: DiskState): Promise<GradeResult> {
  const r = work(s.plan), checks = findings(r), passed = checks.every((c) => c.passed);
  return {
    passed,
    summary: passed ? '全都查对了，时间也够' : why(r),
    checks: checks.map((c) => ({ ...c })),
    metrics: [
      { label: '单查', value: `${ms(r.spent.single, 0)} 毫秒` },
      { label: '查一段', value: `${ms(r.spent.range, 0)} 毫秒` },
      { label: '整批更新', value: `${ms(r.spent.batch, 0)} 毫秒` },
    ],
  };
}
export const verdict = (s: DiskState, act: string) => (act === 'play' ? playVerdict(s) : act === 'inspect' ? inspectVerdict(s) : gradeBuild(s));

/* ---------------- drafts ---------------- */

export const serialize = (s: DiskState) => ({
  v: 1,
  track: s.track,
  clock: s.clock,
  found: s.found,
  lines: s.lines.map(({ id, right, op }) => ({ id, right, from: op.from, start: op.start, block: op.block })),
  hundred: s.hundred,
  probe: s.probe,
  org: s.org,
  guess: s.guess,
  shown: s.shown,
  index: s.index,
  sought: s.sought,
  buckets: s.buckets,
  broke: s.broke,
  plan: s.plan,
});

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const oneOf = <T,>(all: readonly T[], x: unknown, otherwise: T): T => all.find((v) => v === x) ?? otherwise;
const whole = (x: unknown, max: number, otherwise: number) => (Number.isInteger(x) && (x as number) >= 0 && (x as number) <= max ? (x as number) : otherwise);

/** Reads what it can, works the results out again, and starts afresh with the rest. */
export function restore(draft?: unknown): DiskState {
  if (!isObject(draft) || draft.v !== 1) return fresh;
  const part = (k: string) => (isObject(draft[k]) ? (draft[k] as Record<string, unknown>) : {});
  const g = part('guess'), k = part('shown'), p = part('plan'), h = part('hundred');
  const lines = (Array.isArray(draft.lines) ? draft.lines : []).flatMap((l): Line[] => {
    if (!isObject(l) || personOf(l.id as number) === null) return [];
    const from = whole(l.from, TRACKS - 1, -1), at = whole(l.start, Number.MAX_SAFE_INTEGER, -1), block = whole(l.block, BLOCKS - 1, -1);
    if (from < 0 || at < 0 || block < 0) return [];
    return [{ id: l.id as number, right: homeOf(l.id as number) === block, op: access(from, at, block, 'data') }];
  });
  const found = whole(draft.found, 1000, 0), track = whole(draft.track, TRACKS - 1, 0);
  const base: DiskState = {
    ...fresh,
    track,
    clock: whole(draft.clock, Number.MAX_SAFE_INTEGER, 0),
    found,
    lines: lines.slice(-4),
    hundred: isObject(draft.hundred) && found ? { from: whole(h.from, TRACKS - 1, 0), start: whole(h.start, Number.MAX_SAFE_INTEGER, 0) } : null,
    probe: oneOf(PROBES, draft.probe, 'find'),
    org: oneOf(ORGS, draft.org, 'sequence'),
    guess: { find: oneOf<Org | null>(ORGS, g.find, null), range: oneOf<Org | null>(ORGS, g.range, null) },
    index: oneOf(INDEXES, draft.index, 'partial'),
    sought: whole(draft.sought, 1000, 0),
    buckets: oneOf(BUCKETS as readonly number[], draft.buckets, 41),
    broke: draft.broke === true,
  };
  const shown = { find: k.find === true, range: k.range === true, buckets: k.buckets === true };
  const cold: DiskState = { ...base, probe: 'find', index: 'partial' };
  const bills = {
    find: shown.find ? (Object.fromEntries(ORGS.map((o) => [o, billOf(search(cold, o, SOUGHT[0], true).ops)])) as Bills) : {},
    range: shown.range ? (Object.fromEntries(ORGS.map((o) => [o, billOf(span(cold, o))])) as Bills) : {},
  };
  const org = oneOf(ORGS, p.org, fresh.plan.org), index = oneOf(INDEXES, p.index, fresh.plan.index), buckets = oneOf(BUCKETS as readonly number[], p.buckets, fresh.plan.buckets);
  const plan = { org, index, buckets, main: whole(p.main, TRACKS - 1, fresh.plan.main), indexTrack: whole(p.indexTrack, TRACKS - 1, fresh.plan.indexTrack) };
  return { ...reduce({ ...base, shown, bills }, { type: 'choose', patch: plan }), org: base.probe === 'buckets' ? 'hash' : base.org };
}

/** Walking to another bench stops the machines, not the work. */
export const enter = (s: DiskState, act: string): DiskState => ({ ...s, act, run: null, aim: null });
