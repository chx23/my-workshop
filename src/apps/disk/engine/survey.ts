import { billOf } from './drive.ts';
import { bucketOf } from '../../../worlds/algo/engine/hashing.ts';
import { build, find, mount, open, type Plan } from './files.ts';
import { PEOPLE } from './people.ts';

export interface Survey {
  /** Blocks read for one person, on average over the whole class. The index is already in memory. */
  readonly reads: number;
  readonly time: number;
  readonly most: number;
  /** Who needs the most reads; the last one of them. */
  readonly worst: number;
  /** Most people in one bucket, and how many buckets hold anybody. */
  readonly longest: number;
  readonly used: number;
  readonly overflow: number;
}

const known = new Map<string, Survey>();
/** Looks up everybody once, each time from the same start. */
export function survey(plan: Plan): Survey {
  const key = [plan.org, plan.main, plan.index, plan.indexTrack, plan.buckets].join();
  let s = known.get(key);
  if (s) return s;
  const file = build(plan);
  const memory = open(mount(file), file);
  let reads = 0, time = 0, most = 0, worst: number = PEOPLE[0].id;
  for (const p of PEOPLE) {
    const drive = mount(file);
    find(drive, file, p.id, memory);
    const bill = billOf(drive.ops);
    reads += bill.reads;
    time += bill.total;
    if (bill.reads >= most) (most = bill.reads), (worst = p.id);
  }
  const heads = new Map<number, number>();
  for (const p of PEOPLE) heads.set(bucketOf(p.id, plan.buckets), (heads.get(bucketOf(p.id, plan.buckets)) ?? 0) + 1);
  known.set(key, (s = { reads: reads / PEOPLE.length, time: time / PEOPLE.length, most, worst, longest: Math.max(...heads.values()), used: heads.size, overflow: file.overflow.count }));
  return s;
}
