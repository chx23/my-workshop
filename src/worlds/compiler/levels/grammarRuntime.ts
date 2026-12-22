import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { VARIABLES, bracketed, crosscheck, plainNumber, treeValue } from './crosscheck.ts';
import { END_MARK, parseSentence, prettySymbol, tokenizeSentence, type Grammar, type ParseOutcome, type ParseTree, type Production } from '../engine/grammar.ts';

/**
 * C07: the player completes the course's expression grammar (Brookshear Ch5, slides p.32)
 * by switching candidate productions on and off. Grading parses every test sentence with the
 * real Earley engine: sentences that should be accepted must have exactly one parse tree,
 * the others must be rejected.
 */

export interface Candidate extends Production {
  /** Always part of the grammar (given by the level). */
  readonly locked?: boolean;
  readonly initiallyOn?: boolean;
}

export const NONTERMINAL_ORDER = ['Statement', 'Expression', 'Term', 'Factor'] as const;

export const CANDIDATES: readonly Candidate[] = [
  { id: 'S1', lhs: 'Statement', rhs: ['Factor', '=', 'Expression'], locked: true },
  { id: 'S2', lhs: 'Statement', rhs: ['Expression'] },
  { id: 'E1', lhs: 'Expression', rhs: ['Term'], initiallyOn: true },
  { id: 'E2', lhs: 'Expression', rhs: ['Term', '+', 'Expression'] },
  { id: 'E3', lhs: 'Expression', rhs: ['Term', '-', 'Expression'] },
  { id: 'E4', lhs: 'Expression', rhs: ['Expression', '+', 'Expression'] },
  { id: 'E5', lhs: 'Expression', rhs: ['Term', '+', 'Term'] },
  { id: 'T1', lhs: 'Term', rhs: ['Factor'], initiallyOn: true },
  { id: 'T2', lhs: 'Term', rhs: ['Factor', '*', 'Term'] },
  { id: 'T3', lhs: 'Term', rhs: ['Factor', '/', 'Term'] },
  { id: 'T4', lhs: 'Term', rhs: ['Term', '*', 'Term'] },
  { id: 'F1', lhs: 'Factor', rhs: ['x'], locked: true },
  { id: 'F2', lhs: 'Factor', rhs: ['y'], locked: true },
  { id: 'F3', lhs: 'Factor', rhs: ['z'], locked: true },
];

const CANDIDATE_BY_ID = new Map(CANDIDATES.map((c) => [c.id, c]));
const LOCKED = CANDIDATES.filter((c) => c.locked).map((c) => c.id);
const INITIAL = CANDIDATES.filter((c) => c.locked || c.initiallyOn).map((c) => c.id);

export interface GrammarCase {
  readonly id: string;
  readonly text: string;
  readonly expect: 'accept' | 'reject';
  readonly hidden?: boolean;
  /** Why this sentence is in the test set (shown on the sentence card). */
  readonly note: string;
}

export const GRAMMAR_CASES: readonly GrammarCase[] = [
  { id: 'g1', text: 'z = x + y', expect: 'accept', note: '课件例题' },
  { id: 'g2', text: 'z = x × y + z', expect: 'accept', note: '乘号和加号' },
  { id: 'g3', text: 'x = y − z ÷ x', expect: 'accept', note: '减号和除号' },
  { id: 'g4', text: 'y = x + y + z', expect: 'accept', note: '连加，只能有一棵树' },
  { id: 'g5', text: 'x + y', expect: 'reject', note: '没有赋值' },
  { id: 'g6', text: 'z = x + × y', expect: 'reject', note: '两个运算符挨着' },
  { id: 'g7', text: 'x + y = z', expect: 'reject', note: '等号左边只能是一个变量' },
  { id: 'h1', text: 'z = x ÷ y − z × x + y', expect: 'accept', hidden: true, note: '隐藏' },
  { id: 'h2', text: 'z = x', expect: 'accept', hidden: true, note: '隐藏' },
  { id: 'h3', text: 'y = x × y × z', expect: 'accept', hidden: true, note: '隐藏' },
  { id: 'h4', text: 'z = x y', expect: 'reject', hidden: true, note: '隐藏' },
  { id: 'h5', text: '= x + y', expect: 'reject', hidden: true, note: '隐藏' },
];

export const PUBLIC_CASES = GRAMMAR_CASES.filter((c) => !c.hidden);

/** `machine`: the sentence also goes to the compiler of C01, and the two trees hang side by side. */
export type GrammarTab = 'diagram' | 'derivation' | 'machine';

export interface GrammarState {
  /** Enabled candidate ids (locked ones always included), in catalogue order. */
  readonly enabled: readonly string[];
  /** Index into PUBLIC_CASES, or -1 for the player's own sentence. */
  readonly caseIndex: number;
  readonly custom: string;
  /** Which parse tree to show when the sentence is ambiguous. */
  readonly treeIndex: number;
  /** Bumped whenever the shown derivation changes; the 3D tree regrows on it. */
  readonly growTick: number;
  readonly tab: GrammarTab;
  /** Two trees stand side by side, two of the player's or one and the compiler's: will they work out to the same number? */
  readonly bet: 'same' | 'differ' | null;
}

export type GrammarAction =
  | { readonly type: 'set'; readonly id: string; readonly on: boolean }
  | { readonly type: 'selectCase'; readonly index: number }
  | { readonly type: 'custom'; readonly text: string }
  | { readonly type: 'showTree'; readonly index: number }
  | { readonly type: 'bet'; readonly on: 'same' | 'differ' }
  | { readonly type: 'tab'; readonly tab: GrammarTab };

function normalise(ids: Iterable<string>): string[] {
  const set = new Set([...ids].filter((id) => CANDIDATE_BY_ID.has(id)));
  LOCKED.forEach((id) => set.add(id));
  return CANDIDATES.filter((c) => set.has(c.id)).map((c) => c.id);
}

export function createGrammarState(draft?: unknown): GrammarState {
  const base: GrammarState = { enabled: INITIAL, caseIndex: 0, custom: '', treeIndex: 0, growTick: 0, tab: 'diagram', bet: null };
  if (!draft || typeof draft !== 'object') return base;
  const d = draft as Record<string, unknown>;
  if (!Array.isArray(d.enabled) || !d.enabled.every((x) => typeof x === 'string')) return base;
  const caseIndex = typeof d.caseIndex === 'number' && Number.isInteger(d.caseIndex) && d.caseIndex >= -1 && d.caseIndex < PUBLIC_CASES.length ? d.caseIndex : 0;
  const custom = typeof d.custom === 'string' ? d.custom.slice(0, 80) : '';
  return { ...base, enabled: normalise(d.enabled as string[]), caseIndex, custom };
}

export function serializeGrammarDraft(state: GrammarState): unknown {
  return { enabled: state.enabled, caseIndex: state.caseIndex, custom: state.custom };
}

export function reduceGrammar(state: GrammarState, action: GrammarAction): GrammarState {
  switch (action.type) {
    case 'set': {
      const c = CANDIDATE_BY_ID.get(action.id);
      if (!c || c.locked || state.enabled.includes(action.id) === action.on) return state;
      const enabled = normalise(action.on ? [...state.enabled, action.id] : state.enabled.filter((id) => id !== action.id));
      return { ...state, enabled, treeIndex: 0, growTick: state.growTick + 1, bet: null };
    }
    case 'selectCase':
      if (action.index < -1 || action.index >= PUBLIC_CASES.length) return state;
      return { ...state, caseIndex: action.index, treeIndex: 0, growTick: state.growTick + 1, bet: null };
    case 'custom':
      return { ...state, custom: action.text.slice(0, 80), caseIndex: -1, treeIndex: 0, growTick: state.growTick + 1, bet: null };
    case 'showTree':
      return action.index === state.treeIndex ? state : { ...state, treeIndex: action.index, growTick: state.growTick + 1 };
    case 'bet':
      return { ...state, bet: action.on };
    case 'tab': {
      // the tree moves aside for the compiler's, so it is cast again
      const moved = (action.tab === 'machine') !== (state.tab === 'machine');
      return { ...state, tab: action.tab, growTick: state.growTick + (moved ? 1 : 0) };
    }
    default:
      return state;
  }
}

export function grammarOf(enabled: readonly string[]): Grammar {
  return { start: 'Statement', productions: CANDIDATES.filter((c) => enabled.includes(c.id)) };
}

export function currentSentence(state: GrammarState): string {
  return state.caseIndex >= 0 ? PUBLIC_CASES[state.caseIndex].text : state.custom;
}

/** What the bench shows at the end of the chapter: a sentence the player's rules can build, theirs if it grows a tree. */
export function finishedGrammar(state: GrammarState): GrammarState {
  if (analyse(state.enabled, currentSentence(state)).accepted) return state;
  const index = PUBLIC_CASES.findIndex((c) => c.expect === 'accept' && c.text.includes('×') && analyse(state.enabled, c.text).accepted);
  return index < 0 ? state : reduceGrammar(state, { type: 'selectCase', index });
}

/** At most two trees. Of several, the second is one with another result if there is such a tree: that is the pair worth comparing. */
export function analyse(enabled: readonly string[], text: string): ParseOutcome {
  const outcome = parseSentence(grammarOf(enabled), tokenizeSentence(text), 8);
  const [first, second] = outcome.trees;
  if (!second) return outcome;
  const value = treeValue(first);
  return { ...outcome, trees: [first, outcome.trees.find((t) => treeValue(t) !== value) ?? second] };
}

/* ---------------- what a tree is worth ---------------- */

export { VARIABLES, plainNumber, treeValue };

/** The tree of the longest beginning that is a whole sentence by itself: how far the rules carry. */
export function partialTree(enabled: readonly string[], outcome: ParseOutcome): ParseTree | null {
  for (let n = outcome.failAt ?? outcome.tokens.length; n > 0; n -= 1) {
    const o = parseSentence(grammarOf(enabled), outcome.tokens.slice(0, n), 1);
    if (o.accepted) return o.trees[0];
  }
  return null;
}

const OPS = ['+', '-', '*', '/'];
/** A short sentence this very grammar reads in two ways with two results, if there is one. */
export function findWitness(enabled: readonly string[]): string | null {
  for (const p of OPS) {
    for (const q of OPS) {
      const text = `y = x ${prettySymbol(p)} y ${prettySymbol(q)} z`;
      const { trees } = analyse(enabled, text);
      if (trees.length > 1 && treeValue(trees[0]) !== treeValue(trees[1])) return text;
    }
  }
  return null;
}

/** A short sentence with one tree under these rules, and another result from the compiler of C01, if there is one. */
export function findGap(enabled: readonly string[]): string | null {
  for (const p of OPS) {
    for (const q of OPS) {
      const text = `y = x ${prettySymbol(p)} y ${prettySymbol(q)} z`;
      const { tokens, trees } = analyse(enabled, text);
      if (trees.length === 1 && crosscheck(trees[0], tokens)?.verdict === 'order') return text;
    }
  }
  return null;
}

/** Turns one word of the sentence to the next of its kind: + − × ÷, or x y z. */
export function turnWord(tokens: readonly string[], at: number): string {
  const wheel = [OPS, ['x', 'y', 'z']].find((w) => w.includes(tokens[at]));
  return tokens.map((t, i) => prettySymbol(i === at && wheel ? wheel[(wheel.indexOf(t) + 1) % wheel.length] : t)).join(' ');
}

export type CaseVerdict = 'one-tree' | 'ambiguous' | 'rejected';

export function verdictOf(outcome: ParseOutcome): CaseVerdict {
  return !outcome.accepted ? 'rejected' : outcome.trees.length > 1 ? 'ambiguous' : 'one-tree';
}

export function casePasses(c: GrammarCase, outcome: ParseOutcome): boolean {
  const v = verdictOf(outcome);
  return c.expect === 'accept' ? v === 'one-tree' : v === 'rejected';
}

/** Plain-language explanation of a parse failure: where it got stuck and what would have fit. */
export function explainFailure(outcome: ParseOutcome): string {
  if (outcome.accepted || outcome.failAt === null) return '';
  const where = outcome.failAt >= outcome.tokens.length ? '句子已经结束' : `在第 ${outcome.failAt + 1} 个单词「${prettySymbol(outcome.tokens[outcome.failAt])}」处`;
  const exp = outcome.expected.map((s) => (s === END_MARK ? '句尾' : prettySymbol(s)));
  return `${where}卡住${exp.length ? `，这里只能接 ${exp.join(' / ')}` : ''}`;
}

export function caseDetail(c: GrammarCase, outcome: ParseOutcome): string {
  const v = verdictOf(outcome);
  if (c.expect === 'accept') {
    if (v === 'one-tree') return '推导成功，恰好一棵语法树';
    if (v === 'ambiguous') return '能推导，但得到了两棵不同的语法树：文法有二义性';
    return `推导不出来：${explainFailure(outcome)}`;
  }
  if (v === 'rejected') return `被正确拒绝（${explainFailure(outcome)}）`;
  return '这句不该被接受，但当前文法推导出了它';
}

export function gradeGrammar(state: GrammarState): GradeResult {
  const results = GRAMMAR_CASES.map((c) => {
    const o = analyse(state.enabled, c.text);
    return { c, ok: casePasses(c, o), detail: caseDetail(c, o) };
  });
  const passed = results.every((r) => r.ok);
  const firstFail = results.findIndex((r) => !r.ok);
  const extra = state.enabled.filter((id) => !CANDIDATE_BY_ID.get(id)?.locked).length;
  return {
    passed,
    summary: passed ? `全部 ${results.length} 个句子判断正确` : `${results.filter((r) => r.ok).length} / ${results.length} 个句子判断正确`,
    checks: results.map((r) => ({ label: `${r.c.expect === 'accept' ? '应接受' : '应拒绝'}：${r.c.hidden ? '隐藏句子' : r.c.text}`, passed: r.ok, detail: r.detail })),
    stars: passed ? 3 : undefined,
    metrics: [{ label: '启用的规则', value: String(extra + LOCKED.length) }],
    focus: firstFail >= 0 ? { kind: 'case', caseId: results[firstFail].c.id, publicIndex: PUBLIC_CASES.findIndex((c) => c.id === results[firstFail].c.id) } : undefined,
  };
}

/* ---------------- demo ---------------- */

const SOLUTION = ['E1', 'E2', 'E3', 'T1', 'T2', 'T3'];

export function grammarDemo(state: GrammarState): TimedAction<GrammarAction>[] {
  const steps: TimedAction<GrammarAction>[] = [];
  if (state.tab !== 'diagram') steps.push({ action: { type: 'tab', tab: 'diagram' }, delayMs: 300, caption: '先回到规则和语法图这一页。' });
  const idx = (id: string) => PUBLIC_CASES.findIndex((c) => c.id === id);
  // Start clean: switch off anything the player added that is not in the course grammar.
  const stray = state.enabled.filter((id) => !CANDIDATE_BY_ID.get(id)?.locked && !SOLUTION.includes(id));
  stray.forEach((id, i) => steps.push({ action: { type: 'set', id, on: false }, delayMs: i === 0 ? 500 : 250, caption: '先关掉多余的规则，从课件给的骨架开始。' }));
  for (const id of ['E1', 'T1']) if (!state.enabled.includes(id)) steps.push({ action: { type: 'set', id, on: true }, delayMs: 400, caption: '保留最基本的两条：Expression ::= Term，Term ::= Factor。' });
  const riddle = 'y = x − y + z';
  const single = analyse([...LOCKED, 'E1', 'E2', 'E3', 'T1'], riddle);
  const check = crosscheck(single.trees[0], single.tokens)!;
  const [mine, theirs] = [check.mine.value, check.compiler.value].map(plainNumber);
  const [first, second] = analyse([...LOCKED, 'E1', 'E2', 'E3', 'E4', 'T1'], riddle).trees.map((t) => plainNumber(treeValue(t)));
  steps.push(
    { action: { type: 'selectCase', index: idx('g1') }, delayMs: 800, caption: '先试课件例题 z = x + y：只有骨架时，推到加号就卡住了。' },
    { action: { type: 'set', id: 'E2', on: true }, delayMs: 3000, caption: '把 Term + Expression 插到「表达式」下面：表达式可以是“一项，加号，再接一个表达式”。叶子正好拼成 z = x + y。' },
    { action: { type: 'set', id: 'E3', on: true }, delayMs: 2800, caption: '减号同理：Expression ::= Term − Expression。' },
    { action: { type: 'set', id: 'E4', on: true }, delayMs: 2400, caption: '再多插一块 Expression + Expression，看会弄坏什么。' },
    { action: { type: 'custom', text: riddle }, delayMs: 1600, caption: `换一句 ${riddle}：同一句话长出了两棵不同的树。` },
    { action: { type: 'bet', on: 'differ' }, delayMs: 2800, caption: `x = 12，y = 3，z = 2 时，一棵算出 ${first}，另一棵算出 ${second}。` },
    { action: { type: 'showTree', index: 1 }, delayMs: 3000, caption: '同一个句子两种结构、两个答案，编译器没法决定听谁的。这就是二义性。' },
    { action: { type: 'set', id: 'E4', on: false }, delayMs: 3000, caption: `拿掉这块有歧义的积木，只剩一棵树，算出 ${mine}。` },
    { action: { type: 'tab', tab: 'machine' }, delayMs: 2200, caption: '这就够了吗？把同一句话交给 C01 的编译器，看它长出什么树。' },
    { action: { type: 'bet', on: 'differ' }, delayMs: 3000, caption: `你的规则先算右边：${bracketed(check.mine.tree)}，得 ${mine}。编译器从左往右：${bracketed(check.compiler.tree)}，得 ${theirs}，和平时一样。` },
    { action: { type: 'tab', tab: 'diagram' }, delayMs: 4200, caption: '只有一棵树，不等于这棵树就是你想要的。先算哪一边，由规则的写法决定。' },
    { action: { type: 'set', id: 'T2', on: true }, delayMs: 3600, caption: '乘除放在下一层：Term ::= Factor × Term。' },
    { action: { type: 'set', id: 'T3', on: true }, delayMs: 1000, caption: '以及 Term ::= Factor ÷ Term。' },
    { action: { type: 'selectCase', index: idx('g2') }, delayMs: 1300, caption: 'z = x × y + z：乘号在更深的 Term 层，所以先算 x × y。' },
    { action: { type: 'selectCase', index: idx('g5') }, delayMs: 3000, caption: '最后检查反例：x + y 没有等号，在第 2 个单词就被拒绝，正是我们想要的。' },
  );
  return steps;
}
