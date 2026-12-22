import { bucketOf, hashTrace } from '../../../worlds/algo/engine/hashing.ts';
import { eventsOf } from '../../../worlds/algo/engine/steps.ts';
import { BLOCKS, Drive, SECTORS, trackOf } from './drive.ts';
import { PEOPLE, PER_BLOCK, type Person } from './people.ts';

/**
 * Three ways to put the same records on the same disk (slides Ch8 p26–50): a sequential file, a
 * sequential file with an index, and a hashed file. Nothing is looked up behind the disk's back:
 * every search reads blocks through the drive and knows only what it has read.
 */
export const ORGS = ['sequence', 'index', 'hash'] as const;
export type Org = (typeof ORGS)[number];
export const ORG_NAME: Readonly<Record<Org, string>> = { sequence: '顺序文件', index: '索引文件', hash: '哈希文件' };
export const INDEXES = ['partial', 'dense'] as const;
export type IndexKind = (typeof INDEXES)[number];
export const INDEX_NAME: Readonly<Record<IndexKind, string>> = { partial: '每段一项', dense: '每人一项' };

export interface Plan {
  readonly org: Org;
  /** First track of the main file or of the buckets. */
  readonly main: number;
  readonly index: IndexKind;
  readonly indexTrack: number;
  readonly buckets: number;
}

export interface Entry {
  /** Last student number of the segment (slides p34). In a dense index a segment is one person. */
  readonly last: number;
  readonly block: number;
}
export type Cell =
  | { readonly kind: 'data'; readonly people: readonly Person[] }
  | { readonly kind: 'index'; readonly entries: readonly Entry[] }
  | { readonly kind: 'bucket' | 'overflow'; readonly no: number; readonly people: readonly Person[]; readonly next: number | null }
  | { readonly kind: 'log' };

/** An entry takes 32 bytes, so a block of 512 bytes holds sixteen. */
export const PER_INDEX_BLOCK = 16;
/** A partial index has one entry for this many blocks: half a track. */
export const SEGMENT = 5;

interface Area {
  readonly first: number;
  readonly count: number;
}
/** What the system knows about a file before it reads anything: where it lies and how long it is. */
export interface File {
  readonly plan: Plan;
  readonly main: Area;
  readonly index: Area;
  readonly overflow: Area;
  /** Everything in its place, as it would be written. */
  readonly cells: readonly (Cell | null)[];
  /** Blocks that did not fit on the disk. */
  readonly spill: number;
  /** Blocks that were written over by something that came later. */
  readonly clash: readonly number[];
}

const chunk = <T,>(xs: readonly T[], n: number): T[][] => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

/** Buckets first, then one overflow block after another as they are needed (slides p50). */
function hashed(buckets: number, first: number): Cell[] {
  const home = Array.from({ length: buckets }, (_, no) => ({ kind: 'bucket' as const, no, people: [] as Person[], next: null as number | null }));
  const cells: { kind: 'bucket' | 'overflow'; no: number; people: Person[]; next: number | null }[] = [...home];
  const tail = [...cells];
  for (const e of eventsOf(hashTrace(PEOPLE.map((p) => p.id), buckets).events, 'hash')) {
    if (tail[e.bucket].people.length === PER_BLOCK) {
      const more = { kind: 'overflow' as const, no: e.bucket, people: [] as Person[], next: null };
      tail[e.bucket].next = first + cells.length;
      cells.push(more);
      tail[e.bucket] = more;
    }
    tail[e.bucket].people.push(PEOPLE.find((p) => p.id === e.key)!);
  }
  return cells;
}

export function build(plan: Plan): File {
  const surface: (Cell | null)[] = Array.from({ length: BLOCKS }, () => null);
  const clash: number[] = [];
  let spill = 0;
  const put = (first: number, cells: readonly Cell[]) => {
    cells.forEach((c, i) => {
      const at = first + i;
      if (at >= BLOCKS) spill += 1;
      else {
        if (surface[at]) clash.push(at);
        surface[at] = c;
      }
    });
    return { first, count: cells.length };
  };
  const start = plan.main * SECTORS;
  if (plan.org === 'hash') {
    const cells = hashed(plan.buckets, start);
    put(start, cells);
    const main = { first: start, count: plan.buckets };
    return { plan, main, index: { first: 0, count: 0 }, overflow: { first: start + plan.buckets, count: cells.length - plan.buckets }, cells: surface, spill, clash };
  }
  const data = chunk(PEOPLE, PER_BLOCK).map((people): Cell => ({ kind: 'data', people }));
  const main = put(start, data);
  const none = { first: 0, count: 0 };
  if (plan.org === 'sequence') return { plan, main, index: none, overflow: none, cells: surface, spill, clash };
  const entries: Entry[] =
    plan.index === 'dense'
      ? PEOPLE.map((p, i) => ({ last: p.id, block: start + Math.floor(i / PER_BLOCK) }))
      : chunk(PEOPLE, PER_BLOCK * SEGMENT).map((segment, i) => ({ last: segment[segment.length - 1].id, block: start + i * SEGMENT }));
  const index = put(plan.indexTrack * SECTORS, chunk(entries, PER_INDEX_BLOCK).map((part): Cell => ({ kind: 'index', entries: part })));
  return { plan, main, index, overflow: none, cells: surface, spill, clash };
}

/* ---------------- looking things up ---------------- */

/** The index as it stands in main memory once the file is open. */
export type Memory = readonly Entry[] | null;

const blocksOf = ({ first, count }: Area) => Array.from({ length: Math.max(0, Math.min(count, BLOCKS - first)) }, (_, i) => first + i);

/** Opening an indexed file moves its index into main memory (slides p33). Other files need nothing. */
export function open(drive: Drive<Cell>, file: File): Memory {
  if (file.plan.org !== 'index') return null;
  return blocksOf(file.index).flatMap((b) => {
    const cell = drive.read(b, 'index');
    return cell?.kind === 'index' ? cell.entries : [];
  });
}

const dataOf = (cell: Cell | null) => (cell?.kind === 'data' ? cell.people : null);

export function find(drive: Drive<Cell>, file: File, id: number, memory: Memory): Person | null {
  const { org } = file.plan;
  if (org === 'hash') {
    let at: number | null = file.main.first + bucketOf(id, file.plan.buckets);
    for (let what: 'bucket' | 'overflow' = 'bucket'; at !== null && at < BLOCKS; what = 'overflow') {
      const cell: Cell | null = drive.read(at, what);
      if (cell?.kind !== 'bucket' && cell?.kind !== 'overflow') return null;
      const hit = cell.people.find((p) => p.id === id);
      if (hit) return hit;
      at = cell.next;
    }
    return null;
  }
  const known = org === 'index' ? (memory ?? open(drive, file)) : null;
  const from = known ? known.find((e) => e.last >= id)?.block : file.main.first;
  if (from === undefined) return null;
  // sorted by student number: read on until the number is there or has been passed
  for (let at = from; at < Math.min(BLOCKS, file.main.first + file.main.count); at += 1) {
    const people = dataOf(drive.read(at, 'data'));
    const hit = people?.find((p) => p.id === id);
    if (hit) return hit;
    if (people?.some((p) => p.id > id)) return null;
  }
  return null;
}

/** Everybody with a number from `lo` to `hi`, in order. */
export function findRange(drive: Drive<Cell>, file: File, lo: number, hi: number, memory: Memory): readonly Person[] {
  const got: Person[] = [];
  const take = (people: readonly Person[]) => got.push(...people.filter((p) => p.id >= lo && p.id <= hi));
  if (file.plan.org === 'hash') {
    // every number of the range has a bucket of its own to look into; visit each bucket once, in the order they lie
    const wanted = new Set<number>();
    for (let id = lo; id <= hi && wanted.size < file.plan.buckets; id += 1) wanted.add(file.main.first + bucketOf(id, file.plan.buckets));
    for (let what: 'bucket' | 'overflow' = 'bucket'; wanted.size; what = 'overflow') {
      const round = [...wanted].filter((b) => b < BLOCKS).sort((a, b) => a - b);
      wanted.clear();
      for (const at of round) {
        const cell = drive.read(at, what);
        if (cell?.kind !== 'bucket' && cell?.kind !== 'overflow') continue;
        take(cell.people);
        if (cell.next !== null) wanted.add(cell.next);
      }
    }
    return got.sort((a, b) => a.id - b.id);
  }
  const known = file.plan.org === 'index' ? (memory ?? open(drive, file)) : null;
  const from = known ? known.find((e) => e.last >= lo)?.block : file.main.first;
  if (from === undefined) return got;
  for (let at = from; at < Math.min(BLOCKS, file.main.first + file.main.count); at += 1) {
    const people = dataOf(drive.read(at, 'data'));
    if (!people) continue;
    take(people);
    if (people.some((p) => p.id > hi)) break;
  }
  return got;
}

/** Every record of the file changed in one go: a track is read in one turn and written back in the next. */
export function updateAll(drive: Drive<Cell>, file: File, change: (p: Person) => Person): void {
  const all = [...blocksOf(file.main).map((b) => [b, file.plan.org === 'hash' ? 'bucket' : 'data'] as const), ...blocksOf(file.overflow).map((b) => [b, 'overflow'] as const)];
  for (let i = 0; i < all.length; ) {
    const track = trackOf(all[i][0]);
    const part = all.slice(i).filter(([b]) => trackOf(b) === track);
    const cells = part.map(([b, what]) => drive.read(b, what));
    part.forEach(([b, what], k) => {
      const cell = cells[k];
      if (cell && 'people' in cell) drive.write(b, { ...cell, people: cell.people.map(change) }, what);
    });
    i += part.length;
  }
}

/** A fresh drive with this file on it: arm on track 0, start of the turn under the head. */
export const mount = (file: File): Drive<Cell> => new Drive<Cell>([...file.cells]);

/* ---------------- the first act: a file in pieces ---------------- */

/** A file may lie scattered over the disk (slides p29). Which block holds which piece comes from one fixed shuffle. */
const SHUFFLED: readonly number[] = (() => {
  const all = Array.from({ length: BLOCKS }, (_, i) => i);
  let x = 1595;
  for (let i = BLOCKS - 1; i > 0; i -= 1) {
    x = (x * 16_807) % 2_147_483_647;
    const j = x % (i + 1);
    [all[i], all[j]] = [all[j], all[i]];
  }
  return all;
})();
export const pieceAt = (i: number): number => SHUFFLED[i];
export const homeOf = (id: number): number => pieceAt(Math.floor(PEOPLE.findIndex((p) => p.id === id) / PER_BLOCK));
export function scattered(): (Cell | null)[] {
  const surface: (Cell | null)[] = Array.from({ length: BLOCKS }, () => null);
  chunk(PEOPLE, PER_BLOCK).forEach((people, i) => (surface[pieceAt(i)] = { kind: 'data', people }));
  return surface;
}
