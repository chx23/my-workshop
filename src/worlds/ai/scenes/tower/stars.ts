import { MINI_GPT_VOCAB, MINI_GPT_WEIGHTS, projectEmbeddingsTo3D, type EmbeddingPoint3D } from '../../engine/miniTransformer.ts';
import { cosineSimilarity } from '../../engine/tensor.ts';
import { textWidth } from '../observatory/parts.tsx';
import type { V3 } from '../../../../platform/three/primitives.tsx';

/** Radius of the word globe's cloud, and how high its middle hangs over the turntable. */
const SPREAD = 2.45;
const MIDDLE = 2.75;

let all: readonly EmbeddingPoint3D[] | null = null;
export function words(): readonly EmbeddingPoint3D[] {
  all ??= projectEmbeddingsTo3D(MINI_GPT_WEIGHTS);
  return all;
}

export const starAt = (p: EmbeddingPoint3D): V3 => [p.x * SPREAD, MIDDLE + p.y * SPREAD * 0.86, p.z * SPREAD];

/** Turn that brings a word to the front of the globe. */
export function facing(p: EmbeddingPoint3D): number {
  return Math.hypot(p.x, p.z) < 0.05 ? 0 : -Math.atan2(p.x, p.z);
}

/** How far each tag has to rise to clear the beads around it and the other tags, with the globe standing at `turn`. */
export function stack(points: readonly EmbeddingPoint3D[], turn: number, beads: readonly EmbeddingPoint3D[] = []): readonly number[] {
  const across = (p: EmbeddingPoint3D) => {
    const [x, , z] = starAt(p);
    return x * Math.cos(turn) + z * Math.sin(turn);
  };
  const done: { x: number; y: number; w: number }[] = [];
  return points.map((p) => {
    const py = starAt(p)[1];
    const x = across(p);
    const w = textWidth(p.token, 0.38) + 0.16;
    let y = beads.reduce((top, b) => (Math.abs(across(b) - x) < w / 2 && Math.abs(starAt(b)[1] - py) < 0.9 ? Math.max(top, starAt(b)[1]) : top), py);
    while (done.some((d) => Math.abs(d.x - x) < (d.w + w) / 2 && Math.abs(d.y - y) < 0.46)) y += 0.1;
    done.push({ x, y, w });
    return y - py;
  });
}

export const idOf = (token: string): number => MINI_GPT_VOCAB.indexOf(token);

/** Tokens that are marks rather than words, said in words. */
export const plain = (t: string): string => (t === '<EOS>' ? '（说完了）' : t === '<BOS>' ? '（开头）' : t === '<PAD>' ? '（空）' : t);
