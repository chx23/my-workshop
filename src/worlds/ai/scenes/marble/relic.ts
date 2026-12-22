import type { ChapterRelic } from '../../../../platform/contracts.ts';
import { evaluateMlp } from '../../engine/autograd.ts';
import { LOGIC_GATE_DATASETS } from '../../engine/datasets.ts';
import { trainedNet, type N04LevelState } from '../../levels/N04.runtime.ts';

/** The network the player trained, weight by weight: each neuron's inputs first, then its bias. */
export function netRelic(acts: readonly unknown[]): ChapterRelic | null {
  const s = acts[3] as N04LevelState | undefined;
  if (!s?.segments.length) return null;
  const net = trainedNet(s);
  const { wIn, bHidden, wOut, bOut } = net.params;
  const ev = evaluateMlp(net.params, LOGIC_GATE_DATASETS.XOR.points, 'tanh');
  return {
    kind: 'network',
    data: { layers: [2, wIn.length, 1], weights: [...wIn.flatMap((w, h) => [...w, bHidden[h]]), ...wOut, bOut], right: ev.correctCount, total: ev.totalCount },
    caption: `自己练了 ${net.step} 步，异或 ${ev.totalCount} 题对 ${ev.correctCount} 题，误差 ${ev.loss.toFixed(3)}`,
  };
}
