import { MINI_GPT_VOCAB } from '../../engine/miniTransformer.ts';
import { nextForward, type N08LevelState } from '../../levels/N08.runtime.ts';

/** Pipes on the chest: the likeliest words after this sentence. */
export const PIPES = 8;
export interface PipeWord {
  readonly id: number;
  readonly token: string;
  /** Probability at the present temperature, before anything is cut off. */
  readonly prob: number;
  /** Still a candidate after Top-K and Top-P. */
  readonly kept: boolean;
}

/** Their places follow the untempered order, so turning the valve moves heights and never swaps pipes. */
export function pipesOf(s: N08LevelState): readonly PipeWord[] {
  const f = nextForward(s);
  const kept = new Set(f.sample.keptIndices);
  return f.probs
    .map((p, id) => ({ p, id }))
    .sort((a, b) => b.p - a.p || a.id - b.id)
    .slice(0, PIPES)
    .map(({ id }) => ({ id, token: MINI_GPT_VOCAB[id], prob: f.sample.scaledProbs[id], kept: kept.has(id) }));
}
