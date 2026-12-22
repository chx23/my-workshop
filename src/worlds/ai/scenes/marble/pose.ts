import { B_RANGE, PARAM_STEP, W_RANGE } from '../../levels/N01.runtime.ts';
import type { MpNeuronParams } from '../../levels/neuralLevels.ts';

/**
 * A neuron's three numbers and the pane of glass are two descriptions of one line. `turn` is the
 * direction of the side that answers 1 (0 points along x₁, a quarter turn along x₂); `off` is how far
 * the pane stands from the middle of the board on the other side, in units of one input step.
 */
export interface PanePose {
  readonly turn: number;
  readonly off: number;
}

export function poseOf(p: MpNeuronParams): PanePose | null {
  const n = Math.hypot(p.w1, p.w2);
  if (n < 1e-9) return null;
  return { turn: Math.atan2(p.w2, p.w1), off: ((p.w1 + p.w2) / 2 + p.b) / n };
}

export const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

interface Stop extends PanePose {
  readonly params: MpNeuronParams;
  readonly size: number;
}
let stops: Stop[] | null = null;
function allStops(): Stop[] {
  if (stops) return stops;
  stops = [];
  for (let w1 = W_RANGE[0]; w1 <= W_RANGE[1]; w1 += PARAM_STEP)
    for (let w2 = W_RANGE[0]; w2 <= W_RANGE[1]; w2 += PARAM_STEP)
      for (let b = B_RANGE[0]; b <= B_RANGE[1]; b += PARAM_STEP) {
        const pose = poseOf({ w1, w2, b });
        if (pose) stops.push({ ...pose, params: { w1: w1 + 0, w2: w2 + 0, b: b + 0 }, size: Math.hypot(w1, w2) });
      }
  return stops;
}

/** The dial setting whose pane stands closest to where the hand holds it. */
export function paramsNear(pose: PanePose): MpNeuronParams {
  let best: Stop | null = null;
  let d0 = Infinity;
  for (const s of allStops()) {
    const da = wrap(s.turn - pose.turn);
    const dd = s.off - pose.off;
    // equal panes: prefer weights near one, the way they are usually written
    const d = da * da * 1.6 + dd * dd * 2.4 + Math.abs(s.size - 1.414) * 0.004;
    if (d < d0) [best, d0] = [s, d];
  }
  return best!.params;
}

/** How many settings of the three dials there are: what the machine goes through when it tries them all. */
export const SETTINGS = ((W_RANGE[1] - W_RANGE[0]) / PARAM_STEP + 1) ** 2 * ((B_RANGE[1] - B_RANGE[0]) / PARAM_STEP + 1);
