import { stepMlpTraining, type EdgeGradSnapshot, type MlpParams } from '../../engine/autograd.ts';
import { LOGIC_GATE_DATASETS } from '../../engine/datasets.ts';

export interface SharedEdge extends EdgeGradSnapshot {
  /** This wire's part of all the gradient that arrives in its layer, 0…1. */
  readonly share: number;
}

export interface Backward {
  readonly edges: readonly SharedEdge[];
  /** How much of the correction reaches each hidden neuron on its way back. */
  readonly blame: readonly number[];
  readonly right: number;
  readonly loss: number;
}

/** One backward pass at the present weights. The step it would take is thrown away; only the gradients are read. */
export function backward(params: MlpParams, step: number): Backward {
  const { snapshot } = stepMlpTraining(params, LOGIC_GATE_DATASETS.XOR.points, { hiddenActivation: 'tanh', learningRate: 0, stepIndex: step });
  const total = { 'input-hidden': 0, 'hidden-output': 0 };
  for (const e of snapshot.edges) total[e.layer] += Math.abs(e.grad);
  const edges = snapshot.edges.map((e) => ({ ...e, share: total[e.layer] > 0 ? Math.abs(e.grad) / total[e.layer] : 0 }));
  const blame = params.wOut.map((_, h) => edges.filter((e) => e.to === `h${h}`).reduce((s, e) => s + e.share, 0));
  return { edges, blame, right: snapshot.correctCount, loss: snapshot.loss };
}
