import { feedForwardNetwork, multiHeadSelfAttention, type TransformerBlockWeights } from './attention.ts';
import { addVec, layerNorm, type Matrix } from './tensor.ts';

/** The stations of one Transformer layer, in the order data normally passes them. */
export const BLOCK_ORDER = ['input', 'ln1', 'mha', 'add1', 'ln2', 'ffn', 'add2', 'output'] as const;
export type BlockStation = (typeof BLOCK_ORDER)[number];

/**
 * What every station of a wired layer holds, one row per word. Whatever arrives at a station is added
 * up first; a station nothing reaches holds null. Every offered link points forward in BLOCK_ORDER,
 * so one pass in that order is enough.
 */
export function traceBlock(edges: readonly { readonly source: string; readonly target: string }[], input: Matrix, w: TransformerBlockWeights): Record<BlockStation, number[][] | null> {
  const out = Object.fromEntries(BLOCK_ORDER.map((id) => [id, null])) as Record<BlockStation, number[][] | null>;
  for (const id of BLOCK_ORDER) {
    if (id === 'input') {
      out.input = input.map((r) => [...r]);
      continue;
    }
    const arriving = edges.filter((e) => e.target === id).map((e) => out[e.source as BlockStation]).filter((m) => m !== null && m !== undefined);
    if (!arriving.length) continue;
    const x = arriving.reduce((s, m) => s.map((row, t) => addVec(row, m[t])));
    if (id === 'ln1') out[id] = x.map((r) => layerNorm(r, w.ln1Gamma, w.ln1Beta));
    else if (id === 'ln2') out[id] = x.map((r) => layerNorm(r, w.ln2Gamma, w.ln2Beta));
    else if (id === 'mha') out[id] = multiHeadSelfAttention(x, w.attention, w.numHeads, true).output;
    else if (id === 'ffn') out[id] = feedForwardNetwork(x, w.ffn).output;
    else out[id] = x.map((r) => [...r]);
  }
  return out;
}
