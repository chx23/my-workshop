import type { GradeResult } from '../../platform/contracts.ts';
import { allowed, needed, packClip, planOf, showClip, type Clip, type Plan, type Showing } from './engine/clip.ts';
import { KINDS, SLACKS, type Kind } from './engine/codec.ts';
import { byteLimit, deliver, judge, MOST_OFF, MOST_WAIT, type Delivery } from './engine/job.ts';
import { changed, CUT, FRAMES, FULL_HD_SECOND, PIXELS, rawBytes } from './engine/movie.ts';

export const PROBES = ['kinds', 'order', 'cut'] as const;
export type Probe = (typeof PROBES)[number];
export const PROBE_NAME: Readonly<Record<Probe, string>> = { kinds: '三种帧', order: '先解哪张', cut: '剪一刀' };
/** What the hand holds: one clip, three at once, or the scissors. */
export type Tool = Kind | 'BBP' | 'cut';
/** `less`: what is stored. In the first act, what differs from the picture before. */
export type View = 'picture' | 'less';

/** The middle act works on the first pictures of the ride. */
export const SHORT = 13;
/** The picture the questions are about, counted from 0. */
export const ASKED = 3;
/** Share of the complete picture that is left when only the difference is stored, in percent. */
export const SHARES = [90, 70, 50, 30, 10] as const;
/** The pattern of the course slide, carried on. */
export const SLIDE = planOf('IBBPBBPBBIBBP');
/** After a loss: this many spoiled pictures at most, without taking the lost one back. */
export const MOST_SPOILED = 4;
const allI = (n: number) => planOf('I'.repeat(n));

export interface VideoState {
  readonly act: string;
  /** The picture in the gate, from 0. */
  readonly at: number;
  /** Grows with every start of the film; null while it stands still. */
  readonly run: number | null;
  readonly runs: number;
  readonly view: View;

  /** Pictures pulled off the reel. */
  readonly out: number;
  readonly watched: boolean;
  /** Pictures that were laid over the one before them. */
  readonly compared: readonly number[];
  /** The picture the player last pointed at: "here the shot changes". */
  readonly claim: number | null;

  readonly probe: Probe;
  readonly tool: Tool | null;
  readonly desks: Readonly<Record<Probe, Plan>>;
  readonly lost: readonly number[];
  readonly guess: Readonly<Record<Probe, number | null>>;
  /** The answer is out, and the strip can be changed freely. */
  readonly told: Readonly<Record<Probe, boolean>>;
  readonly shown: Readonly<Record<Probe, boolean>>;

  readonly plan: Plan;
  readonly slack: number;
}

export type VideoAction =
  | { type: 'pull'; to: number }
  | { type: 'look'; at: number }
  | { type: 'view'; view: View }
  | { type: 'claim' }
  | { type: 'run' }
  | { type: 'ran' }
  | { type: 'halt' }
  | { type: 'probe'; probe: Probe }
  | { type: 'tool'; tool: Tool | null }
  | { type: 'guess'; value: number }
  | { type: 'reveal' }
  | { type: 'clip'; at: number; tool: Kind | 'BBP' }
  | { type: 'fill'; from: number; tool: Kind }
  | { type: 'snip'; at: number }
  | { type: 'slack'; value: number };

const no = { kinds: false, order: false, cut: false } as const;
const fresh: VideoState = {
  act: 'play',
  at: 0,
  run: null,
  runs: 0,
  view: 'picture',
  out: 1,
  watched: false,
  compared: [],
  claim: null,
  probe: 'kinds',
  tool: null,
  desks: { kinds: allI(SHORT), order: SLIDE, cut: SLIDE },
  lost: [],
  guess: { kinds: null, order: null, cut: null },
  told: no,
  shown: no,
  // the untouched second: every picture complete, every pixel kept
  plan: allI(FRAMES),
  slack: 0,
};

/* ---------------- what is on the machines ---------------- */

export const planNow = (s: VideoState): Plan => (s.act === 'inspect' ? s.desks[s.probe] : s.plan);
/** Pictures on the strip. */
export const lengthOf = (s: VideoState) => (s.act === 'play' ? s.out : s.act === 'inspect' ? SHORT : FRAMES);

let desk: { plan: Plan; lost: readonly number[]; clip: Clip; showing: Showing } | null = null;
const NONE: readonly number[] = [];
/** The short strip packed, and what the receiver makes of it with the cut pictures missing. */
export function deskOf(s: VideoState): { readonly clip: Clip; readonly showing: Showing } {
  const plan = s.desks[s.probe], lost = s.probe === 'cut' ? s.lost : NONE;
  if (desk?.plan !== plan || desk.lost !== lost) {
    const clip = desk?.plan === plan ? desk.clip : packClip(plan, 0);
    desk = { plan, lost, clip, showing: showClip(clip, lost) };
  }
  return desk;
}
/** Pictures that are lost or shown wrongly. */
export const spoiled = (s: VideoState): readonly number[] => deskOf(s).showing.wrong.flatMap((w, i) => (w > 0 || (s.probe === 'cut' && s.lost.includes(i)) ? [i] : []));

let made: { plan: Plan; slack: number; job: Delivery } | null = null;
export function jobOf(s: VideoState): Delivery {
  if (made?.plan !== s.plan || made.slack !== s.slack) made = { plan: s.plan, slack: s.slack, job: deliver(s.plan, s.slack) };
  return made.job;
}

/** Bytes of the asked picture as a complete picture and as a difference from its neighbour. */
let asked: { whole: number; less: number } | null = null;
export const askedSizes = () => (asked ??= { whole: packClip(allI(SHORT), 0).sizes[ASKED], less: packClip(allI(SHORT).map((k, i) => (i === ASKED ? 'P' : k)), 0).sizes[ASKED] });
/** The picture that must be unpacked next, before the second one can be shown. */
export const nextDecoded = () => needed(SLIDE, 1)[1];
/** The first picture that goes wrong when the asked one is cut out of the slide's pattern. */
let first = -1;
export const firstSpoiled = () => (first < 0 ? (first = showClip(packClip(SLIDE, 0), [ASKED]).wrong.findIndex((w) => w > 0)) : first);

/* ---------------- reducer ---------------- */

const whole = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(n)));
function put(plan: Plan, at: number, tool: Kind | 'BBP'): Plan {
  const next = [...plan];
  [...tool].forEach((k, i) => {
    if (at + i < next.length && allowed(at + i, next.length, k as Kind)) next[at + i] = k as Kind;
  });
  return next.every((k, i) => k === plan[i]) ? plan : next;
}
/** Notes what was achieved at the light table. */
function settle(s: VideoState): VideoState {
  if (s.act !== 'inspect' || s.run !== null || !s.told[s.probe] || s.shown[s.probe]) return s;
  // putting the asked picture back, or cutting a harmless one instead, is no repair
  const done = s.probe === 'kinds' ? s.desks.kinds.includes('B') : s.probe === 'order' || (s.lost.includes(ASKED) && spoiled(s).length <= MOST_SPOILED);
  return done ? { ...s, shown: { ...s.shown, [s.probe]: true } } : s;
}
const replan = (s: VideoState, plan: Plan): VideoState => (s.act === 'inspect' ? settle({ ...s, run: null, desks: { ...s.desks, [s.probe]: plan } }) : { ...s, run: null, plan });
const start = (s: VideoState): VideoState => ({ ...s, run: s.runs + 1, runs: s.runs + 1, at: 0 });

export function reduce(s: VideoState, a: VideoAction): VideoState {
  const last = lengthOf(s) - 1, play = s.act === 'play', free = s.act === 'build' || (s.act === 'inspect' && s.told[s.probe]);
  switch (a.type) {
    case 'pull': {
      const out = whole(a.to, 1, FRAMES);
      return !play || out === s.out ? s : { ...s, out, run: null, at: Math.min(s.at, out - 1), view: out < 2 ? 'picture' : s.view };
    }
    case 'look': {
      const at = whole(a.at, play && s.view === 'less' ? 1 : 0, last);
      const compared = !play || s.view === 'picture' || s.compared.includes(at) ? s.compared : [...s.compared, at];
      return at === s.at && s.run === null && compared === s.compared ? s : { ...s, at, run: null, compared };
    }
    case 'view':
      return a.view === s.view || (play && s.out < 2) ? s : reduce({ ...s, view: a.view }, { type: 'look', at: s.at });
    case 'claim':
      // only what lies on the table can be pointed at: a picture over the one before it
      return !play || s.view !== 'less' || s.run !== null || s.at < 1 || s.claim === s.at ? s : { ...s, claim: s.at };
    case 'run':
      return last < 1 ? s : start(play ? { ...s, view: 'picture' } : s);
    case 'ran': {
      if (s.run === null) return s;
      // after a loss the film stops where the trouble begins
      const at = s.act === 'inspect' && s.probe === 'cut' && s.lost.length ? (spoiled(s)[0] ?? last) : last;
      return settle({ ...s, run: null, at, watched: s.watched || (play && s.out === FRAMES) });
    }
    case 'halt':
      return s.run === null ? s : { ...s, run: null };

    case 'probe':
      return s.probe === a.probe ? s : { ...s, probe: a.probe, tool: null, run: null, at: 0, view: 'picture' };
    case 'tool':
      return s.tool === a.tool ? s : { ...s, tool: a.tool };
    case 'guess':
      return s.told[s.probe] ? s : { ...s, guess: { ...s.guess, [s.probe]: a.value } };
    case 'reveal': {
      if (s.told[s.probe] || s.guess[s.probe] === null) return s;
      const next = { ...s, told: { ...s.told, [s.probe]: true } };
      if (s.probe === 'kinds') return { ...next, at: ASKED, view: 'less', desks: { ...s.desks, kinds: put(s.desks.kinds, ASKED, 'P') } };
      return start({ ...next, view: 'picture', lost: s.probe === 'cut' ? [ASKED] : s.lost });
    }
    case 'clip': {
      if (!free) return s;
      const plan = put(planNow(s), a.at, a.tool), at = whole(a.at + a.tool.length - 1, 0, last);
      return plan === planNow(s) ? { ...s, at, run: null } : { ...replan(s, plan), at };
    }
    case 'fill':
      return free ? replan(s, planNow(s).map((k, i, all) => (i >= a.from && allowed(i, all.length, a.tool) ? a.tool : k))) : s;
    case 'snip': {
      if (!free || s.act !== 'inspect' || s.probe !== 'cut') return s;
      const at = whole(a.at, 0, last);
      return settle({ ...s, at, run: null, lost: s.lost.includes(at) ? s.lost.filter((i) => i !== at) : [...s.lost, at].sort((x, y) => x - y) });
    }
    case 'slack':
      return s.slack === a.value ? s : { ...s, slack: a.value, run: null };
  }
}

/* ---------------- verdicts ---------------- */

export const thousands = (n: number) => Math.round(n).toLocaleString('en-US');
/** Whole percent; next to 100 one digit more, so that almost all is not called all. */
export const percent = (part: number, all: number) => {
  const p = (part / all) * 100;
  return `${p > 99 && p < 100 ? p.toFixed(1) : Math.round(p)}%`;
};

/** The largest change between two neighbours of the same shot. */
export const mostElsewhere = () => Math.max(...Array.from({ length: FRAMES }, (_, i) => (i === CUT ? 0 : changed(i))));
/** What the answer of the first act is worth, and what is still to be done after it. */
export function claimNote(s: VideoState): { readonly right: boolean; readonly text: string } | null {
  if (s.claim === null || (s.claim !== CUT && s.claim !== s.at)) return null;
  if (s.claim !== CUT) return { right: false, text: `这一张只变了 ${percent(changed(s.claim), PIXELS)}，再找找` };
  return { right: true, text: s.out < FRAMES ? '找到了。再把 25 张全拉出来放一遍' : s.watched ? '找到了，这里换了镜头' : '找到了。再从头放映一遍' };
}
function playVerdict(s: VideoState): GradeResult | null {
  if (s.run !== null || s.out < FRAMES || !s.watched || s.claim !== CUT) return null;
  return {
    passed: true,
    summary: `一秒的片子拉开了，也认出了换镜头的第 ${CUT + 1} 张`,
    checks: [],
    metrics: [
      { label: '一秒 25 张', value: `${thousands(rawBytes(FRAMES))} 字节` },
      { label: '别处相邻两张', value: `最多变 ${percent(mostElsewhere(), PIXELS)}` },
      { label: '换镜头处', value: `变了 ${percent(changed(CUT), PIXELS)}` },
      { label: '全高清彩色的一秒', value: `${thousands(FULL_HD_SECOND)} 字节` },
    ],
  };
}
function inspectVerdict(s: VideoState): GradeResult | null {
  if (s.run !== null || PROBES.some((p) => !s.shown[p])) return null;
  const { whole: full, less } = askedSizes();
  return {
    passed: true,
    summary: '三种帧都拆开看过了',
    checks: [],
    metrics: [
      { label: `第 ${ASKED + 1} 张存整张`, value: `${thousands(full)} 字节` },
      { label: '只存变化', value: `${thousands(less)} 字节` },
      { label: `剪掉第 ${ASKED + 1} 张，先坏的是`, value: `第 ${firstSpoiled() + 1} 张` },
    ],
  };
}

/** What each of the three checks says about a delivery. */
export function findings(d: Delivery) {
  const text = {
    size: { label: `不超过 ${thousands(byteLimit())} 字节`, detail: `实际 ${thousands(d.bytes)} 字节` },
    wait: { label: `拖到哪一张，最多解 ${MOST_WAIT} 张就能看到`, detail: `最多要解 ${d.wait} 张` },
    off: { label: `每个像素最多差 ${MOST_OFF} 级`, detail: d.off ? `最多差 ${d.off} 级` : '一级不差' },
  } as const;
  return judge(d).map((c) => ({ ...c, ...text[c.id] }));
}
function why(s: VideoState, d: Delivery): string {
  const failed = judge(d).find((c) => !c.passed)?.id, { plan } = s;
  if (failed === 'off') return `第 ${d.offAt + 1} 张有像素差了 ${d.off} 级，说好最多 ${MOST_OFF} 级。把旋钮拧回来一点`;
  if (failed === 'wait') return `拖到最久的那一张，要解 ${d.wait} 张才能看到。中间缺一张可以从头解的 I`;
  const cut = d.clip.sizes[CUT];
  if (plan[CUT] === 'P' && cut > d.clip.sizes[0]) return `太大了。第 ${CUT + 1} 张换了镜头，和前一张几乎没有一处像，存差别反而要 ${thousands(cut)} 字节`;
  if (plan.filter((k) => k === 'I').length > 5) return `太大了：${thousands(d.bytes)} 字节。整张存的 I 太多，相邻的画面几乎一样，不必每张都存`;
  if (s.slack < MOST_OFF) return `太大了：${thousands(d.bytes)} 字节。每个像素还可以差得再多一点，最多 ${MOST_OFF} 级`;
  return `太大了：${thousands(d.bytes)} 字节，片盒只装 ${thousands(byteLimit())}。看看哪几张的纸带最长`;
}
export async function gradeBuild(s: VideoState): Promise<GradeResult> {
  const d = deliver(s.plan, s.slack), checks = findings(d), passed = checks.every((c) => c.passed);
  return {
    passed,
    summary: passed ? `装得下，拖到哪里都不用久等，每个像素最多只差 ${MOST_OFF} 级，几乎看不出` : why(s, d),
    checks: checks.map(({ label, passed: ok, detail }) => ({ label, passed: ok, detail })),
    metrics: [
      { label: '大小', value: `${thousands(d.bytes)} 字节` },
      { label: '是原来的', value: percent(d.bytes, rawBytes(FRAMES)) },
      { label: '最多要解', value: `${d.wait} 张` },
    ],
  };
}
export const verdict = (s: VideoState, act: string) => (act === 'play' ? playVerdict(s) : act === 'inspect' ? inspectVerdict(s) : gradeBuild(s));

/* ---------------- drafts ---------------- */

export const serialize = (s: VideoState) => ({
  v: 1,
  out: s.out,
  watched: s.watched,
  compared: s.compared,
  claim: s.claim,
  desks: Object.fromEntries(PROBES.map((p) => [p, s.desks[p].join('')])),
  lost: s.lost,
  guess: s.guess,
  told: s.told,
  shown: s.shown,
  plan: s.plan.join(''),
  slack: s.slack,
});

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const placesIn = (x: unknown, length: number): number[] => (Array.isArray(x) ? [...new Set(x)].filter((n): n is number => Number.isInteger(n) && n >= 0 && n < length).sort((a, b) => a - b) : []);
function planFrom(x: unknown, otherwise: Plan): Plan {
  if (typeof x !== 'string' || x.length !== otherwise.length) return otherwise;
  const plan = planOf(x);
  return plan.every((k, i) => KINDS.includes(k) && allowed(i, plan.length, k)) ? plan : otherwise;
}

/** Reads what it can and starts afresh with the rest. */
export function restore(draft?: unknown): VideoState {
  if (!isObject(draft) || draft.v !== 1) return fresh;
  const part = (k: string) => (isObject(draft[k]) ? (draft[k] as Record<string, unknown>) : {});
  const d = part('desks'), g = part('guess'), t = part('told'), k = part('shown');
  const flags = (x: Record<string, unknown>) => ({ kinds: x.kinds === true, order: x.order === true, cut: x.cut === true });
  const place = (x: unknown) => placesIn([x], SHORT)[0] ?? null;
  const told = flags(t), shown = flags(k), compared = placesIn(draft.compared, FRAMES).filter((i) => i > 0);
  // before there was a button for the answer, looking at the cut among others was one
  const claim = draft.claim === undefined ? (compared.length >= 3 && compared.includes(CUT) ? CUT : null) : (placesIn([draft.claim], FRAMES).find((i) => i > 0) ?? null);
  return {
    ...fresh,
    out: Number.isInteger(draft.out) ? whole(draft.out as number, 1, FRAMES) : 1,
    watched: draft.watched === true,
    compared,
    claim,
    desks: { kinds: planFrom(d.kinds, fresh.desks.kinds), order: planFrom(d.order, SLIDE), cut: planFrom(d.cut, SLIDE) },
    lost: placesIn(draft.lost, SHORT),
    guess: { kinds: SHARES.find((v) => v === g.kinds) ?? null, order: place(g.order), cut: place(g.cut) },
    told,
    // nothing is finished before its answer is out
    shown: { kinds: shown.kinds && told.kinds, order: shown.order && told.order, cut: shown.cut && told.cut },
    plan: planFrom(draft.plan, fresh.plan),
    slack: SLACKS.find((v) => v === draft.slack) ?? 0,
  };
}

/** Walking to another place stops the film and empties the hand, not the work. */
export const enter = (s: VideoState, act: string): VideoState => ({ ...s, act, run: null, tool: null, at: 0, view: 'picture' });
