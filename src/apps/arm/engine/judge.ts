/** From what the eye saw on each tile to what the machine believes. Digits are 1…8. */

export interface Belief {
  /** The digit the machine decides on for each picture. */
  readonly digits: readonly number[];
  /** 0…1: how clearly this decision beats the next best one. */
  readonly sure: number;
  /** Digits read more than once; empty when the reading makes sense. */
  readonly repeated: readonly number[];
}

/** Takes every tile on its own. As sure as its least sure tile. */
export function judgeEach(shares: readonly (readonly number[])[]): Belief {
  let sure = 1;
  const digits = shares.map((p) => {
    let a = 0, b = -1;
    for (let d = 1; d < p.length; d += 1) {
      if (p[d] > p[a]) { b = a; a = d; } else if (b < 0 || p[d] > p[b]) b = d;
    }
    sure = Math.min(sure, p[a] / (p[a] + p[b]));
    return a + 1;
  });
  return { digits, sure, repeated: [...new Set(digits.filter((d, i) => digits.indexOf(d) !== i))].sort() };
}

/**
 * Uses what is known about the puzzle: each digit appears exactly once. Of all 8! = 40 320 ways to
 * hand out the digits it takes the most likely one. Working tile by tile over sets of used digits
 * needs only 8 × 2⁷ = 1024 steps; the two best answers are kept so the lead can be measured.
 */
export function judgeTogether(shares: readonly (readonly number[])[]): Belief {
  const n = shares.length;
  type Way = { readonly score: number; readonly digits: readonly number[] };
  let layer = new Map<number, Way[]>([[0, [{ score: 0, digits: [] }]]]);
  for (let t = 0; t < n; t += 1) {
    const next = new Map<number, Way[]>();
    for (const [used, ways] of layer) {
      for (let d = 0; d < 8; d += 1) {
        if (used & (1 << d)) continue;
        const step = Math.log(Math.max(shares[t][d], 1e-9));
        const key = used | (1 << d);
        const list = next.get(key) ?? [];
        for (const way of ways) list.push({ score: way.score + step, digits: [...way.digits, d + 1] });
        list.sort((a, b) => b.score - a.score);
        next.set(key, list.slice(0, 2));
      }
    }
    layer = next;
  }
  const ways = [...layer.values()].flat().sort((a, b) => b.score - a.score);
  return { digits: ways[0].digits, sure: ways[1] ? 1 / (1 + Math.exp(ways[1].score - ways[0].score)) : 1, repeated: [] };
}
/** 1024 partial answers, two kept in each: one addition and one comparison per candidate. */
export const TOGETHER_OPS = 4096;
