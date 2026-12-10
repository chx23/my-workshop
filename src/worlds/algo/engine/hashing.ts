import { collect, type StepEvent } from './steps.ts';

/**
 * Hashing with the division method (slides Ch8 p.37–50): the bucket of a key is the
 * remainder of key ÷ number of buckets. A collision is an insertion into a bucket that
 * already holds a record. With an even hash function and b buckets, the chance that the
 * first k records all land in different buckets is (b/b)·((b−1)/b)·…·((b−k+1)/b) — the
 * slides' 41-bucket example gives 0.482 for k = 8, the "birthday" effect.
 */

export const bucketOf = (key: number, buckets: number): number => ((Math.trunc(key) % buckets) + buckets) % buckets;

export interface HashResult {
  readonly buckets: readonly (readonly number[])[];
  readonly collisions: number;
  /** Most records in one bucket. */
  readonly longest: number;
  readonly used: number;
}

export function* hashInsert(keys: readonly number[], buckets: number): Generator<StepEvent, HashResult, void> {
  if (!Number.isInteger(buckets) || buckets < 1) throw new RangeError('need at least one bucket');
  const table: number[][] = Array.from({ length: buckets }, () => []);
  let collisions = 0;
  for (const key of keys) {
    const b = bucketOf(key, buckets);
    const collision = table[b].length > 0;
    if (collision) collisions += 1;
    table[b].push(key);
    yield {
      kind: 'hash',
      key,
      bucket: b,
      collision,
      depth: table[b].length,
      collisions,
      note: `${key} ÷ ${buckets} 余 ${b}，放进 ${b} 号桶${collision ? `：撞上了（这个桶已有 ${table[b].length - 1} 条）` : ''}`,
    };
  }
  return { buckets: table, collisions, longest: Math.max(0, ...table.map((t) => t.length)), used: table.filter((t) => t.length > 0).length };
}

export const hashTrace = (keys: readonly number[], buckets: number) => collect(hashInsert(keys, buckets));

export function collisionCount(keys: readonly number[], buckets: number): number {
  return hashTrace(keys, buckets).result.collisions;
}

/** Probability that k records hashed evenly into b buckets all land in different buckets. */
export function noCollisionProbability(buckets: number, k: number): number {
  let p = 1;
  for (let i = 0; i < k; i += 1) p *= (buckets - i) / buckets;
  return Math.max(0, p);
}

/** Smallest k for which a collision is more likely than not (P(no collision) < 1/2). */
export function firstLikelyCollision(buckets: number): number {
  let k = 1;
  while (noCollisionProbability(buckets, k) >= 0.5) k += 1;
  return k;
}
