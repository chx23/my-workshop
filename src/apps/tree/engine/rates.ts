import { share, type Player } from './arena.ts';
import { BUDGET, METHODS } from './methods.ts';
import type { Method } from './search.ts';
import stored from './arena.json' with { type: 'json' };

/** Which settings met in the tournament. The results are measured by scripts/train/tree.arena.ts. */
export const PAIR_IDS = ['cut-full', 'value-cut', 'dice-cut', 'keep16', 'keep12', 'keep8', 'keep6', 'keep4', 'keep3', 'keep2', 'keep1'] as const;
export type PairId = (typeof PAIR_IDS)[number];
const keep = (width: number): Method => ({ ...METHODS.policy, width });
const PLAYERS: Readonly<Record<PairId, readonly [Method, Method]>> = {
  'cut-full': [METHODS.cut, METHODS.full],
  'value-cut': [METHODS.value, METHODS.cut],
  'dice-cut': [{ ...METHODS.cut, judge: 'dice' }, METHODS.cut],
  keep16: [keep(16), METHODS.value],
  keep12: [keep(12), METHODS.value],
  keep8: [keep(8), METHODS.value],
  keep6: [keep(6), METHODS.value],
  keep4: [keep(4), METHODS.value],
  keep3: [keep(3), METHODS.value],
  keep2: [keep(2), METHODS.value],
  keep1: [keep(1), METHODS.value],
};
export const playersOf = (id: PairId): readonly [Player, Player] => {
  const limits = { depth: 64, budget: BUDGET };
  const [a, b] = PLAYERS[id];
  return [{ method: a, limits }, { method: b, limits }];
};
export interface Rate {
  /** `+`, `-` or `=` for every game, seen from the first of the two. */
  readonly results: string;
  readonly games: number;
  readonly won: number;
  readonly drawn: number;
  readonly lost: number;
  readonly rate: number;
  readonly low: number;
  readonly high: number;
}
export const tally = (results: string) => ({ won: results.split('+').length - 1, drawn: results.split('=').length - 1, lost: results.split('-').length - 1 });
export const ARENA = { seed: stored.seed, budget: stored.budget };
export const RATES = Object.fromEntries(
  PAIR_IDS.map((id) => {
    const results = (stored.pairs as Record<string, string>)[id] ?? '', t = tally(results);
    return [id, { results, games: results.length, ...t, ...share(t) }];
  })
) as Readonly<Record<PairId, Rate>>;
