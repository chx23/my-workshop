import type { GradeResult, TimedAction } from '../../../platform/contracts.ts';
import { buildMemory, hex, inMemory, listAddresses, readNode, setHead, traverseTrace, unreachable, writeCell, type Memory } from '../engine/linkedList.ts';
import { clampCursor } from '../engine/steps.ts';
import { answerSteps, isQuizAction, isRevealed, quizChecks, quizRetries, reduceQuiz, sanitizeQuiz, starsFromMistakes, type Quiz, type QuizAction, type QuizQuestion } from './quiz.ts';

/**
 * DS02: a linked list scattered through 32 cells of memory (0x30–0x4F). Each entry is a name
 * cell followed by a pointer cell. The player follows the pointers, then edits pointer cells
 * to insert Carol (already written into a free block at 0x38) after Bill and to delete Fred.
 * Grading traverses the player's memory with the engine.
 */

export const MEM_BASE = 0x30;
export const MEM_SIZE = 32;
export const CAROL = 0x38;
export const INITIAL_MEMORY: Memory = buildMemory(
  MEM_BASE,
  MEM_SIZE,
  [
    { address: 0x44, name: 'Alice', next: 0x32 },
    { address: 0x32, name: 'Bill', next: 0x4a },
    { address: 0x4a, name: 'David', next: 0x3c },
    { address: 0x3c, name: 'Fred', next: null },
    { address: CAROL, name: 'Carol', next: null },
  ],
  0x44
);
/** In the order of the cells, which says nothing about the order of the list. */
export const NODE_ADDRESSES: readonly number[] = [0x32, CAROL, 0x3c, 0x44, 0x4a];
export const TARGET_NAMES: readonly string[] = ['Alice', 'Bill', 'Carol', 'David'];
const POINTER_CELLS = new Set(NODE_ADDRESSES.map((a) => a + 1));

const nameAt = (mem: Memory, name: string) => NODE_ADDRESSES.find((a) => readNode(mem, a)?.name === name)!;

/** Which pointer cell must be written first so that no entry is lost: the engine tries both. */
export function safeFirstWrite(): number {
  const bill = nameAt(INITIAL_MEMORY, 'Bill');
  const billNext = readNode(INITIAL_MEMORY, bill)!.next as number;
  const billFirst = writeCell(INITIAL_MEMORY, bill + 1, CAROL);
  return unreachable(billFirst, NODE_ADDRESSES.filter((a) => a !== CAROL)).length > 0 && billNext !== null ? CAROL + 1 : bill + 1;
}

/** Pointer cell to change to delete Fred: the pointer of the entry before him. */
export function deletePointerCell(): number {
  const order = listAddresses(INITIAL_MEMORY);
  const k = order.indexOf(nameAt(INITIAL_MEMORY, 'Fred'));
  return order[k - 1] + 1;
}

export const LIST_QUESTIONS: readonly QuizQuestion[] = [
  {
    id: 'path',
    prompt: '按最初的接线，从头指针出发顺着指针走，依次经过哪些节点地址？',
    kind: 'sequence',
    placeholder: '十六进制地址，用空格隔开',
    chars: 24,
    expected: () => listAddresses(INITIAL_MEMORY).map(hex).join(' '),
    explain: () => '名字在地址 a，指针在 a + 1；指针里存的就是下一个节点的地址，直到 NIL。',
  },
  {
    id: 'first',
    prompt: '把 Carol（0x38）插到 Bill 后面要改两个指针。应该先写哪个单元，才不会弄丢后面的节点？',
    kind: 'choice',
    options: [
      { value: hex(CAROL + 1), label: `${hex(CAROL + 1)}（Carol 的指针）` },
      { value: hex(0x33), label: `${hex(0x33)}（Bill 的指针）` },
    ],
    expected: () => hex(safeFirstWrite()),
    explain: () => '先让 Carol 指向 David，再让 Bill 指向 Carol。顺序反了，David 和 Fred 的地址就没人记得了。',
  },
  {
    id: 'delete',
    prompt: '在最初的名单里删除 Fred，只需要改哪个地址里的指针？',
    kind: 'sequence',
    placeholder: '例如 0x45',
    expected: () => hex(deletePointerCell()),
    explain: () => '让 Fred 前面的 David 直接指向 Fred 原来指向的地方（NIL），Fred 就从链上掉了。',
  },
];

export interface ListState {
  readonly quiz: Quiz;
  readonly mem: Memory;
  readonly writes: number;
  readonly undo: readonly Memory[];
  readonly cursor: number;
  /** The player's rewiring while the route is still a question: from an older draft, or from before a second guess. It comes back with the stamp. */
  readonly aside: { readonly mem: Memory; readonly writes: number } | null;
}

export type ListAction =
  | { readonly type: 'write'; readonly address: number; readonly value: number | null }
  | { readonly type: 'head'; readonly value: number | null }
  | { readonly type: 'undo' }
  | { readonly type: 'cursor'; readonly cursor: number }
  | QuizAction;

export const traversalUnlocked = (s: ListState) => isRevealed(s.quiz, 'path');
export const listEvents = (mem: Memory) => traverseTrace(mem).events;

const validTarget = (v: unknown): v is number | null => v === null || (typeof v === 'number' && NODE_ADDRESSES.includes(v));

const rewired = ({ mem, writes }: Pick<ListState, 'mem' | 'writes'>) => writes > 0 || mem.head !== INITIAL_MEMORY.head || mem.cells.some((c, i) => c !== INITIAL_MEMORY.cells[i]);

export function createListState(draft?: unknown): ListState {
  const base: ListState = { quiz: {}, mem: INITIAL_MEMORY, writes: 0, undo: [], cursor: 0, aside: null };
  if (!draft || typeof draft !== 'object') return base;
  const d = draft as Record<string, unknown>;
  const quiz = sanitizeQuiz(d.quiz, LIST_QUESTIONS);
  let mem = INITIAL_MEMORY;
  if (d.pointers && typeof d.pointers === 'object') {
    for (const a of NODE_ADDRESSES) {
      const v = (d.pointers as Record<string, unknown>)[hex(a + 1)];
      if (validTarget(v)) mem = writeCell(mem, a + 1, v);
    }
  }
  if (validTarget(d.head)) mem = setHead(mem, d.head);
  const writes = typeof d.writes === 'number' && Number.isInteger(d.writes) && d.writes >= 0 ? Math.min(d.writes, 999) : 0;
  if (isRevealed(quiz, 'path')) return { ...base, quiz, mem, writes };
  return { ...base, quiz, aside: rewired({ mem, writes }) ? { mem, writes } : null };
}

export function serializeListDraft(s: ListState): unknown {
  const { mem, writes } = s.aside ?? s;
  const pointers: Record<string, number | null> = {};
  for (const a of NODE_ADDRESSES) pointers[hex(a + 1)] = mem.cells[a + 1 - MEM_BASE] as number | null;
  return { quiz: s.quiz, pointers, head: mem.head, writes };
}

export function reduceList(state: ListState, action: ListAction): ListState {
  if (isQuizAction(action)) {
    const quiz = reduceQuiz(state.quiz, action, LIST_QUESTIONS);
    if (quiz === state.quiz) return state;
    if (state.aside && isRevealed(quiz, 'path')) return { ...state, quiz, ...state.aside, aside: null };
    // the first question is about the list as it was handed over, so a second guess gets it back
    if (action.id !== 'path' || action.type !== 'retry') return { ...state, quiz };
    return { ...state, quiz, mem: INITIAL_MEMORY, writes: 0, undo: [], cursor: 0, aside: rewired(state) ? { mem: state.mem, writes: state.writes } : null };
  }
  const change = (mem: Memory) => ({ ...state, mem, undo: [...state.undo.slice(-31), state.mem], writes: state.writes + 1, cursor: 0 });
  switch (action.type) {
    case 'undo': {
      const mem = state.undo.at(-1);
      // a step taken back does not count: the task itself asks for one wrong turn
      return mem ? { ...state, mem, undo: state.undo.slice(0, -1), writes: Math.max(0, state.writes - 1), cursor: 0 } : state;
    }
    case 'write': {
      if (!traversalUnlocked(state)) return state;
      if (!POINTER_CELLS.has(action.address) || !inMemory(state.mem, action.address) || !validTarget(action.value)) return state;
      if (state.mem.cells[action.address - MEM_BASE] === action.value) return state;
      return change(writeCell(state.mem, action.address, action.value));
    }
    case 'head':
      return traversalUnlocked(state) && validTarget(action.value) && action.value !== state.mem.head ? change(setHead(state.mem, action.value)) : state;
    case 'cursor': {
      if (!traversalUnlocked(state)) return state;
      const cursor = clampCursor(action.cursor, listEvents(state.mem).length);
      return cursor === state.cursor ? state : { ...state, cursor };
    }
    default:
      return state;
  }
}

export function gradeList(state: ListState): GradeResult {
  const t = traverseTrace(state.mem).result;
  const okList = t.ok && t.names.join() === TARGET_NAMES.join();
  const checks = [
    { label: `链表变成 ${TARGET_NAMES.join(' → ')}`, passed: okList, detail: !traversalUnlocked(state) ? '先猜最初的路线，盖章后才能改接线' : t.ok ? `现在顺着指针读到：${t.names.join(' → ') || '（空）'}` : `顺着指针走到一半出错了：${t.names.join(' → ')} 之后指针指错或绕圈` },
    ...quizChecks(LIST_QUESTIONS, state.quiz),
  ];
  const passed = checks.every((c) => c.passed);
  const extra = Math.max(0, state.writes - 3);
  return {
    passed,
    summary: passed ? `插入和删除完成，写了 ${state.writes} 次指针` : !okList ? '链表还不是要求的样子' : '还有预测没答对',
    checks,
    stars: passed ? starsFromMistakes(extra + quizRetries(LIST_QUESTIONS, state.quiz)) : undefined,
    metrics: [{ label: '写指针', value: String(state.writes) }],
  };
}

export function listDemo(state: ListState): TimedAction<ListAction>[] {
  const s: TimedAction<ListAction>[] = [];
  const wrap = (a: QuizAction): ListAction => a;
  s.push(...answerSteps(LIST_QUESTIONS[0], state.quiz, 1500, '从头指针 0x44 出发：Alice 的指针是 0x32，Bill 的是 0x4A，David 的是 0x3C，Fred 的是 NIL。', wrap));
  listEvents(INITIAL_MEMORY).forEach((e, k) => s.push({ action: { type: 'cursor', cursor: k + 1 }, delayMs: k === 0 ? 800 : 900, caption: e.note }));
  s.push(...answerSteps(LIST_QUESTIONS[1], state.quiz, 1800, '插入时先接后面：Carol 先指向 David，Bill 的旧指针才能放心改掉。', wrap));
  s.push({ action: { type: 'write', address: CAROL + 1, value: 0x4a }, delayMs: 1400, caption: '0x39 ← 0x4A：Carol 指向 David。' });
  s.push({ action: { type: 'write', address: 0x33, value: CAROL }, delayMs: 1800, caption: '0x33 ← 0x38：Bill 改为指向 Carol。Carol 就接进了链里。' });
  s.push(...answerSteps(LIST_QUESTIONS[2], state.quiz, 1800, '删除 Fred：改他前一个节点 David 的指针，在 0x4B。', wrap));
  s.push({ action: { type: 'write', address: 0x4b, value: null }, delayMs: 1400, caption: '0x4B ← NIL：David 成了最后一个，Fred 掉出了链表。' });
  const after = writeCell(writeCell(writeCell(INITIAL_MEMORY, CAROL + 1, 0x4a), 0x33, CAROL), 0x4b, null);
  listEvents(after).forEach((e, k) => s.push({ action: { type: 'cursor', cursor: k + 1 }, delayMs: k === 0 ? 900 : 800, caption: e.note }));
  return s;
}
