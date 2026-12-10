import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { END_MARK, parseSentence, prettySymbol, tokenizeSentence, type Grammar, type ParseOutcome, type Production } from '../engine/grammar.ts';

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

export type GrammarTab = 'diagram' | 'derivation';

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
}

export type GrammarAction =
  | { readonly type: 'set'; readonly id: string; readonly on: boolean }
  | { readonly type: 'selectCase'; readonly index: number }
  | { readonly type: 'custom'; readonly text: string }
  | { readonly type: 'showTree'; readonly index: number }
  | { readonly type: 'tab'; readonly tab: GrammarTab };

function normalise(ids: Iterable<string>): string[] {
  const set = new Set([...ids].filter((id) => CANDIDATE_BY_ID.has(id)));
  LOCKED.forEach((id) => set.add(id));
  return CANDIDATES.filter((c) => set.has(c.id)).map((c) => c.id);
}

export function createGrammarState(draft?: unknown): GrammarState {
  const base: GrammarState = { enabled: INITIAL, caseIndex: 0, custom: '', treeIndex: 0, growTick: 0, tab: 'diagram' };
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
      return { ...state, enabled, treeIndex: 0, growTick: state.growTick + 1 };
    }
    case 'selectCase':
      if (action.index < -1 || action.index >= PUBLIC_CASES.length) return state;
      return { ...state, caseIndex: action.index, treeIndex: 0, growTick: state.growTick + 1 };
    case 'custom':
      return { ...state, custom: action.text.slice(0, 80), caseIndex: -1, treeIndex: 0, growTick: state.growTick + 1 };
    case 'showTree':
      return action.index === state.treeIndex ? state : { ...state, treeIndex: action.index, growTick: state.growTick + 1 };
    case 'tab':
      return { ...state, tab: action.tab };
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

export function analyse(enabled: readonly string[], text: string): ParseOutcome {
  return parseSentence(grammarOf(enabled), tokenizeSentence(text), 2);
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
    if (v === 'one-tree') return '推导成功，恰好一棵解析树';
    if (v === 'ambiguous') return '能推导，但得到了两棵不同的解析树：文法有二义性';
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
    metrics: [{ label: '启用产生式', value: String(extra + LOCKED.length) }],
    focus: firstFail >= 0 ? { kind: 'case', caseId: results[firstFail].c.id, publicIndex: PUBLIC_CASES.findIndex((c) => c.id === results[firstFail].c.id) } : undefined,
  };
}

/* ---------------- demo ---------------- */

const SOLUTION = ['E1', 'E2', 'E3', 'T1', 'T2', 'T3'];

export function grammarDemo(state: GrammarState): TimedAction<GrammarAction>[] {
  const steps: TimedAction<GrammarAction>[] = [];
  const idx = (id: string) => PUBLIC_CASES.findIndex((c) => c.id === id);
  // Start clean: switch off anything the player added that is not in the course grammar.
  const stray = state.enabled.filter((id) => !CANDIDATE_BY_ID.get(id)?.locked && !SOLUTION.includes(id));
  stray.forEach((id, i) => steps.push({ action: { type: 'set', id, on: false }, delayMs: i === 0 ? 600 : 400, caption: '先关掉多余的规则，从课件给的骨架开始。' }));
  for (const id of ['E1', 'T1']) if (!state.enabled.includes(id)) steps.push({ action: { type: 'set', id, on: true }, delayMs: 500, caption: '保留最基本的两条：Expression ::= Term，Term ::= Factor。' });
  steps.push(
    { action: { type: 'selectCase', index: idx('g1') }, delayMs: 800, caption: '先试课件例题 z = x + y：只有骨架时，推到加号就卡住了。' },
    { action: { type: 'set', id: 'E2', on: true }, delayMs: 3200, caption: '加一条 Expression ::= Term + Expression：表达式可以是“一项，加号，再接一个表达式”。' },
    { action: { type: 'selectCase', index: idx('g1') }, delayMs: 3600, caption: '解析树从 Statement 长出来，叶子正好拼成 z = x + y。' },
    { action: { type: 'set', id: 'E4', on: true }, delayMs: 3000, caption: '换个写法试试：再加 Expression ::= Expression + Expression，看会发生什么。' },
    { action: { type: 'selectCase', index: idx('g4') }, delayMs: 1600, caption: '连加 x + y + z 现在有两棵不同的树：先算哪个加号说不清，这就是二义性。' },
    { action: { type: 'showTree', index: 1 }, delayMs: 3600, caption: '第二棵树把 x + y 放在了一起。同一个句子两种结构，编译器没法决定。' },
    { action: { type: 'set', id: 'E4', on: false }, delayMs: 3200, caption: '去掉这条有歧义的规则，右递归的写法只会长出一棵树。' },
    { action: { type: 'set', id: 'E3', on: true }, delayMs: 2400, caption: '减号同理：Expression ::= Term − Expression。' },
    { action: { type: 'set', id: 'T2', on: true }, delayMs: 1800, caption: '乘除放在下一层：Term ::= Factor × Term。' },
    { action: { type: 'set', id: 'T3', on: true }, delayMs: 1500, caption: '以及 Term ::= Factor ÷ Term。' },
    { action: { type: 'selectCase', index: idx('g2') }, delayMs: 1500, caption: 'z = x × y + z：乘号在更深的 Term 层，所以先算 x × y。' },
    { action: { type: 'selectCase', index: idx('g5') }, delayMs: 3600, caption: '最后检查反例：x + y 没有等号，在第 2 个单词就被拒绝，正是我们想要的。' },
  );
  return steps;
}
