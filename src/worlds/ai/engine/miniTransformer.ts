/**
 * Pure TypeScript 2-Layer, 2-Head Pre-LN Causal Mini-GPT forward inference engine.
 *
 * Performs 100% real tensor math:
 *   1. h_0[t] = tokenEmbedding[id] + sinusoidalPositionalEncoding(t, dModel)
 *   2. For layer in {0, 1}: Pre-LN Multi-Head Causal Attention + Residual + Pre-LN FFN + Residual
 *   3. h_final = LayerNorm(h)
 *   4. logits[t] = W_lm * h_final[t] + b_lm
 *   5. Deterministic Temperature / Top-K / Top-P sampling via sampleFromLogits
 */

import {
  preLnTransformerBlock,
  type TransformerBlockSnapshot,
} from './attention.ts';
import {
  MINI_GPT_CONFIG,
  MINI_GPT_VOCAB,
  MINI_GPT_WEIGHTS,
  TOKEN_CATEGORIES,
  type MiniGptWeights,
  type TokenCategory,
} from './miniGptWeights.ts';
import {
  addVec,
  cosineSimilarity,
  layerNorm,
  matvec,
  sampleFromLogits,
  sinusoidalPositionalEncoding,
  softmax,
  type SampleOptions,
  type SampleResult,
} from './tensor.ts';

export {
  MINI_GPT_CONFIG,
  MINI_GPT_VOCAB,
  MINI_GPT_WEIGHTS,
  TOKEN_CATEGORIES,
  type MiniGptWeights,
  type TokenCategory,
};

export const BOS_ID = 0;
export const EOS_ID = 1;
export const PAD_ID = 2;

export const TOKEN_TO_ID: ReadonlyMap<string, number> = new Map(
  MINI_GPT_VOCAB.map((tok, id) => [tok, id])
);

/** Sorted longest-first for greedy longest-match tokenization. */
const SORTED_VOCAB_MATCHERS = MINI_GPT_VOCAB.map((tok, id) => ({
  id,
  tok,
  lower: tok.toLowerCase(),
})).sort((a, b) => b.tok.length - a.tok.length);

export interface TokenizeOptions {
  readonly addBos?: boolean;
  readonly maxLen?: number;
}

export interface TokenizeResult {
  readonly tokenIds: readonly number[];
  readonly tokens: readonly string[];
  readonly unknownFragments: readonly string[];
  readonly truncated: boolean;
}

function isAsciiAlphaNum(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return (
    (code >= 48 && code <= 57) ||
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122)
  );
}

/**
 * Longest-match bilingual tokenizer over the curated 64-token CS/AI vocabulary.
 */
export function tokenize(text: string, options?: TokenizeOptions): TokenizeResult {
  const addBos = options?.addBos ?? true;
  const maxLen = Math.min(options?.maxLen ?? MINI_GPT_CONFIG.maxSeqLen, MINI_GPT_CONFIG.maxSeqLen);

  const ids: number[] = [];
  const unknownFragments: string[] = [];
  const trimmed = text.trim();
  const lower = trimmed.toLowerCase();

  let cursor = 0;
  let unknownBuf = '';
  const flushUnknown = () => {
    const frag = unknownBuf.trim();
    if (frag.length > 0) {
      unknownFragments.push(frag);
    }
    unknownBuf = '';
  };

  while (cursor < trimmed.length) {
    const ch = trimmed[cursor];
    if (/[\s,，。.!！?？:：;；()（）\-_/]/.test(ch)) {
      flushUnknown();
      cursor += 1;
      continue;
    }

    let matchedId: number | null = null;
    let matchedLen = 0;

    for (const entry of SORTED_VOCAB_MATCHERS) {
      const len = entry.tok.length;
      if (cursor + len > trimmed.length) continue;
      if (lower.startsWith(entry.lower, cursor)) {
        // Avoid matching "OR" inside an ASCII word like "ORDER"
        const isAsciiToken = isAsciiAlphaNum(entry.tok[0]) && isAsciiAlphaNum(entry.tok[len - 1]);
        if (isAsciiToken) {
          const prevChar = cursor > 0 ? trimmed[cursor - 1] : '';
          const nextChar = cursor + len < trimmed.length ? trimmed[cursor + len] : '';
          if (
            (prevChar && isAsciiAlphaNum(prevChar)) ||
            (nextChar && isAsciiAlphaNum(nextChar))
          ) {
            continue;
          }
        }
        matchedId = entry.id;
        matchedLen = len;
        break;
      }
    }

    if (matchedId !== null) {
      flushUnknown();
      ids.push(matchedId);
      cursor += matchedLen;
    } else {
      unknownBuf += ch;
      cursor += 1;
    }
  }
  flushUnknown();

  if (addBos && ids[0] !== BOS_ID) {
    ids.unshift(BOS_ID);
  }
  if (ids.length === 0) {
    ids.push(BOS_ID);
  }

  const truncated = ids.length > maxLen;
  const boundedIds = truncated ? ids.slice(0, maxLen) : ids;

  return {
    tokenIds: boundedIds,
    tokens: boundedIds.map((id) => MINI_GPT_VOCAB[id] ?? '<PAD>'),
    unknownFragments,
    truncated,
  };
}

export function detokenize(tokenIds: readonly number[]): string {
  return tokenIds
    .filter((id) => id !== BOS_ID && id !== EOS_ID && id !== PAD_ID)
    .map((id) => MINI_GPT_VOCAB[id] ?? '')
    .filter(Boolean)
    .join(' ');
}

export interface TokenCandidate {
  readonly tokenId: number;
  readonly token: string;
  readonly logit: number;
  readonly rawProb: number;
  readonly filteredProb: number;
}

export interface MiniGptForwardResult {
  readonly tokenIds: readonly number[];
  readonly tokens: readonly string[];
  readonly embeddingsWithPos: readonly (readonly number[])[];
  readonly layerSnapshots: readonly [TransformerBlockSnapshot, TransformerBlockSnapshot];
  /** Shape: [layer][head][T][T] */
  readonly layerAttentions: readonly (readonly (readonly (readonly number[])[])[])[];
  readonly finalHidden: readonly (readonly number[])[];
  readonly allLogits: readonly (readonly number[])[];
  /** Logits at the last sequence position, length vocabSize (64). */
  readonly logits: readonly number[];
  /** Unfiltered Softmax(logits, T=1.0) probabilities at the last position. */
  readonly probs: readonly number[];
  readonly sample: SampleResult;
  readonly nextTokenId: number;
  readonly nextToken: string;
  readonly topCandidates: readonly TokenCandidate[];
}

export function forwardMiniGpt(
  tokenIds: readonly number[],
  options?: {
    readonly weights?: MiniGptWeights;
    readonly sample?: SampleOptions;
  }
): MiniGptForwardResult {
  if (tokenIds.length === 0) {
    throw new RangeError('forwardMiniGpt requires at least 1 token ID');
  }
  const weights = options?.weights ?? MINI_GPT_WEIGHTS;
  const bounded =
    tokenIds.length > MINI_GPT_CONFIG.maxSeqLen
      ? tokenIds.slice(tokenIds.length - MINI_GPT_CONFIG.maxSeqLen)
      : tokenIds.slice();

  for (const id of bounded) {
    if (!Number.isInteger(id) || id < 0 || id >= MINI_GPT_CONFIG.vocabSize) {
      throw new RangeError(`Token ID out of range [0, ${MINI_GPT_CONFIG.vocabSize}): ${id}`);
    }
  }

  // 1. Token Embedding + Sinusoidal Positional Encoding
  const embeddingsWithPos: number[][] = bounded.map((id, pos) =>
    addVec(
      weights.tokenEmbedding[id],
      sinusoidalPositionalEncoding(pos, MINI_GPT_CONFIG.dModel)
    )
  );

  // 2. Two stacked Pre-LN Causal Transformer Blocks
  const block0 = preLnTransformerBlock(embeddingsWithPos, weights.layers[0], {
    causalMask: true,
    useResidual1: true,
    useResidual2: true,
  });
  const block1 = preLnTransformerBlock(block0.output, weights.layers[1], {
    causalMask: true,
    useResidual1: true,
    useResidual2: true,
  });

  // 3. Final LayerNorm
  const finalHidden = block1.output.map((row) =>
    layerNorm(row, weights.lnFinalGamma, weights.lnFinalBeta)
  );

  // 4. Language Modeling Head: logits[t] = W_lm * h_final[t] + b_lm
  const allLogits = finalHidden.map((row) =>
    addVec(matvec(weights.wLm, row), weights.bLm)
  );

  const lastLogits = allLogits[allLogits.length - 1];
  const probs = softmax(lastLogits, 1.0);
  const sample = sampleFromLogits(lastLogits, options?.sample ?? { temperature: 0 });
  const nextTokenId = sample.tokenId;
  const nextToken = MINI_GPT_VOCAB[nextTokenId];

  const topCandidates: TokenCandidate[] = lastLogits
    .map((logit, tokenId) => ({
      tokenId,
      token: MINI_GPT_VOCAB[tokenId],
      logit,
      rawProb: probs[tokenId],
      filteredProb: sample.filteredProbs[tokenId],
    }))
    .sort((a, b) =>
      b.filteredProb !== a.filteredProb
        ? b.filteredProb - a.filteredProb
        : b.rawProb - a.rawProb
    );

  return {
    tokenIds: bounded,
    tokens: bounded.map((id) => MINI_GPT_VOCAB[id]),
    embeddingsWithPos,
    layerSnapshots: [block0, block1],
    layerAttentions: [block0.attention.weights, block1.attention.weights],
    finalHidden,
    allLogits,
    logits: lastLogits,
    probs,
    sample,
    nextTokenId,
    nextToken,
    topCandidates,
  };
}

export function generateNextToken(
  tokenIds: readonly number[],
  options?: SampleOptions & { readonly weights?: MiniGptWeights }
): MiniGptForwardResult {
  const sampleOpts: SampleOptions = {
    temperature: options?.temperature ?? 0,
    topK: options?.topK,
    topP: options?.topP,
    rng: options?.rng,
  };
  return forwardMiniGpt(tokenIds, {
    weights: options?.weights,
    sample: sampleOpts,
  });
}

export function generateSequence(
  promptIds: readonly number[],
  maxNewTokens: number,
  options?: SampleOptions & {
    readonly stopOnEos?: boolean;
    readonly weights?: MiniGptWeights;
  }
): {
  readonly tokenIds: readonly number[];
  readonly tokens: readonly string[];
  readonly steps: readonly MiniGptForwardResult[];
} {
  const stopOnEos = options?.stopOnEos ?? true;
  const seq = promptIds.slice(0, MINI_GPT_CONFIG.maxSeqLen);
  const steps: MiniGptForwardResult[] = [];
  const budget = Math.max(0, Math.min(maxNewTokens, MINI_GPT_CONFIG.maxSeqLen - seq.length));

  for (let i = 0; i < budget; i += 1) {
    const result = generateNextToken(seq, options);
    steps.push(result);
    seq.push(result.nextTokenId);
    if (stopOnEos && result.nextTokenId === EOS_ID) {
      break;
    }
  }

  return {
    tokenIds: seq,
    tokens: seq.map((id) => MINI_GPT_VOCAB[id]),
    steps,
  };
}

/* ============================================================================
 * Embedding Inspection Helpers (used in N05 & S-NEURAL)
 * ============================================================================ */

export interface NearestNeighbor {
  readonly tokenId: number;
  readonly token: string;
  readonly category: TokenCategory;
  readonly similarity: number;
}

export function findNearestTokenNeighbors(
  tokenId: number,
  topK = 5,
  weights: MiniGptWeights = MINI_GPT_WEIGHTS
): NearestNeighbor[] {
  const targetVec = weights.tokenEmbedding[tokenId];
  if (!targetVec) return [];
  const results: NearestNeighbor[] = [];
  for (let id = 3; id < MINI_GPT_VOCAB.length; id += 1) {
    if (id === tokenId) continue;
    results.push({
      tokenId: id,
      token: MINI_GPT_VOCAB[id],
      category: TOKEN_CATEGORIES[id],
      similarity: cosineSimilarity(targetVec, weights.tokenEmbedding[id]),
    });
  }
  results.sort((a, b) => b.similarity - a.similarity);
  return results.slice(0, topK);
}

export interface EmbeddingPoint2D {
  readonly tokenId: number;
  readonly token: string;
  readonly category: TokenCategory;
  readonly x: number;
  readonly y: number;
}

/**
 * Deterministic 2D linear projection of the 16-dim token embeddings onto
 * semantic axes (Hardware/Software vs Neural/Transformer) for N05 visualization.
 */
export function projectEmbeddingsTo2D(
  weights: MiniGptWeights = MINI_GPT_WEIGHTS
): EmbeddingPoint2D[] {
  // Orthonormal semantic projection basis over the 16-d space:
  // X-axis contrasts Neural (dims 6..8, positive) vs Hardware (dims 0..2, negative)
  // Y-axis contrasts Software/Compiler (dims 3..5, positive) vs Predicates (dims 9..11, negative)
  const points: EmbeddingPoint2D[] = [];
  for (let id = 3; id < MINI_GPT_VOCAB.length; id += 1) {
    const v = weights.tokenEmbedding[id];
    const xRaw =
      (v[6] + 0.7 * v[7] + 0.8 * v[8]) -
      (v[0] + 0.7 * v[1] + 0.6 * v[2]) +
      0.22 * v[12];
    const yRaw =
      (v[3] + 0.7 * v[4] + 0.7 * v[5]) -
      (v[9] + 0.4 * v[10] + 0.4 * v[11]) +
      0.22 * v[13] +
      0.35 * (v[8] - v[7]) * (id >= 29 && id <= 44 ? 1 : 0);
    points.push({
      tokenId: id,
      token: MINI_GPT_VOCAB[id],
      category: TOKEN_CATEGORIES[id],
      x: xRaw,
      y: yRaw,
    });
  }
  return points;
}

export interface EmbeddingPoint3D extends EmbeddingPoint2D {
  readonly z: number;
}

/**
 * Projects the 16-d token embeddings (ids ≥ 3) onto their first three principal components,
 * found by deterministic power iteration with deflation. Each axis is scaled to unit max |coord|
 * and its sign fixed so the largest-magnitude coordinate is positive.
 */
export function projectEmbeddingsTo3D(weights: MiniGptWeights = MINI_GPT_WEIGHTS): EmbeddingPoint3D[] {
  const ids: number[] = [];
  for (let id = 3; id < MINI_GPT_VOCAB.length; id += 1) ids.push(id);
  const dim = weights.tokenEmbedding[ids[0]].length;
  const mean = new Array<number>(dim).fill(0);
  for (const id of ids) weights.tokenEmbedding[id].forEach((v, k) => (mean[k] += v / ids.length));
  const rows = ids.map((id) => weights.tokenEmbedding[id].map((v, k) => v - mean[k]));
  // covariance (dim × dim)
  let cov: number[][] = Array.from({ length: dim }, (_, i) =>
    Array.from({ length: dim }, (_, j) => rows.reduce((s, r) => s + r[i] * r[j], 0) / rows.length)
  );
  const axes: number[][] = [];
  for (let c = 0; c < 3; c += 1) {
    let v = Array.from({ length: dim }, (_, k) => 1 + ((k * 7 + c * 3) % 5) * 0.1);
    let lambda = 0;
    for (let it = 0; it < 200; it += 1) {
      const next = cov.map((row) => row.reduce((s, x, k) => s + x * v[k], 0));
      const norm = Math.sqrt(next.reduce((s, x) => s + x * x, 0)) || 1;
      lambda = norm;
      v = next.map((x) => x / norm);
    }
    axes.push(v);
    cov = cov.map((row, i) => row.map((x, j) => x - lambda * v[i] * v[j]));
  }
  const coords = rows.map((r) => axes.map((a) => r.reduce((s, x, k) => s + x * a[k], 0)));
  for (let c = 0; c < 3; c += 1) {
    let peak = 0;
    for (const p of coords) if (Math.abs(p[c]) > Math.abs(peak)) peak = p[c];
    const scale = peak === 0 ? 1 : 1 / peak; // also flips the sign so the peak is +1
    for (const p of coords) p[c] *= scale;
  }
  return ids.map((id, i) => ({
    tokenId: id,
    token: MINI_GPT_VOCAB[id],
    category: TOKEN_CATEGORIES[id],
    x: coords[i][0],
    y: coords[i][1],
    z: coords[i][2],
  }));
}
