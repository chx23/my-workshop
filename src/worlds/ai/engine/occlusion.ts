import { feedForwardNetwork, type MultiHeadAttentionWeights } from './attention.ts';
import { MINI_GPT_CONFIG, MINI_GPT_VOCAB, MINI_GPT_WEIGHTS } from './miniTransformer.ts';
import { addVec, dot, layerNorm, matmul, matvec, sinusoidalPositionalEncoding, softmax, type Matrix } from './tensor.ts';

/**
 * The same small model, with some words covered up: nobody may look at them, though they keep their
 * seats. Built to answer "what if this word were not there to be looked at?".
 */

/** Causal attention in which the columns in `hidden` get no weight. A word may always look at itself. */
export function attentionWithout(X: Matrix, w: MultiHeadAttentionWeights, numHeads: number, hidden: ReadonlySet<number>): { readonly output: number[][]; readonly weights: number[][][] } {
  const bias = (m: number[][], b?: readonly number[]) => (b ? m.map((r) => addVec(r, b)) : m);
  const [Q, K, V] = [bias(matmul(X, w.wQ), w.bQ), bias(matmul(X, w.wK), w.bK), bias(matmul(X, w.wV), w.bV)];
  const d = X[0].length / numHeads;
  const weights: number[][][] = [];
  const concat = X.map(() => new Array<number>(X[0].length).fill(0));
  for (let h = 0; h < numHeads; h += 1) {
    const cut = (r: readonly number[]) => r.slice(h * d, (h + 1) * d);
    weights.push(
      X.map((_, q) => {
        const seen = X.map((_, k) => k).filter((k) => k <= q && (k === q || !hidden.has(k)));
        const p = softmax(seen.map((k) => dot(cut(Q[q]), cut(K[k])) / Math.sqrt(d)));
        const row = new Array<number>(X.length).fill(0);
        seen.forEach((k, i) => {
          row[k] = p[i];
          cut(V[k]).forEach((v, c) => (concat[q][h * d + c] += p[i] * v));
        });
        return row;
      })
    );
  }
  return { output: bias(matmul(concat, w.wO), w.bO), weights };
}

export interface Continuation {
  /** The whole vocabulary, likeliest first. */
  readonly ranked: readonly { readonly token: string; readonly prob: number }[];
  /** The seat it goes on from: the last word that can be seen. */
  readonly from: number;
  /** [layer][head][query][key] */
  readonly attention: readonly (readonly (readonly (readonly number[])[])[])[];
}

export function continueWithout(ids: readonly number[], hidden: ReadonlySet<number> = new Set()): Continuation {
  const w = MINI_GPT_WEIGHTS;
  let x: number[][] = ids.map((id, pos) => addVec(w.tokenEmbedding[id], sinusoidalPositionalEncoding(pos, MINI_GPT_CONFIG.dModel)));
  const attention = w.layers.map((l) => {
    const a = attentionWithout(x.map((r) => layerNorm(r, l.ln1Gamma, l.ln1Beta)), l.attention, l.numHeads, hidden);
    const mid = x.map((r, t) => addVec(r, a.output[t]));
    const f = feedForwardNetwork(mid.map((r) => layerNorm(r, l.ln2Gamma, l.ln2Beta)), l.ffn).output;
    x = mid.map((r, t) => addVec(r, f[t]));
    return a.weights;
  });
  // with the last word covered, the model stands at the one before and never hears of it
  let from = ids.length - 1;
  while (from > 0 && hidden.has(from)) from -= 1;
  const last = layerNorm(x[from], w.lnFinalGamma, w.lnFinalBeta);
  const probs = softmax(addVec(matvec(w.wLm, last), w.bLm));
  return { attention, from, ranked: probs.map((prob, i) => ({ token: MINI_GPT_VOCAB[i], prob })).sort((a, b) => b.prob - a.prob) };
}

/** How many numbers the model consists of. */
export function parameterCount(): number {
  const count = (v: unknown): number => (Array.isArray(v) ? v.reduce((s: number, x) => s + count(x), 0) : typeof v === 'number' ? 1 : v && typeof v === 'object' ? Object.entries(v).reduce((s, [k, x]) => s + (k === 'numHeads' ? 0 : count(x)), 0) : 0);
  return count(MINI_GPT_WEIGHTS);
}
