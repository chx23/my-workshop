import { describe, expect, it } from 'vitest';
import { addressOf, entryAt, formulaText, offsetOf, unfoldTrace, type ArraySpec } from '../../src/worlds/algo/engine/arrays.ts';
import { isSorted, mergeSources, mergeTrace } from '../../src/worlds/algo/engine/files.ts';
import { compactCount, growthRatio, growthTable, humanTime, maxNWithin, steps } from '../../src/worlds/algo/engine/growth.ts';
import { bucketOf, collisionCount, firstLikelyCollision, hashTrace, noCollisionProbability } from '../../src/worlds/algo/engine/hashing.ts';
import { buildMemory, hex, listAddresses, parseAddress, traverseTrace, unreachable, writeCell } from '../../src/worlds/algo/engine/linkedList.ts';
import { loopTrace } from '../../src/worlds/algo/engine/loops.ts';
import { FACTORIAL, FIBONACCI, MYSTERY, RUNAWAY, TEST1, TEST2, recursionTrace, stackAt } from '../../src/worlds/algo/engine/recursion.ts';
import { binaryTrace, binaryWorstCase, makeShelf, middleOf, sequentialAverage, sequentialTrace } from '../../src/worlds/algo/engine/search.ts';
import { insertByHand, insertPositions, insertionTrace, insertionWorst } from '../../src/worlds/algo/engine/sort.ts';
import { courseQueue, dequeue, emptyQueue, emptyStack, enqueue, queueContents, queueTrace, stackTrace } from '../../src/worlds/algo/engine/stackQueue.ts';
import { clampCursor, collect, eventsOf } from '../../src/worlds/algo/engine/steps.ts';
import { COURSE_TREE, parentIndex, siblingIndex, slotProblems, traversal, treeToSlots } from '../../src/worlds/algo/engine/tree.ts';

describe('step stream', () => {
  it('collects events and the return value; guards runaway generators', () => {
    function* g() {
      yield { kind: 'missing' as const, comparisons: 0, note: '' };
      return 7;
    }
    const t = collect(g());
    expect(t.events).toHaveLength(1);
    expect(t.result).toBe(7);
    function* forever() {
      for (;;) yield { kind: 'missing' as const, comparisons: 0, note: '' };
    }
    expect(() => collect(forever(), 50)).toThrow(/step limit/);
    expect(clampCursor(99, 5)).toBe(5);
    expect(clampCursor(-3, 5)).toBe(0);
    expect(clampCursor(Number.NaN, 5)).toBe(0);
  });
});

describe('searching (slides Ch4 p.67, 84–95)', () => {
  const names = ['Alice', 'Bill', 'Carol', 'David', 'Evelyn', 'Fred', 'George'];
  const rank = (s: string) => s.charCodeAt(0);

  it('binary search picks the slides\' middle entry: Search Bill finds David then Bill', () => {
    const list = names.map(rank);
    const t = binaryTrace(list, rank('Bill'));
    const probes = eventsOf(t.events, 'probe').map((p) => names[p.index]);
    expect(probes).toEqual(['David', 'Bill']);
    expect(t.result).toEqual({ found: true, index: 1, comparisons: 2 });
  });

  it('Search David in Alice, Carol, Evelyn, Fred, George probes Evelyn, then Carol, then fails', () => {
    const five = ['Alice', 'Carol', 'Evelyn', 'Fred', 'George'];
    const t = binaryTrace(five.map(rank), rank('David'));
    expect(eventsOf(t.events, 'probe').map((p) => five[p.index])).toEqual(['Evelyn', 'Carol']);
    expect(t.result.found).toBe(false);
    expect(t.events.at(-1)?.kind).toBe('missing');
  });

  it('middle of an even portion is the first entry of its second half', () => {
    expect(middleOf(0, 5)).toBe(3);
    expect(middleOf(0, 6)).toBe(3);
    expect(middleOf(4, 4)).toBe(4);
  });

  it('30,000 records: at most 15 comparisons for binary search, 15,000 on average sequentially', () => {
    expect(binaryWorstCase(30000)).toBe(15);
    const shelf = makeShelf(30000);
    expect(isSorted(shelf)).toBe(true);
    expect(new Set(shelf).size).toBe(30000);
    let worst = 0;
    for (let i = 0; i < shelf.length; i += 1) worst = Math.max(worst, binaryTrace(shelf, shelf[i]).result.comparisons);
    expect(worst).toBe(15);
    expect(binaryTrace(shelf, shelf[0] - 1).result.comparisons).toBeLessThanOrEqual(15);
    expect(Math.floor(sequentialAverage(30000))).toBe(15000);
    expect(binaryWorstCase(1)).toBe(1);
    expect(binaryWorstCase(0)).toBe(0);
    expect(binaryWorstCase(7)).toBe(3);
  });

  it('sequential search on a sorted list stops at the first entry not smaller than the target', () => {
    const list = [3, 8, 12, 20, 31];
    expect(sequentialTrace(list, 20).result).toEqual({ found: true, index: 3, comparisons: 4 });
    const miss = sequentialTrace(list, 13);
    expect(miss.result).toEqual({ found: false, index: -1, comparisons: 4 });
    expect(sequentialTrace(list, 99).result.comparisons).toBe(5);
    expect(sequentialTrace([], 1).result.found).toBe(false);
  });
});

describe('insertion sort (slides Ch4 p.68–72, 96)', () => {
  it('produces per-pass states and counts comparisons the course way', () => {
    const t = insertionTrace([5, 2, 4, 6, 1, 3]);
    const passes = eventsOf(t.events, 'pass').map((p) => p.array.join(''));
    expect(passes).toEqual(['254613', '245613', '245613', '124563', '123456']);
    expect(t.result.sorted).toEqual([1, 2, 3, 4, 5, 6]);
    expect(insertPositions([5, 2, 4, 6, 1, 3])).toEqual([0, 1, 3, 0, 2]);
  });

  it('best case n−1 comparisons, worst case n(n−1)/2', () => {
    expect(insertionTrace([1, 2, 3, 4, 5, 6, 7]).result.comparisons).toBe(6);
    expect(insertionTrace([7, 6, 5, 4, 3, 2, 1]).result.comparisons).toBe(insertionWorst(7));
    expect(insertionTrace([7, 6, 5, 4, 3, 2, 1]).result.swaps).toBe(21);
  });

  it('insertByHand moves exactly one card inside the sorted prefix', () => {
    expect(insertByHand([2, 5, 4], 2, 1)).toEqual([2, 4, 5]);
    expect(insertByHand([2, 5, 4], 2, 3)).toBeNull();
    expect(insertByHand([2, 5, 4], 0, 0)).toBeNull();
  });
});

describe('recursion with explicit call frames (Brookshear Ch5 problems 31, 34; slides p.79, 83)', () => {
  it('Test1 prints before recursing: 1 2 3 4; Test2 prints after: 4 3 2 1', () => {
    const t1 = recursionTrace(TEST1);
    const t2 = recursionTrace(TEST2);
    expect(t1.result.output).toEqual([1, 2, 3, 4]);
    expect(t2.result.output).toEqual([4, 3, 2, 1]);
    expect(t1.result.maxFrames).toBe(5);
    expect(t2.result.calls).toBe(5);
    // Test2 prints only while the stack unwinds: every print comes after the deepest call.
    const deepest = t2.events.findIndex((e) => e.kind === 'call' && e.depth === 4);
    expect(t2.events.findIndex((e) => e.kind === 'print')).toBeGreaterThan(deepest);
  });

  it('MysteryPrint(3) prints 3 1 0 2 4', () => {
    expect(recursionTrace(MYSTERY).result.output).toEqual([3, 1, 0, 2, 4]);
  });

  it('factorial and fibonacci return values and frame counts', () => {
    const f = recursionTrace(FACTORIAL);
    expect(f.result.value).toBe(24);
    expect(f.result.maxFrames).toBe(5);
    expect(recursionTrace(FACTORIAL, 0).result.value).toBe(1);
    const fib = recursionTrace(FIBONACCI);
    expect(fib.result.value).toBe(3);
    expect(fib.result.calls).toBe(9);
    expect(recursionTrace(FIBONACCI, 6).result.value).toBe(8);
  });

  it('calls and returns are balanced; stackAt rebuilds the frame tower at any cursor', () => {
    const t = recursionTrace(TEST1);
    expect(eventsOf(t.events, 'call')).toHaveLength(eventsOf(t.events, 'return').length);
    const deepest = t.events.findIndex((e) => e.kind === 'call' && e.depth === 4) + 1;
    expect(stackAt(t.events, deepest).map((f) => f.arg)).toEqual([1, 2, 3, 4, 5]);
    expect(stackAt(t.events, t.events.length)).toEqual([]);
  });

  it('a recursion that never reaches its base case overflows instead of hanging', () => {
    const t = recursionTrace(RUNAWAY);
    expect(t.result.overflow).toBe(true);
    expect(t.events.at(-1)?.kind).toBe('overflow');
  });
});

describe('loops (slides Ch4 p.63–64; Brookshear Ch5 problem 28)', () => {
  it('while (Count not 7) with Count += 3 from 1 runs its body twice', () => {
    const r = loopTrace({ kind: 'while', init: 1, op: 'not', limit: 7, step: 3 }).result;
    expect(r).toEqual({ printed: [1, 4], bodyRuns: 2, halted: true });
  });
  it('changing the test to (Count not 6) never stops', () => {
    expect(loopTrace({ kind: 'while', init: 1, op: 'not', limit: 6, step: 3 }).result.halted).toBe(false);
  });
  it('a repeat loop runs its body at least once, a while loop may run it zero times', () => {
    expect(loopTrace({ kind: 'while', init: 9, op: '<', limit: 7, step: 1 }).result.bodyRuns).toBe(0);
    expect(loopTrace({ kind: 'repeat', init: 9, op: '>=', limit: 7, step: 1 }).result.bodyRuns).toBe(1);
    expect(loopTrace({ kind: 'repeat', init: 1, op: '=', limit: 7, step: 3 }).result.printed).toEqual([1, 4]);
  });
});

describe('growth functions (slides Ch4 p.94–97)', () => {
  it('fills the growth table', () => {
    const [row] = growthTable([16]);
    expect(row.values).toEqual({ logn: 4, n: 16, nlogn: 64, n2: 256, exp: 65536 });
    expect(steps('nlogn', 1)).toBe(0);
  });
  it('largest n solvable within a budget of 10^6 steps', () => {
    expect(maxNWithin('n', 1e6)).toBe(1e6);
    expect(maxNWithin('n2', 1e6)).toBe(1000);
    expect(maxNWithin('exp', 1e6)).toBe(19);
    const nl = maxNWithin('nlogn', 1e6);
    expect(steps('nlogn', nl)).toBeLessThanOrEqual(1e6);
    expect(steps('nlogn', nl + 1)).toBeGreaterThan(1e6);
  });
  it('ratios and formatting', () => {
    expect(growthRatio('exp', 16, 32)).toBe(65536);
    expect(growthRatio('n2', 1000, 2000)).toBe(4);
    expect(humanTime(150, 1)).toBe('2.5 分钟');
    expect(compactCount(65536)).toBe('6.55万');
  });
});

describe('2-D array address mapping (slides Ch7 p.16–20)', () => {
  const row: ArraySpec = { base: 100, rows: 4, cols: 5, order: 'row' };
  const col: ArraySpec = { ...row, order: 'column' };
  it('row major: x + c(i−1) + (j−1)', () => {
    expect(addressOf(row, 1, 1)).toBe(100);
    expect(addressOf(row, 3, 4)).toBe(113);
    expect(addressOf(row, 4, 5)).toBe(119);
    expect(formulaText(row, 3, 4)).toBe('100 + 5 × (3 − 1) + (4 − 1) = 113');
  });
  it('column major: x + r(j−1) + (i−1)', () => {
    expect(addressOf(col, 3, 4)).toBe(114);
    expect(addressOf(col, 4, 1)).toBe(103);
  });
  it('entries larger than one cell and the reverse mapping', () => {
    const wide = { ...row, size: 2 };
    expect(addressOf(wide, 2, 1)).toBe(110);
    expect(entryAt(wide, 110)).toEqual({ i: 2, j: 1 });
    expect(entryAt(wide, 111)).toBeNull();
    expect(entryAt(row, 117)).toEqual({ i: 4, j: 3 });
    expect(entryAt(col, 117)).toEqual({ i: 2, j: 5 });
    expect(entryAt(row, 120)).toBeNull();
    expect(() => offsetOf(row, 5, 1)).toThrow(RangeError);
  });
  it('unfold yields every entry once, in memory order', () => {
    const t = unfoldTrace(col);
    expect(t.events).toHaveLength(20);
    expect(eventsOf(t.events, 'place').map((p) => p.address)).toEqual(Array.from({ length: 20 }, (_, k) => 100 + k));
    expect(eventsOf(t.events, 'place')[1]).toMatchObject({ i: 2, j: 1 });
  });
});

describe('linked list in hex memory (slides Ch7 p.29–34)', () => {
  const mem = buildMemory(0x30, 32, [
    { address: 0x44, name: 'Alice', next: 0x32 },
    { address: 0x32, name: 'Bill', next: 0x4a },
    { address: 0x4a, name: 'David', next: null },
  ], 0x44);
  it('traverses from the head pointer to NIL', () => {
    const t = traverseTrace(mem);
    expect(t.result).toEqual({ names: ['Alice', 'Bill', 'David'], ok: true });
    expect(listAddresses(mem)).toEqual([0x44, 0x32, 0x4a]);
    expect(hex(0x4a)).toBe('0x4A');
    expect(parseAddress('0x3c')).toBe(0x3c);
    expect(parseAddress('nil')).toBeNull();
    expect(parseAddress('zz')).toBeUndefined();
  });
  it('inserting needs the new pointer written before the old one is overwritten', () => {
    let m = writeCell(writeCell(mem, 0x3a, 'Carol'), 0x3b, 0x4a); // new node points at David
    m = writeCell(m, 0x33, 0x3a); // Bill now points at Carol
    expect(traverseTrace(m).result.names).toEqual(['Alice', 'Bill', 'Carol', 'David']);
    // Wrong order: Bill → Carol first, while Carol's pointer is still empty (NIL): David is lost.
    const lost = writeCell(writeCell(writeCell(mem, 0x3a, 'Carol'), 0x3b, null), 0x33, 0x3a);
    expect(traverseTrace(lost).result.names).toEqual(['Alice', 'Bill', 'Carol']);
    expect(unreachable(lost, [0x44, 0x32, 0x4a, 0x3a])).toEqual([0x4a]);
  });
  it('deleting skips the node; cycles and bad pointers are reported', () => {
    expect(traverseTrace(writeCell(mem, 0x45, 0x4a)).result.names).toEqual(['Alice', 'David']);
    const cyc = traverseTrace(writeCell(mem, 0x4b, 0x44));
    expect(cyc.result.ok).toBe(false);
    expect(cyc.events.at(-1)).toMatchObject({ kind: 'broken', reason: 'cycle' });
    const bad = traverseTrace(writeCell(mem, 0x33, 0x31));
    expect(bad.events.at(-1)).toMatchObject({ kind: 'broken', reason: 'bad-pointer' });
  });
});

describe('stack and circular queue (slides Ch7 p.38–52)', () => {
  it('a stack pops in reverse order', () => {
    const t = stackTrace(emptyStack(4), [{ op: 'push', value: 'A' }, { op: 'push', value: 'B' }, { op: 'push', value: 'C' }, { op: 'pop' }, { op: 'push', value: 'D' }, { op: 'pop' }, { op: 'pop' }]);
    expect(t.result.popped).toEqual(['C', 'D', 'B']);
    expect(t.result.state.top).toBe(1);
    const full = stackTrace(emptyStack(1), [{ op: 'push', value: 'A' }, { op: 'push', value: 'B' }, { op: 'pop' }, { op: 'pop' }]);
    expect(eventsOf(full.events, 'push').map((e) => e.ok)).toEqual([true, false]);
    expect(full.result.popped).toEqual(['A']);
  });
  it('the slides\' F…O queue: 13 cells, head 5, tail 2; pointers wrap around the block', () => {
    const q = courseQueue();
    // read off slide p.51, top to bottom
    expect(q.cells.map((c) => c ?? '.').join('')).toBe('NO...FGHIJKLM');
    expect([q.head, q.tail, q.count]).toEqual([5, 2, 10]);
    expect(queueContents(q).join('')).toBe('FGHIJKLMNO');
    const t = queueTrace(q, [{ op: 'dequeue' }, { op: 'dequeue' }, { op: 'dequeue' }, { op: 'enqueue', value: 'P' }, { op: 'enqueue', value: 'Q' }]);
    expect(t.result.head).toBe(8);
    expect(t.result.tail).toBe(4);
    expect(queueContents(t.result).join('')).toBe('IJKLMNOPQ');
    expect(t.result.cells.flatMap((c, i) => (c === null ? [i] : []))).toEqual([4, 5, 6, 7]);
    const wrap = queueTrace(q, [{ op: 'enqueue', value: 'P' }, { op: 'enqueue', value: 'Q' }, { op: 'enqueue', value: 'R' }, { op: 'enqueue', value: 'S' }]);
    expect(wrap.result.count).toBe(13);
    expect(wrap.result.tail).toBe(wrap.result.head);
    expect(eventsOf(wrap.events, 'enqueue').map((e) => e.ok)).toEqual([true, true, true, false]);
  });
  it('an empty queue cannot dequeue; tail wraps from the last cell to cell 0', () => {
    expect(dequeue(emptyQueue(3)).value).toBeNull();
    let q = emptyQueue(3);
    q = enqueue(q, 'A').state;
    q = enqueue(q, 'B').state;
    q = dequeue(q).state;
    q = enqueue(q, 'C').state;
    expect(q.tail).toBe(0);
    expect(queueContents(q)).toEqual(['B', 'C']);
  });
});

describe('binary tree in an array (slides Ch7 p.57–60)', () => {
  it('stores the slides\' tree at 2i / 2i+1', () => {
    expect(treeToSlots(COURSE_TREE)).toEqual([null, 'A', 'B', 'C', 'D', 'E', null, 'F']);
  });
  it('parent ⌊i/2⌋ and sibling i±1 as in the slides', () => {
    expect([parentIndex(4), parentIndex(5), parentIndex(7)]).toEqual([2, 2, 3]);
    expect([siblingIndex(4), siblingIndex(5), siblingIndex(7)]).toEqual([5, 4, 6]);
  });
  it('traversals read off the slot array', () => {
    const s = treeToSlots(COURSE_TREE);
    expect(traversal(s, 'pre').join('')).toBe('ABDECF');
    expect(traversal(s, 'in').join('')).toBe('DBEACF');
    expect(traversal(s, 'post').join('')).toBe('DEBFCA');
  });
  it('flags orphans and duplicates', () => {
    expect(slotProblems([null, 'A', null, 'C', 'D'])).toEqual(['第 4 格的 D 没有父节点（第 2 格是空的）']);
    expect(slotProblems([null, 'A', 'A'])).toEqual(['A 出现了两次']);
  });
});

describe('sequential file merge (slides Ch8 p.30)', () => {
  it('merges B D with A C E F into A B C D E F', () => {
    const t = mergeTrace([2, 4], [1, 3, 5, 6]);
    expect(t.result.output).toEqual([1, 2, 3, 4, 5, 6]);
    expect(t.result.comparisons).toBe(4);
    expect(mergeSources([2, 4], [1, 3, 5, 6])).toEqual([1, 0, 1, 0, 1, 1]);
  });
  it('ties take file 1 first; an empty file is just copied', () => {
    expect(mergeSources([3], [3])).toEqual([0, 1]);
    expect(mergeTrace([], [1, 2]).result).toEqual({ output: [1, 2], comparisons: 0 });
  });
});

describe('hashing (slides Ch8 p.42–49)', () => {
  it('14, 54 and 94 all land in bucket 14 of 40', () => {
    expect([14, 54, 94].map((k) => bucketOf(k, 40))).toEqual([14, 14, 14]);
    expect([54, 94, 14].map((k) => bucketOf(k, 41))).toEqual([13, 12, 14]);
  });
  it('keys that are multiples of 5 bunch up with 40 buckets but spread with 41', () => {
    const keys = [80, 85, 90, 95, 100, 105, 110, 115, 120];
    expect(hashTrace(keys, 40).events.map((e) => (e.kind === 'hash' ? e.bucket : -1))).toEqual([0, 5, 10, 15, 20, 25, 30, 35, 0]);
    expect(collisionCount(keys, 40)).toBe(1);
    expect(collisionCount(keys, 41)).toBe(0);
    expect(hashTrace(keys, 40).result.longest).toBe(2);
  });
  it('the birthday effect: 8 records in 41 buckets collide with probability above 1/2', () => {
    expect(noCollisionProbability(41, 8)).toBeCloseTo(0.482, 3);
    expect(firstLikelyCollision(41)).toBe(8);
    expect(firstLikelyCollision(365)).toBe(23);
    expect(noCollisionProbability(3, 4)).toBe(0);
    expect(bucketOf(-1, 40)).toBe(39);
  });
});
