import type { ChapterRelic } from '../../../platform/contracts.ts';
import { hashTrace } from '../engine/hashing.ts';
import { insertionTrace } from '../engine/sort.ts';
import { STUDENTS, studentOf } from '../engine/students.ts';
import { KEYS, type HashState } from './hashRuntime.ts';
import { mergedKeys, type MergeState } from './mergeRuntime.ts';
import { playerStack, type QueueLevelState } from './queueRuntime.ts';
import { classCounts, type SearchState } from './searchRuntime.ts';
import { SORT_DATA, sortFinished, type SortState } from './sortRuntime.ts';
import type { TreeState } from './treeRuntime.ts';

/** The same eight records, counted three ways: one person looked for twice, and the sort. */
export interface Counted {
  /** Who was looked for. */
  readonly goal: number;
  readonly scan: number;
  readonly half: number;
  readonly sort: number;
  /** Done by the player, as opposed to worked out by the engine for an example. */
  readonly searched: boolean;
  readonly sorted: boolean;
}
export function countedBy(search: SearchState, sort: SortState | undefined): Counted {
  const { own, ...counts } = classCounts(search);
  return { ...counts, searched: own, sort: insertionTrace(SORT_DATA).result.comparisons, sorted: sort !== undefined && sortFinished(sort) };
}

export function countsRelic(acts: readonly unknown[]): ChapterRelic | null {
  const search = acts[1] as SearchState | undefined;
  if (!search) return null;
  const c = countedBy(search, acts[2] as SortState | undefined);
  return {
    kind: 'counts',
    data: { n: STUDENTS.length, counts: [{ name: '一张张翻', compares: c.scan }, { name: '从中间翻', compares: c.half }, { name: '插入排序', compares: c.sort }] },
    caption: `找 ${c.goal} 号${studentOf(c.goal).name}：一张张翻 ${c.scan} 次，从中间翻 ${c.half} 次；${STUDENTS.length} 张插入排序 ${c.sort} 次`,
  };
}

/** A = 1, B = 2 …: the number on every letter block. */
export const letterNumber = (c: string): number => c.charCodeAt(0) - 64;

/** What the player left standing in the glass well, bottom first. */
export function wellRelic(acts: readonly unknown[]): ChapterRelic | null {
  const last = acts[1] as QueueLevelState | undefined;
  if (!last) return null;
  const left = playerStack(last).result.state.cells.filter((c): c is string => c !== null);
  return {
    kind: 'well',
    data: { items: left.map(letterNumber) },
    caption: left.length ? `栈里从下到上还压着 ${left.map((c) => `${c}（${letterNumber(c)}）`).join('、')}` : '栈已经空了',
  };
}

/** The player's cells as they lie. The slides count cells from 1, the relic from 0. */
export function treeRelic(acts: readonly unknown[]): ChapterRelic | null {
  const last = acts[2] as TreeState | undefined;
  if (!last) return null;
  const slots = last.slots.slice(1);
  return {
    kind: 'arrayTree',
    data: { slots: slots.map((l) => (l === null ? null : letterNumber(l))) },
    caption: `${slots.length} 格数组里的一棵树，${slots.filter(Boolean).length} 个节点，一根指针也没用`,
  };
}

/** Everything that went into the buckets: the twelve keys and the file the player merged. */
export const filedKeys = (merge: MergeState): readonly number[] => [...KEYS, ...mergedKeys(merge)];

export function bucketsRelic(acts: readonly unknown[]): ChapterRelic | null {
  const merge = acts[0] as MergeState | undefined;
  const last = acts[1] as HashState | undefined;
  if (!merge || !last) return null;
  const { buckets, longest } = hashTrace(filedKeys(merge), last.size).result;
  return {
    kind: 'buckets',
    data: { buckets },
    caption: `${filedKeys(merge).length} 条记录分进 ${buckets.length} 个桶，最挤的一个有 ${longest} 条`,
  };
}
