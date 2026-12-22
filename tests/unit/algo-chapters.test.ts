import { describe, expect, it } from 'vitest';
import type { LevelModule } from '../../src/platform/contracts.ts';
import { chapterByStep } from '../../src/platform/chapters.ts';
import { applyActions } from '../../src/platform/level/runLevel.ts';
import { fits } from '../../src/platform/relics.ts';
import { mergeTrace } from '../../src/worlds/algo/engine/files.ts';
import { averageLooks, bucketOf, hashTrace, lookUp, moreKeys } from '../../src/worlds/algo/engine/hashing.ts';
import { activationsAt, nextBeat } from '../../src/worlds/algo/engine/recursion.ts';
import { binaryWorstCase, halvings, scanTrace } from '../../src/worlds/algo/engine/search.ts';
import { STUDENTS, studentOf } from '../../src/worlds/algo/engine/students.ts';
import { levels } from '../../src/worlds/algo/index.ts';
import * as hash from '../../src/worlds/algo/levels/hashRuntime.ts';
import * as list from '../../src/worlds/algo/levels/listRuntime.ts';
import * as loop from '../../src/worlds/algo/levels/loopRuntime.ts';
import * as merge from '../../src/worlds/algo/levels/mergeRuntime.ts';
import * as queue from '../../src/worlds/algo/levels/queueRuntime.ts';
import type { QuizAction, QuizQuestion } from '../../src/worlds/algo/levels/quiz.ts';
import * as rec from '../../src/worlds/algo/levels/recursionRuntime.ts';
import { countedBy, filedKeys, letterNumber } from '../../src/worlds/algo/levels/relics.ts';
import * as search from '../../src/worlds/algo/levels/searchRuntime.ts';
import * as sort from '../../src/worlds/algo/levels/sortRuntime.ts';
import { misplaced } from '../../src/worlds/algo/scenes/sorting/sortingMath.ts';
import { listWords, lostIn } from '../../src/worlds/algo/scenes/vault/ListAct.tsx';

const CHAPTERS = [
  { id: 'A01', kind: 'counts', acts: ['A01', 'A02', 'A03', 'A05'] },
  { id: 'A04', kind: 'well', acts: ['A04', 'DS03'] },
  { id: 'DS01', kind: 'arrayTree', acts: ['DS01', 'DS02', 'DS04'] },
  { id: 'FS01', kind: 'buckets', acts: ['FS01', 'FS02'] },
] as const;
const load = (id: string): Promise<LevelModule> => levels[id]();
const solve = (m: LevelModule) => applyActions(m, m.createInitialState(), m.autoSolve(m.createInitialState()));
/** Answers every question the way a player does, through the reducer. */
const drilled = (s: search.SearchState, ...runs: Partial<Omit<search.Drill, 'turned'>>[]): search.SearchState =>
  runs.reduce((t, set) => {
    let u = search.reduceSearch(t, { type: 'drill', set });
    while (!search.drillOver(u.drill)) u = search.reduceSearch(u, { type: 'turn' });
    return u;
  }, s);
/** A wrong answer, stamped. */
const missed = <S, A>(reduce: (s: S, a: A) => S, s: S, id: string, value: string): S => reduce(reduce(s, { type: 'answer', id, value } as A), { type: 'commit', id } as A);
const answered = <S, A>(reduce: (s: S, a: A) => S, s: S, questions: readonly QuizQuestion[]): S =>
  questions.reduce((t, q) => ([{ type: 'answer', id: q.id, value: q.expected() }, { type: 'commit', id: q.id }] as QuizAction[]).reduce((u, a) => reduce(u, a as A), t), s);

describe.each(CHAPTERS)('chapter $id', ({ id, kind, acts }) => {
  it('is one room with one pair of keepsakes, and a camera for its end', async () => {
    expect(chapterByStep[id].stepIds).toEqual(acts);
    const mods = await Promise.all(acts.map(load));
    expect(new Set(mods.map((m) => m.stageKey)).size).toBe(1);
    expect(new Set(mods.map((m) => m.Scene)).size).toBe(1);
    expect(new Set(mods.map((m) => m.keepsakes)).size).toBe(1);
    expect(mods[0].keepsakes?.arrive).toBeTruthy();
    expect(mods[0].keepsakes?.leave).toBeTruthy();
    expect(mods.every((m) => m.set)).toBe(true);
    expect(mods.at(-1)!.closing).toBeTruthy();
    expect(mods.map((m) => Boolean(m.relic))).toEqual(mods.map((_, i) => i === mods.length - 1));
  });

  it('hands on a keepsake made from what the player really did', async () => {
    const mods = await Promise.all(acts.map(load));
    const states = mods.map(solve);
    const relic = mods.at(-1)!.relic!(states)!;
    expect(relic.kind).toBe(kind);
    expect(fits(id, relic.kind, JSON.parse(JSON.stringify(relic.data)))).toBe(true);
    expect(relic.caption.length).toBeGreaterThan(6);
    // never invented: an act that was not played leaves nothing
    expect(mods.at(-1)!.relic!(states.map(() => undefined))).toBeNull();
  });
});

describe('the keepsakes follow the player', () => {
  const relicOf = async (id: string, acts: unknown[]) => (await load(id)).relic!(acts)!;

  const compares = (r: { data: unknown }) => (r.data as { counts: { compares: number }[] }).counts.map((c) => c.compares);

  it('counts: a different student gives a different count, and the caption says who', async () => {
    const goal = STUDENTS.map((x) => x.key).sort((a, b) => a - b)[2];
    const s = drilled(search.createSearchState(), { goal }, { method: 'half' });
    expect(s.tally.scan).toBe(3);
    const half = search.drillTrace({ method: 'half', sorted: true, goal, turned: 0 }).result.comparisons;
    const r = await relicOf('A05', [null, s]);
    expect(compares(r).slice(0, 2)).toEqual([3, half]);
    expect(r.caption).toBe(`找 ${goal} 号${studentOf(goal).name}：一张张翻 3 次，从中间翻 ${half} 次；8 张插入排序 17 次`);
  });

  it('counts: only the same person, looked for both ways among sorted cards, is taken over', async () => {
    const blank = search.createSearchState();
    const example = compares(await relicOf('A05', [null, blank]));
    expect(example).toEqual([7, 2, 17]);
    // 66 one by one, then 40 by halves among unsorted cards: two numbers that cannot be compared
    const apart = drilled(blank, { goal: 66 }, { method: 'half', sorted: false, goal: 40 });
    expect(apart.counted).toBeNull();
    // two people, both among sorted cards
    const two = drilled(blank, { goal: 7 }, { method: 'half', goal: 66 });
    expect(two.counted).toBeNull();
    for (const s of [apart, two]) {
      expect(countedBy(s, undefined)).toMatchObject({ goal: 55, searched: false, sorted: false });
      expect(compares(await relicOf('A05', [null, s]))).toEqual(example);
    }
    // a finished pair survives looking for somebody else once more
    const pair = drilled(blank, { goal: 66 }, { method: 'half' }, { method: 'scan', goal: 12 });
    expect(countedBy(pair, undefined)).toMatchObject({ goal: 66, scan: 8, searched: true });
    expect(countedBy(pair, solve(await load('A03')) as sort.SortState).sorted).toBe(true);
  });

  it('counts: drafts keep the pair, and numbers the engine does not get are dropped', () => {
    const s = drilled(search.createSearchState(), { goal: 66 }, { method: 'half' });
    const draft = JSON.parse(JSON.stringify(search.serializeSearchDraft(s)));
    expect(search.createSearchState(draft).counted).toEqual(s.counted);
    expect(search.createSearchState({ ...draft, counted: { ...draft.counted, half: 1 } }).counted).toBeNull();
    // drafts from before the name was kept may mix two people
    expect(search.createSearchState({ quiz: {}, picks: [], mistakes: 0, tally: { scan: 8, half: 1 } }).tally).toEqual({ goal: null, scan: null, half: null });
  });

  it('well: exactly what is left standing in it', async () => {
    let s = answered(queue.reduceQueueLevel, queue.createQueueState(), queue.QUEUE_QUESTIONS);
    for (const type of ['push', 'push', 'push', 'pop'] as const) s = queue.reduceQueueLevel(s, { type });
    expect((await relicOf('DS03', [null, s])).data).toEqual({ items: [letterNumber('A'), letterNumber('B')] });
  });

  it('buckets: the merged file is filed too, in the number of buckets last used', async () => {
    let m = answered(merge.reduceMerge, merge.createMergeState(), merge.MERGE_QUESTIONS);
    for (const t of merge.mergeTakes()) m = merge.reduceMerge(m, { type: 'take', from: t.from });
    const h = hash.createHashState();
    const data = (await relicOf('FS02', [m, h])).data as { buckets: number[][] };
    expect(data.buckets).toHaveLength(40);
    expect(data.buckets.flat().sort((a, b) => a - b)).toEqual([...filedKeys(m)].sort((a, b) => a - b));
    data.buckets.forEach((b, i) => b.forEach((k) => expect(bucketOf(k, 40)).toBe(i)));
  });
});

describe('things the player may break', () => {
  it('A01: own wheels only after the guess, and a stride of 0 never ends', () => {
    let s = loop.createLoopState();
    expect(loop.reduceLoop(s, { type: 'own', step: 0 })).toBe(s);
    s = answered(loop.reduceLoop, s, [loop.LOOP_QUESTIONS[0]]);
    s = loop.reduceLoop(s, { type: 'case', index: 0 });
    const course = loop.liveTrace(s).result;
    s = loop.reduceLoop(s, { type: 'own', step: 0 });
    expect(loop.liveTrace(s).result).not.toEqual(course);
    expect(loop.liveTrace(s).events.at(-1)?.kind).not.toBe('halt');
    s = loop.reduceLoop(s, { type: 'case', index: 0 });
    expect(loop.liveTrace(s).result).toEqual(course);
  });

  it('A02: halving misses a student on unsorted cards, one by one never does', () => {
    const lost: number[] = [];
    for (const { key } of STUDENTS) {
      const half = search.drillTrace({ method: 'half', sorted: false, goal: key, turned: 0 }).result;
      if (!half.found) lost.push(key);
      expect(search.drillTrace({ method: 'half', sorted: true, goal: key, turned: 0 }).result.found).toBe(true);
      expect(scanTrace(search.drillCards({ method: 'scan', sorted: false, goal: key, turned: 0 }), key).result.found).toBe(true);
    }
    expect(lost.length).toBeGreaterThan(0);
    // a miss is no result: it must not reach the terrain of the last act
    let s = search.reduceSearch(search.createSearchState(), { type: 'drill', set: { method: 'half', sorted: false, goal: lost[0] } });
    while (!search.drillOver(s.drill)) s = search.reduceSearch(s, { type: 'turn' });
    expect(s.tally.half).toBeNull();
  });

  it('A03: the same cards cost n−1 when sorted and n(n−1)/2 when reversed', () => {
    const n = sort.SORT_DATA.length;
    expect(sort.trialPasses('sorted').at(-1)!.comparisons).toBe(n - 1);
    expect(sort.trialPasses('reversed').at(-1)!.comparisons).toBe((n * (n - 1)) / 2);
    expect(sort.perPass(sort.trialPasses('reversed'))).toEqual(Array.from({ length: n - 1 }, (_, i) => i + 1));
    expect(sort.comparesTo(3, 0)).toBe(3);
    expect(sort.comparesTo(3, 3)).toBe(1);
    const s = sort.createSortState();
    expect(sort.reduceSort(s, { type: 'trial', kind: 'sorted' })).toBe(s);
  });

  it('A04: a call that never meets its end piles up; the graded traces stay as they are', () => {
    let s = rec.createRecState();
    expect(rec.reduceRec(s, { type: 'wild', on: true })).toBe(s);
    s = answered(rec.reduceRec, s, rec.REC_QUESTIONS);
    const before = rec.gradeRec(s);
    s = rec.reduceRec(s, { type: 'wild', on: true });
    const { events } = rec.liveTraceOf(s);
    expect(activationsAt(events, events.length).pile.length).toBeGreaterThan(20);
    expect(rec.gradeRec(s)).toEqual(before);
    expect(rec.createRecState(JSON.parse(JSON.stringify(rec.serializeRecDraft(s)))).wild).toBe(false);
  });

  it('A04: the pile on the table is the call stack, frame by frame', () => {
    for (const id of ['test1', 'factorial', 'fib'] as const) {
      const { events } = rec.traceOf(id);
      let open = 0;
      events.forEach((e, i) => {
        open += e.kind === 'call' ? 1 : e.kind === 'return' ? -1 : 0;
        const { pile } = activationsAt(events, i + 1);
        expect(pile).toHaveLength(open);
        expect(pile.filter((a) => a.waiting < 0)).toHaveLength(open ? 1 : 0);
      });
      expect(open).toBe(0);
      // conditions decide themselves: a hand never has to stop for one
      for (let b = nextBeat(events, 0); b; b = nextBeat(events, b.at)) expect(b.event.kind).not.toBe('test');
    }
  });

  it('DS03: with one cell kept empty the pointers meet only when the queue is empty', () => {
    let s = answered(queue.reduceQueueLevel, queue.createQueueState(), queue.QUEUE_QUESTIONS);
    const fill = (t: queue.QueueLevelState) => {
      for (let i = 0; i < queue.QUEUE_CELLS + 3; i += 1) t = queue.reduceQueueLevel(t, { type: 'enqueue' });
      return t;
    };
    const full = queue.playerQueue(fill(s)).result;
    expect(full.count).toBe(full.cells.length);
    expect(full.head).toBe(full.tail);
    s = fill(queue.reduceQueueLevel(s, { type: 'spare', on: true }));
    const kept = queue.playerQueue(s).result;
    expect(s.refused).toBe(true);
    expect(kept.count).toBe(queue.SPARE_LIMIT);
    expect(kept.head).not.toBe(kept.tail);
    for (let i = 0; i < queue.SPARE_LIMIT; i += 1) s = queue.reduceQueueLevel(s, { type: 'dequeue' });
    const empty = queue.playerQueue(s).result;
    expect(empty.count).toBe(0);
    expect(empty.head).toBe(empty.tail);
  });

  it('DS02: cutting before the new link is in loses everyone behind', () => {
    const s = answered(list.reduceList, list.createListState(), [list.LIST_QUESTIONS[0]]);
    expect(lostIn(s.mem).size).toBe(0);
    const cut = list.reduceList(s, { type: 'write', address: 0x33, value: list.CAROL });
    expect(lostIn(cut.mem).size).toBeGreaterThan(1);
  });

  it('FS01: 10 comparisons is the most that 5 and 6 records can need', () => {
    // every way of dealing the ranks 1…11 to a file of five and a file of six
    let most = 0;
    for (let mask = 0; mask < 1 << 11; mask += 1) {
      const a: number[] = [], b: number[] = [];
      for (let k = 0; k < 11; k += 1) (mask & (1 << k) ? a : b).push(k + 1);
      if (a.length === 5) most = Math.max(most, mergeTrace(a, b).result.comparisons);
    }
    expect(most).toBe(5 + 6 - 1);
    expect(merge.MERGE_QUESTIONS.find((q) => q.id === 'worst')!.expected()).toBe(String(most));
  });

  it('FS01: a file that is not sorted comes out wrong, and the trial changes nothing that counts', () => {
    let s = answered(merge.reduceMerge, merge.createMergeState(), merge.MERGE_QUESTIONS);
    expect(merge.reduceMerge(s, { type: 'mix', on: true })).toBe(s);
    for (const t of merge.mergeTakes()) s = merge.reduceMerge(s, { type: 'take', from: t.from });
    expect(misplaced(merge.mergedKeys(s))).toEqual([]);
    const grade = merge.gradeMerge(s);
    let t = merge.reduceMerge(s, { type: 'mix', on: true });
    while (t.trial! < merge.mixedTakes().length) t = merge.reduceMerge(t, { type: 'mixStep' });
    const { files, takes } = merge.mergeRun(t);
    const out = takes.map((x) => x.key);
    expect(misplaced(out).length).toBeGreaterThan(0);
    expect([...out].sort((a, b) => a - b)).toEqual([...files.flat()].sort((a, b) => a - b));
    expect(merge.gradeMerge(t)).toEqual(grade);
    expect(merge.mergedKeys(t)).toEqual(merge.mergedKeys(s));
    expect(merge.reduceMerge(t, { type: 'mix', on: false }).trial).toBeNull();
  });

  it('FS02: free play opens after both guesses, and a poor number of buckets crowds one of them', () => {
    let s = hash.createHashState();
    for (const a of [{ type: 'probe', n: 5 }, { type: 'load', count: 80 }] as const) expect(hash.reduceHash(s, a)).toBe(s);
    s = answered(hash.reduceHash, s, hash.HASH_QUESTIONS);
    s = hash.reduceHash(s, { type: 'cursor', cursor: hash.KEYS.length });
    const five = hash.hashTable(hash.reduceHash(s, { type: 'probe', n: 5 }));
    expect(five.longest).toBe(9);
    expect(five.buckets[0]).toHaveLength(9);
    for (const n of [hash.PROBE_MIN - 1, hash.PROBE_MAX + 1, 7.5]) expect(hash.reduceHash(s, { type: 'probe', n })).toBe(s);
    const back = hash.reduceHash(hash.reduceHash(s, { type: 'probe', n: 5 }), { type: 'probe', n: 40 });
    expect(back.probe).toBeNull();
    expect(hash.hashTable(back)).toEqual(hashTrace(hash.KEYS, 40).result);
    expect(hash.gradeHash(back)).toEqual(hash.gradeHash(s));
  });

  it('FS02: fuller buckets take more looks, and the price is what a search really pays', () => {
    let s = answered(hash.reduceHash, hash.createHashState(), hash.HASH_QUESTIONS);
    s = hash.reduceHash(s, { type: 'cursor', cursor: hash.KEYS.length });
    let last = 0;
    for (let count = 0; count <= hash.LOAD_MAX; count += hash.LOAD_STEP * 2) {
      s = hash.reduceHash(s, { type: 'load', count });
      const { buckets } = hash.hashTable(s);
      const stored = buckets.flat();
      expect(stored).toHaveLength(hash.KEYS.length + count);
      const mean = stored.reduce((t, k) => t + lookUp(buckets, k).looks, 0) / stored.length;
      expect(averageLooks(buckets)).toBeCloseTo(mean);
      expect(mean).toBeGreaterThan(last);
      last = mean;
    }
    expect(lookUp([[4, 2], [1]], 2)).toEqual({ bucket: 0, looks: 2, found: true });
    expect(lookUp([[4, 2], [1]], 6)).toEqual({ bucket: 0, looks: 2, found: false });
    expect(averageLooks([[], []])).toBe(0);
    const more = moreKeys(160);
    expect(new Set(more).size).toBe(160);
    expect(more.some((k) => hash.KEYS.includes(k))).toBe(false);
    expect(moreKeys(20)).toEqual(more.slice(0, 20));
  });
});

describe('what a question is about stays on the table until it is answered', () => {
  it('A02: 30000 is halved 14 times, and the last card costs one comparison more', () => {
    const steps = halvings(search.SHELF_SIZE);
    expect(steps).toEqual([15000, 7500, 3750, 1875, 937, 468, 234, 117, 58, 29, 14, 7, 3, 1]);
    expect(steps.length + 1).toBe(binaryWorstCase(search.SHELF_SIZE));
    expect(search.SEARCH_QUESTIONS[0].expected()).toBe('15');
    expect(search.SEARCH_QUESTIONS[0].explain!()).toContain('减半 14 次只剩 1 张，这 1 张还要再比一次，最多 15 次');
    expect(search.WORST_WORDS).toContain(`减半 ${steps.length} 次`);
    for (const n of [1, 2, 3, 7, 8, 200]) expect(halvings(n).length + 1).toBe(binaryWorstCase(n));
  });

  it('A02: the second question waits for the card, and old answers given too early keep their number and wait for the stamp', () => {
    const s0 = search.createSearchState();
    expect(search.reduceSearch(s0, { type: 'answer', id: 'seq', value: '5' })).toBe(s0);
    expect(search.reduceSearch(s0, { type: 'commit', id: 'seq' })).toBe(s0);
    const found = search.binaryProbes().reduce((s, p) => search.reduceSearch(s, { type: 'pick', pick: search.pickFor(p) }), s0);
    expect(search.searchFinished(found)).toBe(true);
    const done = answered(search.reduceSearch, found, search.SEARCH_QUESTIONS);
    expect(search.gradeSearch(done)).toMatchObject({ passed: true, stars: 3 });
    const early = search.createSearchState({ quiz: { seq: { value: '5', locked: true, tries: 1 }, worst: { value: '15', locked: true, tries: 0 } }, picks: [], mistakes: 0 });
    expect(early.quiz.seq).toEqual({ value: '5', locked: false, tries: 1 });
    expect(early.quiz.worst.locked).toBe(true);
  });

  it('A01: a retry puts the loop of the question back on the track', () => {
    const [q] = loop.LOOP_QUESTIONS;
    let s = missed(loop.reduceLoop, loop.createLoopState(), q.id, '3');
    s = loop.reduceLoop(s, { type: 'own', limit: 9 });
    s = loop.reduceLoop(s, { type: 'cursor', cursor: 3 });
    s = loop.reduceLoop(s, { type: 'retry', id: q.id });
    expect(s).toMatchObject({ own: null, cursor: 0, caseIndex: 0 });
    const r = loop.liveTrace(s).result;
    expect(q.expected()).toBe(r.halted ? String(r.bodyRuns) : '∞');
    // before the next stamp the wheels hold again
    expect(loop.reduceLoop(s, { type: 'own', limit: 9 })).toBe(s);
    // a retry from another loop brings its own one along
    let t = missed(loop.reduceLoop, loop.createLoopState(), q.id, '3');
    t = loop.reduceLoop(loop.reduceLoop(t, { type: 'case', index: 2 }), { type: 'retry', id: q.id });
    expect(t.caseIndex).toBe(0);
  });

  it('A04: a retry never leaves Test1(6) or Fibonacci on the board', () => {
    let s = missed(rec.reduceRec, rec.createRecState(), 'test1', '5 6 7');
    s = rec.reduceRec(s, { type: 'wild', on: true });
    s = rec.reduceRec(s, { type: 'cursor', cursor: 4 });
    s = rec.reduceRec(s, { type: 'retry', id: 'test1' });
    expect(s).toMatchObject({ program: 'test1', wild: false, cursor: 0 });
    expect(rec.liveTraceOf(s).result.output.join(' ')).toBe(rec.REC_QUESTIONS[0].expected());
    const fib = rec.reduceRec(s, { type: 'program', id: 'fib' });
    expect(rec.reduceRec(fib, { type: 'answer', id: 'mystery', value: '3' }).program).toBe('mystery');
  });

  it('DS01 and FS02: a retry brings back the order, or the ring, that the question names', async () => {
    const array = await import('../../src/worlds/algo/levels/arrayRuntime.ts');
    let a = missed(array.reduceArray, array.createArrayState(), 'row', '100');
    a = array.reduceArray(a, { type: 'cursor', cursor: 9 });
    a = array.reduceArray(array.reduceArray(a, { type: 'order', order: 'column' }), { type: 'retry', id: 'row' });
    expect(a).toMatchObject({ order: 'row', cursor: 0 });
    let h = missed(hash.reduceHash, hash.createHashState(), 'c40', '0');
    h = missed(hash.reduceHash, h, 'c41', '0');
    h = hash.reduceHash(h, { type: 'probe', n: 5 });
    h = hash.reduceHash(h, { type: 'retry', id: 'c40' });
    expect(h).toMatchObject({ size: 40, probe: null, load: 0, cursor: 0 });
  });

  it('DS02: no wire moves before the first stamp, and a retry gives the first wiring back', () => {
    const s0 = list.createListState();
    expect(list.reduceList(s0, { type: 'write', address: 0x39, value: 0x4a })).toBe(s0);
    expect(list.reduceList(s0, { type: 'head', value: null })).toBe(s0);
    let s = missed(list.reduceList, s0, 'path', '0x44 0x32');
    s = list.reduceList(s, { type: 'write', address: 0x39, value: 0x4a });
    s = list.reduceList(s, { type: 'write', address: 0x33, value: list.CAROL });
    s = list.reduceList(s, { type: 'retry', id: 'path' });
    expect(s).toMatchObject({ mem: list.INITIAL_MEMORY, writes: 0, undo: [], cursor: 0 });
    // the road seen on the table is the answer again
    s = answered(list.reduceList, s, [list.LIST_QUESTIONS[0]]);
    expect(list.gradeList(s).checks.find((c) => c.label === list.LIST_QUESTIONS[0].prompt)?.passed).toBe(true);
  });

  it('DS02: nothing tells the order before the stamp', () => {
    const s = list.createListState();
    const order = ['Alice', 'Bill', 'David', 'Fred'];
    const words = [listWords(s, s.mem, null), ...list.gradeList(s).checks.filter((c) => !c.label.startsWith('链表变成')).flatMap((c) => [c.label, c.detail ?? '']), list.gradeList(s).checks[0].detail ?? ''];
    for (const w of words) expect(order.filter((n) => w.includes(n)).length, w).toBeLessThan(3);
    expect(list.LIST_QUESTIONS[0].prompt).not.toMatch(/0x/);
    // tiles, lists and drop-downs follow the cells, not the list
    expect([...list.NODE_ADDRESSES]).toEqual([...list.NODE_ADDRESSES].sort((a, b) => a - b));
    // a draft from before the wires were locked shows the first wiring too
    const old = list.createListState({ quiz: {}, pointers: { '0x39': 0x4a, '0x33': 0x38 }, head: 0x44, writes: 2 });
    expect(old).toEqual({ ...s, aside: old.aside });
  });

  it('DS02: rewiring from before the stamp was asked for is saved on, and is back after the stamp', () => {
    const draft = { quiz: {}, pointers: { '0x33': 0x38, '0x39': 0x4a, '0x3D': null, '0x45': 0x32, '0x4B': 0x3c }, head: 0x32, writes: 3 };
    let s = list.createListState(draft);
    expect(s.mem).toEqual(list.INITIAL_MEMORY);
    // opening the level writes the draft once more: nothing of it may be lost
    expect(list.serializeListDraft(s)).toEqual(draft);
    s = list.createListState(JSON.parse(JSON.stringify(list.serializeListDraft(s))));
    s = answered(list.reduceList, s, [list.LIST_QUESTIONS[0]]);
    expect(s).toMatchObject({ writes: 3, aside: null, mem: { head: 0x32 } });
    expect(list.serializeListDraft(s)).toMatchObject({ pointers: draft.pointers, head: 0x32, writes: 3 });
    expect(list.createListState(list.serializeListDraft(list.createListState())).aside).toBeNull();
    // a wrong first guess and a second one take nothing away either
    let t = missed(list.reduceList, list.createListState(draft), 'path', '0x44');
    t = list.reduceList(t, { type: 'retry', id: 'path' });
    expect(t.mem).toEqual(list.INITIAL_MEMORY);
    expect(list.serializeListDraft(t)).toMatchObject({ pointers: draft.pointers, head: 0x32, writes: 3 });
    t = answered(list.reduceList, t, [list.LIST_QUESTIONS[0]]);
    expect(t).toMatchObject({ writes: 3, aside: null, mem: { head: 0x32 } });
  });

  it('DS02: the wrong turn the task asks for costs nothing once it is taken back', () => {
    let s = answered(list.reduceList, list.createListState(), list.LIST_QUESTIONS);
    s = list.reduceList(s, { type: 'write', address: 0x33, value: list.CAROL });
    expect(lostIn(s.mem).size).toBe(2);
    s = list.reduceList(s, { type: 'undo' });
    expect(s.writes).toBe(0);
    for (const [address, value] of [[0x39, 0x4a], [0x33, list.CAROL], [0x4b, null]] as const) s = list.reduceList(s, { type: 'write', address, value });
    expect(list.gradeList(s)).toMatchObject({ passed: true, stars: 3 });
    // one that is left in still counts
    let t = answered(list.reduceList, list.createListState(), list.LIST_QUESTIONS);
    for (const [address, value] of [[0x33, null], [0x39, 0x4a], [0x33, list.CAROL], [0x4b, null]] as const) t = list.reduceList(t, { type: 'write', address, value });
    expect(list.gradeList(t).stars).toBe(2);
  });
});

describe('DS03: what was done right stays done', () => {
  const play = (s: queue.QueueLevelState, ...types: readonly ('enqueue' | 'dequeue' | 'push' | 'pop')[]) => types.reduce((t, type) => queue.reduceQueueLevel(t, { type }), s);
  const ready = () => answered(queue.reduceQueueLevel, queue.createQueueState(), queue.QUEUE_QUESTIONS);
  const scripted = () => play(ready(), ...queue.QUEUE_SCRIPT.map((o) => o.op), ...queue.STACK_SCRIPT.map((o) => o.op));

  it('answers for thirteen cells come out of the engine', () => {
    expect(queue.QUEUE_QUESTIONS.map((q) => q.expected())).toEqual(['8', '4', '4', 'C D B']);
    expect(queue.QUEUE_QUESTIONS[0].prompt).toContain('13 格，F…O，头指针在第 5 格，尾指针在第 2 格');
    expect(queue.QUEUE_QUESTIONS[0].explain!()).toBe('出队 3 次，头指针从 5 走到 8。');
    expect(queue.QUEUE_QUESTIONS[1].explain!()).toBe('P 放进第 2 格、Q 放进第 3 格，尾指针停在下一个空格：第 4 格。');
    expect(queue.QUEUE_QUESTIONS[2].explain!()).toContain('13 格里有 9 个元素，还剩 4 个空格（第 4、5、6、7 格）');
  });

  it('filling the queue and emptying it afterwards, as the last step asks, still passes', () => {
    expect(queue.gradeQueueLevel(ready()).passed).toBe(false);
    let s = scripted();
    expect(queue.gradeQueueLevel(s)).toMatchObject({ passed: true, stars: 3 });
    while (queue.playerQueue(s).result.count < queue.QUEUE_CELLS) s = play(s, 'enqueue');
    while (queue.playerQueue(s).result.count > 0) s = play(s, 'dequeue');
    s = play(s, 'pop', 'push', 'push');
    expect(queue.playerQueue(s).result).toMatchObject({ head: 8, tail: 8, count: 0 });
    expect(queue.gradeQueueLevel(s)).toMatchObject({ passed: true, stars: 3 });
    const back = queue.createQueueState(JSON.parse(JSON.stringify(queue.serializeQueueDraft(s))));
    expect(queue.gradeQueueLevel(back).passed).toBe(true);
    // never done is never noted
    expect(queue.gradeQueueLevel(play(ready(), 'dequeue', 'push')).passed).toBe(false);
  });

  it('a retry lays the blocks out as the question has them', () => {
    let s = missed(queue.reduceQueueLevel, queue.createQueueState(), 'head', '7');
    s = missed(queue.reduceQueueLevel, s, 'tail', '4');
    s = missed(queue.reduceQueueLevel, s, 'stack', 'A B C');
    s = play(s, 'dequeue', 'enqueue', 'push');
    const q = queue.reduceQueueLevel(s, { type: 'retry', id: 'head' });
    expect([q.qOps, q.sOps]).toEqual([[], ['push']]);
    expect(queue.reduceQueueLevel(s, { type: 'retry', id: 'stack' }).sOps).toEqual([]);
  });

  it('drafts of the old twelve-cell ring start the queue over and keep the stack', () => {
    const old = {
      quiz: { head: { value: '7', locked: true, tries: 0 }, tail: { value: '4', locked: true, tries: 0 }, free: { value: '3', locked: true, tries: 1 }, stack: { value: 'C D B', locked: true, tries: 0 } },
      qOps: ['dequeue', 'dequeue', 'dequeue', 'enqueue', 'enqueue'],
      sOps: ['push', 'push', 'push', 'pop', 'push', 'pop', 'pop'],
    };
    const s = queue.createQueueState(old);
    expect(Object.keys(s.quiz)).toEqual(['stack']);
    // the player is told, once; a draft without work on the queue has nothing to tell
    expect(queue.outgrownQueue(old)).toMatch(/13 格/);
    for (const quiet of [queue.serializeQueueDraft(s), { quiz: { stack: old.quiz.stack }, qOps: [], sOps: old.sOps }, undefined, null, 3, { quiz: null }]) expect(queue.outgrownQueue(quiet)).toBeNull();
    expect(s).toMatchObject({ qOps: [], queueDone: false, stackDone: true });
    expect(queue.gradeQueueLevel(answered(queue.reduceQueueLevel, s, queue.QUEUE_QUESTIONS.slice(0, 3))).passed).toBe(false);
    for (const bad of [{ cells: 13, qOps: [1] }, { cells: '13', quiz: null }, { cells: 12, queueDone: true, sOps: 'x' }]) expect(queue.createQueueState(bad)).toEqual(queue.createQueueState());
  });
});
