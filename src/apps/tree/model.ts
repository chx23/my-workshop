import type { GradeResult } from '../../platform/contracts.ts';
import { Grid, isGame, legal, outcome, rodName, sideOf, TALL, type Moves, type Side } from './engine/board.ts';
import { sharesOf } from './engine/nets.ts';
import { FOUR, NARROW, PUZZLES, SAME_AT, type Attempt, type Job } from './engine/exam.ts';
import { BUDGET, DEPTHS, JUDGES, METHOD_IDS, WIDTHS, type MethodId, type Setup } from './engine/methods.ts';
import { AT_LEAST, AT_MOST, isWin, movesToEnd, SEEN, UNIT, type Judge, type Thought, type Tree } from './engine/search.ts';
import { answerTo, ask } from './mind.ts';
import stored from './engine/exam.json' with { type: 'json' };

export const PROBES = ['same', 'force', 'narrow'] as const;
export type Probe = (typeof PROBES)[number];
export const PROBE_NAME: Readonly<Record<Probe, string>> = { same: '剪掉没用的', force: '同样的力气', narrow: '剪得太狠' };
/** Moves the machine looks ahead in the first act. */
export const LOOKS = [1, 2, 3, 4, 5, 6] as const;
/** Share of the positions that α-β still looks at, in percent. */
export const LEFT_CHOICES = [90, 70, 50, 30, 15] as const;
export const KEEPS = [1, 2, 3, 4, 6, 8, 12, 16] as const;
/** A game that is half played, with the player to move. For whoever has only a few minutes. */
export const HALF: Moves = stored.half;
/** How many beads stood on the rack before this game was taken up: nobody here thought about those. */
export const given = (moves: Moves): number => (moves.length >= HALF.length && HALF.every((r, i) => moves[i] === r) ? HALF.length : 0);

/**
 * `yours`: the player's turn; `thinking`: the worker is busy; `growing`: the tree spreads over the
 * dome, then the bead falls; `over`: the game has ended.
 */
export type Stage = 'yours' | 'thinking' | 'growing' | 'over';
export interface TreeState {
  readonly moves: Moves;
  /** Which side the player has: 0 moves first. */
  readonly mine: Side;
  readonly look: number;
  readonly stage: Stage;
  /** The last search of this game and the position it started from. */
  readonly seen: { readonly from: Moves; readonly look: number } | null;
  /** The position in the tree the player is looking at. */
  readonly picked: number | null;
  readonly peeked: boolean;
  readonly ended: boolean;
  /** Looking up at the dome. */
  readonly up: boolean;

  readonly probe: Probe;
  /** null: not guessed yet. Nothing is revealed before that. */
  readonly guess: { readonly left: number | null; readonly deepest: MethodId | null };
  readonly shown: { readonly same: boolean; readonly force: boolean; readonly narrow: boolean };
  readonly sameAt: number;
  /** The comparison has been computed and stands on the dome. */
  readonly sameOpen: boolean;
  readonly forceOpen: boolean;
  readonly best: MethodId;
  readonly keep: number;
  /** `strike`: the machine overlooked the threat and the player may finish the line. */
  readonly duel: 'set' | 'thinking' | 'growing' | 'strike' | 'lost' | 'held';
  readonly miss: number | null;
  readonly broke: boolean;

  readonly setup: Setup;
  readonly trial: Setup | null;
  readonly focus: number;

  /** What the worker is asked for right now. */
  readonly job: Job | null;
}

export type TreeAction =
  | { type: 'drop'; rod: number }
  | { type: 'look'; value: number }
  | { type: 'undo' }
  | { type: 'start'; how: 'me' | 'machine' | 'half' }
  | { type: 'pick'; id: number | null }
  | { type: 'up'; value: boolean }
  /** The answer to `job` is there. */
  | { type: 'settle' }
  /** The tree has grown: the bead falls. */
  | { type: 'land' }
  | { type: 'probe'; probe: Probe }
  | { type: 'guessLeft'; value: number | null }
  | { type: 'guessDeepest'; id: MethodId }
  | { type: 'reveal' }
  | { type: 'sameAt'; value: number }
  | { type: 'best'; id: MethodId }
  | { type: 'keep'; value: number }
  | { type: 'duel' }
  | { type: 'strike'; rod: number }
  | { type: 'set'; patch: Partial<Setup> }
  | { type: 'trial' }
  | { type: 'focus'; index: number };

const fresh: TreeState = {
  moves: [],
  mine: 0,
  look: 3,
  stage: 'yours',
  seen: null,
  picked: null,
  peeked: false,
  ended: false,
  up: false,
  probe: 'same',
  guess: { left: null, deepest: null },
  shown: { same: false, force: false, narrow: false },
  sameAt: 0,
  sameOpen: false,
  forceOpen: false,
  best: 'policy',
  keep: 3,
  duel: 'set',
  miss: null,
  broke: false,
  // everything looked at, nothing judged: honest, and hopelessly slow
  setup: { depth: 4, cut: false, judge: 'none', width: 16 },
  trial: null,
  focus: 0,
  job: null,
};

/* ---------------- what is on show ---------------- */

/** The machine's last search in this game, with its tree. */
export const thoughtOf = (s: TreeState): Thought | null => (s.seen && s.stage !== 'thinking' ? answerTo({ kind: 'reply', moves: s.seen.from, look: s.seen.look }).answer : null);
export const thoughtMs = (s: TreeState): string => {
  const ms = s.seen ? answerTo({ kind: 'reply', moves: s.seen.from, look: s.seen.look }).ms : 0;
  return ms < 1 ? '不到 1' : String(Math.round(ms));
};
export const sameOf = (s: TreeState) => (s.sameOpen ? answerTo({ kind: 'same', at: s.sameAt }).answer : null);
export const forceOf = (s: TreeState) => (s.forceOpen ? answerTo({ kind: 'force' }).answer : null);
export const duelOf = (s: TreeState) => (s.duel === 'set' || s.duel === 'thinking' ? null : answerTo({ kind: 'narrow', keep: s.keep }).answer);
export const trialOf = (s: TreeState): readonly Attempt[] | null => (s.trial && s.job?.kind !== 'trial' ? answerTo({ kind: 'trial', setup: s.trial }).answer : null);

/** The rods that lead from the root of a tree to one of its positions. */
export function waysTo(tree: Tree, id: number): number[] {
  const out: number[] = [];
  for (let i = id; i > 0; i = tree.parent[i]) out.push(tree.rod[i]);
  return out.reverse();
}
/** What the machine thought of one move after another: the positions right after the root, best first. */
export function choices(tree: Tree, at = 0): number[] {
  const out: number[] = [], sign = tree.ply[at] % 2 ? -1 : 1;
  for (let i = at + 1; i < tree.parent.length; i += 1) if (tree.parent[i] === at && tree.state[i] === SEEN) out.push(i);
  return out.sort((a, b) => sign * (tree.score[b] - tree.score[a]) || a - b);
}
/** What stands on the rack, real beads and imagined ones. */
export function boardOf(s: TreeState, act: string): { readonly moves: Moves; readonly ghost: Moves } {
  const none: Moves = [];
  if (act === 'play') {
    const t = s.picked !== null ? thoughtOf(s) : null;
    if (!t?.tree || !s.seen) return { moves: s.moves, ghost: none };
    const way = waysTo(t.tree, s.picked!);
    // the machine's real answer stays on the rack if the imagined position starts with it
    const real = s.stage !== 'growing' && way[0] === s.moves[s.seen.from.length] && s.moves.length === s.seen.from.length + 1;
    return real ? { moves: s.moves, ghost: way.slice(1) } : { moves: s.seen.from, ghost: way };
  }
  if (act === 'build') {
    const p = PUZZLES[s.focus], a = trialOf(s)?.[s.focus];
    return { moves: p.moves, ghost: a ? a.thought.line.slice(0, Math.max(1, p.within)) : none };
  }
  if (s.probe === 'same') return { moves: SAME_AT[s.sameAt], ghost: sameOf(s)?.cut.line ?? none };
  if (s.probe === 'force') return { moves: FOUR.moves, ghost: forceOf(s)?.[s.best].line ?? none };
  const t = duelOf(s);
  const played = s.duel === 'strike' || s.duel === 'held' || s.duel === 'lost' ? [...NARROW.moves, t!.rod] : NARROW.moves;
  return { moves: s.duel === 'lost' ? [...played, NARROW.block] : played, ghost: none };
}
export interface Odds {
  /** Share of the policy network for this rod, 0…1. */
  readonly share: number;
  /** Among the moves that are looked at. */
  readonly kept: boolean;
}
/** What the policy network thinks of every rod, and which of them are looked at. */
export function oddsAt(moves: Moves, keep: number): readonly Odds[] {
  const g = new Grid(moves), shares = sharesOf(g);
  const first = shares.map((_, r) => r).filter((r) => g.tall[r] < TALL).sort((a, b) => shares[b] - shares[a]);
  return shares.map((share, r) => ({ share, kept: first.indexOf(r) >= 0 && first.indexOf(r) < keep }));
}
/** The player may put a bead on the rack. */
export const canDrop = (s: TreeState, act: string) => (act === 'play' ? s.stage === 'yours' : act === 'inspect' && s.probe === 'narrow' && s.duel === 'strike');

/* ---------------- words for scores ---------------- */

export const thousands = (n: number) => Math.round(n).toLocaleString('en-US');
/** After a cut only one side of the truth is known. */
export const boundText = (tree: Tree, id: number) => (tree.bound[id] === AT_LEAST ? '至少 ' : tree.bound[id] === AT_MOST ? '至多 ' : '');
/**
 * A score as the machine means it: positive is good for the machine. A win is counted from the
 * position the search started at; `gone` moves of that have been walked already.
 */
export function scoreText(score: number, gone = 0): string {
  if (isWin(score)) {
    const who = score > 0 ? '机器' : '你', left = movesToEnd(score) - gone;
    return left <= 0 ? `${who}已经赢了` : gone ? `再走 ${left} 步${who}就赢` : `${left} 步内${who}赢`;
  }
  const v = Math.round(score / (UNIT / 100)) / 100;
  return `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(2)}`;
}
/** The same as half a sentence. */
export const scoreSays = (score: number) => (isWin(score) ? scoreText(score) : `分数 ${scoreText(score)}`);
/** The truth may lie on the far side of a score that is only a bound: then not even its sign is certain. */
export const unsure = (tree: Tree, id: number) => (tree.bound[id] === AT_LEAST ? tree.score[id] < 0 : tree.bound[id] === AT_MOST && tree.score[id] > 0);
/** What the machine knows about one position of its tree. */
export function knows(tree: Tree, id: number): string {
  const score = tree.score[id];
  if (isWin(score)) return unsure(tree, id) ? '没看完，胜负说不准' : scoreText(score, tree.ply[id]);
  return `分数${boundText(tree, id) || ' '}${scoreText(score)}`;
}
export const JUDGE_NAME: Readonly<Record<Judge, string>> = { none: '不打分', dice: '没训练过的网络', net: '价值网络' };
export const widthText = (n: number) => (n < 16 ? `${n} 种走法` : '全部');
/** Whether the move holds the position of the comparison. Proven, not guessed. */
export const rightIn = (rod: number) => (FOUR.safe as readonly number[]).includes(rod);
export const wayText = (rods: readonly number[]) => rods.map(rodName).join(' ');

/* ---------------- reducer ---------------- */

/**
 * Asks once more for what the machine thought before its last move, so that a game that was left or
 * taken back has its tree again. Nobody moves for it.
 */
function recall(s: TreeState): TreeState {
  const last = s.moves.length - 1, at = (last & 1) === s.mine ? last - 1 : last;
  return at < given(s.moves) ? { ...s, seen: null } : { ...s, seen: null, job: { kind: 'reply', moves: s.moves.slice(0, at), look: s.seen?.look ?? s.look } };
}
/** Whose turn it is decides what happens next. */
function turn(s: TreeState): TreeState {
  const over = outcome(s.moves).over;
  if (over || sideOf(s.moves) === s.mine) {
    const next: TreeState = { ...s, stage: over ? 'over' : 'yours', job: null, ended: s.ended || over };
    return s.seen ? next : recall(next);
  }
  return { ...s, stage: 'thinking', seen: { from: s.moves, look: s.look }, job: { kind: 'reply', moves: s.moves, look: s.look } };
}
const begin = (s: TreeState, moves: Moves, mine: Side): TreeState => turn({ ...s, moves, mine, seen: null, picked: null, up: false });

function settle(s: TreeState): TreeState {
  switch (s.job?.kind) {
    case 'reply': {
      if (s.stage === 'thinking') return { ...s, job: null, stage: 'growing', picked: null };
      // thought over again: how far it looks may have been changed since, and then this was not its thought
      const { moves, look } = s.job;
      return { ...s, job: null, seen: answerTo(s.job).answer.rod === s.moves[moves.length] ? { from: moves, look } : null };
    }
    case 'same':
      return { ...s, job: null, sameOpen: true, shown: { ...s.shown, same: true } };
    case 'force':
      return { ...s, job: null, forceOpen: true, shown: { ...s.shown, force: true } };
    case 'narrow':
      return { ...s, job: null, duel: 'growing' };
    default:
      return s.job ? { ...s, job: null } : s;
  }
}
function land(s: TreeState): TreeState {
  if (s.stage === 'growing') return turn({ ...s, moves: [...s.moves, thoughtOf(s)!.rod] });
  if (s.duel !== 'growing') return s;
  const held = duelOf(s)!.rod === NARROW.block;
  return { ...s, duel: held ? 'held' : 'strike', shown: { ...s.shown, narrow: s.shown.narrow || (held && s.broke) } };
}
/** Back to the player's last turn. */
function undo(s: TreeState): TreeState {
  let moves = s.moves.slice(0, -1);
  if (sideOf(moves) !== s.mine) moves = moves.slice(0, -1);
  return s.moves.length < 2 ? s : begin(s, moves, s.mine);
}

export function reduce(s: TreeState, a: TreeAction): TreeState {
  const busy = s.job !== null || s.stage === 'growing' || s.duel === 'growing';
  switch (a.type) {
    case 'drop':
      return s.stage === 'yours' && legal(s.moves, a.rod) ? turn({ ...s, moves: [...s.moves, a.rod], picked: null, up: false }) : s;
    case 'look':
      return { ...s, look: a.value };
    case 'undo':
      return busy ? s : undo(s);
    case 'start':
      return busy ? s : a.how === 'half' ? begin(s, HALF, sideOf(HALF)) : begin(s, [], a.how === 'me' ? 0 : 1);
    case 'pick': {
      if (a.id === null) return { ...s, picked: null };
      const tree = busy ? null : thoughtOf(s)?.tree;
      return tree && a.id > 0 && a.id < tree.parent.length && tree.state[a.id] === SEEN ? { ...s, picked: a.id, peeked: true } : s;
    }
    case 'up':
      return { ...s, up: a.value };
    case 'settle':
      return settle(s);
    case 'land':
      return land(s);

    case 'probe':
      return s.probe === a.probe || busy ? s : { ...s, probe: a.probe, duel: 'set', miss: null };
    case 'guessLeft':
      return s.shown.same ? s : { ...s, guess: { ...s.guess, left: a.value } };
    case 'guessDeepest':
      return s.shown.force ? s : { ...s, guess: { ...s.guess, deepest: a.id } };
    case 'reveal':
      if (busy) return s;
      if (s.probe === 'same') return s.shown.same || s.guess.left !== null ? { ...s, sameOpen: false, job: { kind: 'same', at: s.sameAt } } : s;
      return s.probe === 'force' && s.guess.deepest ? { ...s, forceOpen: false, job: { kind: 'force' } } : s;
    case 'sameAt':
      return busy || !s.sameOpen || a.value === s.sameAt ? s : { ...s, sameAt: a.value, sameOpen: false, job: { kind: 'same', at: a.value } };
    case 'best':
      return { ...s, best: a.id };
    case 'keep':
      return busy || a.value === s.keep ? s : { ...s, keep: a.value, duel: 'set', miss: null };
    case 'duel':
      return busy ? s : { ...s, duel: 'thinking', miss: null, job: { kind: 'narrow', keep: s.keep } };
    case 'strike':
      if (s.duel !== 'strike') return s;
      return a.rod === NARROW.block ? { ...s, duel: 'lost', broke: true, miss: null } : { ...s, miss: a.rod };

    case 'set':
      return busy ? s : { ...s, setup: { ...s.setup, ...a.patch }, trial: null };
    case 'trial':
      return busy ? s : { ...s, trial: s.setup, job: { kind: 'trial', setup: s.setup } };
    case 'focus':
      return { ...s, focus: a.index };
  }
}

/* ---------------- verdicts ---------------- */

function playVerdict(s: TreeState): GradeResult | null {
  if (s.job || s.stage === 'growing' || !s.ended || !s.peeked) return null;
  const { over, winner } = outcome(s.moves), t = thoughtOf(s);
  return {
    passed: true,
    summary: '下完了一盘，也看过了它想的是什么',
    checks: [],
    metrics: [
      ...(over ? [{ label: '这一盘', value: winner === null ? '和棋' : winner === s.mine ? '你赢了' : '机器赢了' }] : []),
      ...(t ? [{ label: '它最后一次看了', value: `${thousands(t.nodes)} 个局面` }] : []),
    ],
  };
}
function inspectVerdict(s: TreeState): GradeResult | null {
  if (s.job || s.duel === 'growing' || !s.shown.same || !s.shown.force || !s.shown.narrow) return null;
  return { passed: true, summary: '三种剪法都亲手试过了', checks: [], metrics: [{ label: '防住了，每步留', value: s.keep < 16 ? `${s.keep} 种走法` : '全部走法' }] };
}

/** What a list of answers to the eight puzzles amounts to. */
export function findings(attempts: readonly Attempt[]) {
  const of = (kind: 'win' | 'hold') => attempts.filter((_, i) => PUZZLES[i].kind === kind);
  const most = attempts.reduce((n, a) => Math.max(n, a.thought.nodes), 0);
  const late = attempts.filter((a) => a.thought.short).length;
  // a move found before the budget ran out does not count: it was not thought through
  const right = (kind: 'win' | 'hold') => of(kind).filter((a) => a.right).length;
  return [
    { id: 'win', label: '找到必胜的一步', passed: right('win') === of('win').length, detail: `${of('win').length} 题里走对 ${right('win')} 题` },
    { id: 'hold', label: '守住走错就输的局面', passed: right('hold') === of('hold').length, detail: `${of('hold').length} 题里走对 ${right('hold')} 题` },
    { id: 'nodes', label: '没有超出预算', passed: late === 0, detail: late ? `${late} 题没看完就用光了` : `单题最多 ${thousands(most)} 个` },
  ] as const;
}
function why(s: Setup, attempts: readonly Attempt[]): string {
  const [win, hold, nodes] = findings(attempts);
  if (!nodes.passed) return s.cut ? `想看 ${s.depth} 步，可是局面太多，看不完。看浅一点，或者每步少留几种走法` : `不剪枝，看 ${s.depth} 步就太多了。先把剪枝的闸拉上`;
  const missed = [win.passed ? '' : '必胜的一步', hold.passed ? '' : '守得住的一步'].filter(Boolean).join('和');
  if (s.judge === 'none') return `看不到底的局面，它一律当成平手，所以漏掉了${missed}。给它一个会打分的网络`;
  if (s.judge === 'dice') return `没训练过的网络是在乱打分，所以漏掉了${missed}。换成价值网络`;
  // looking further does not help where the right move is never looked at
  const out = attempts.findIndex((a, i) => !a.right && !PUZZLES[i].answers.some((r) => oddsAt(PUZZLES[i].moves, s.width)[r].kept));
  if (s.width < 16 && out >= 0) return `每步只留 ${s.width} 种走法，第 ${out + 1} 题该走的 ${PUZZLES[out].answers.map(rodName).join(' 或 ')} 被剪在外面了。多留几种`;
  if (s.depth < DEPTHS[DEPTHS.length - 1]) return `漏掉了${missed}。再看深一步试试`;
  return `看了 ${s.depth} 步还是漏掉了${missed}。每步多留几种走法试试`;
}
export async function gradeBuild(s: TreeState): Promise<GradeResult> {
  // looked at again from scratch: a verdict never rests on what is on the screen
  const job = { kind: 'grade', setup: s.setup } as const;
  // without a worker the puzzles are solved on the spot
  const attempts = await ask(job, true).answer.catch(() => answerTo(job).answer);
  const checks = findings(attempts), passed = checks.every((c) => c.passed);
  return {
    passed,
    summary: passed ? '八道题都走对了，而且没有超出预算' : why(s.setup, attempts),
    checks: checks.map(({ label, passed: ok, detail }) => ({ label, passed: ok, detail })),
    metrics: [{ label: '八题一共看了', value: `${thousands(attempts.reduce((n, a) => n + a.thought.nodes, 0))} 个局面` }],
  };
}
export const verdict = (s: TreeState, act: string) => (act === 'play' ? playVerdict(s) : act === 'inspect' ? inspectVerdict(s) : gradeBuild(s));

/* ---------------- drafts ---------------- */

export const serialize = (s: TreeState) => ({
  v: 1,
  moves: s.moves,
  mine: s.mine,
  look: s.look,
  peeked: s.peeked,
  ended: s.ended,
  guess: s.guess,
  shown: s.shown,
  sameAt: s.sameAt,
  keep: s.keep,
  broke: s.broke,
  setup: s.setup,
});
const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const oneOf = <T,>(list: readonly T[], x: unknown, otherwise: T): T => list.find((v) => v === x) ?? otherwise;

/** Reads what it can and starts afresh with the rest. */
export function restore(draft?: unknown): TreeState {
  if (!isObject(draft) || draft.v !== 1) return fresh;
  const part = (k: string) => (isObject(draft[k]) ? (draft[k] as Record<string, unknown>) : {});
  const g = part('guess'), k = part('shown'), c = part('setup');
  return {
    ...fresh,
    moves: isGame(draft.moves) ? draft.moves : [],
    mine: draft.mine === 1 ? 1 : 0,
    look: oneOf<number>(LOOKS, draft.look, 3),
    peeked: draft.peeked === true,
    ended: draft.ended === true,
    guess: { left: oneOf<number | null>(LEFT_CHOICES, g.left, null), deepest: oneOf<MethodId | null>(METHOD_IDS, g.deepest, null) },
    shown: { same: k.same === true, force: k.force === true, narrow: k.narrow === true },
    sameAt: oneOf([...SAME_AT.keys()], draft.sameAt, 0),
    keep: oneOf<number>(KEEPS, draft.keep, 3),
    broke: draft.broke === true,
    setup: { depth: oneOf<number>(DEPTHS, c.depth, 4), cut: c.cut === true, judge: oneOf(JUDGES, c.judge, 'none'), width: oneOf<number>(WIDTHS, c.width, 16) },
  };
}

/** Walking to another place puts the exhibits away. The game waits where it was, with the last tree above it. */
export function enter(s: TreeState, act: string): TreeState {
  // a thought whose move has not been made yet is thought again
  const seen = s.seen && s.seen.from.length < s.moves.length ? s.seen : null;
  const calm: TreeState = { ...s, job: null, picked: null, up: false, seen, sameOpen: false, forceOpen: false, duel: 'set', miss: null, trial: null };
  if (act !== 'play') return { ...calm, stage: outcome(s.moves).over ? 'over' : 'yours' };
  const next = turn(calm);
  return next.stage === 'thinking' ? next : recall(next);
}
